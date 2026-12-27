import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, beforeEach, test } from 'node:test'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { z } from 'zod'
import { createAi } from '../src/main/ai.ts'
import { createAuth, type Account } from '../src/main/auth.ts'

const ALL = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct'
const { publicKey, privateKey } = await generateKeyPair('RS256')
let base = ''
let forms: Record<string, string>[] = []
let bodies: any[] = []
let authorize: URL
let fake: { scope: string; nonce?: string; subject: string; token?: { status: number; body: object }; stream: object[][] }

async function handle(req: IncomingMessage, res: ServerResponse) {
  let raw = ''
  for await (const chunk of req) raw += chunk
  const json = (status: number, body: object) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  if (req.url === '/.well-known/jwks.json') return json(200, { keys: [{ ...(await exportJWK(publicKey)), alg: 'RS256', kid: 'k' }] })
  if (req.url === '/api/accounts/oauth/revoke') return res.writeHead(200).end()
  if (req.url === '/api/accounts/oauth/token') {
    const form = Object.fromEntries(new URLSearchParams(raw))
    forms.push(form)
    if (fake.token) return json(fake.token.status, fake.token.body)
    const n = forms.length
    const id_token = await new SignJWT({ nonce: fake.nonce ?? authorize.searchParams.get('nonce')!, email: 's@example.com' })
      .setProtectedHeader({ alg: 'RS256', kid: 'k' }).setIssuer(base).setAudience(form.client_id).setSubject(fake.subject).setExpirationTime('1h').sign(privateKey)
    return json(200, { access_token: `access-${n}`, refresh_token: `refresh-${n}`, id_token, expires_in: 3600, scope: fake.scope })
  }
  if (req.url === '/models') return json(200, { models: [{ slug: 'a', display_name: 'A', visibility: 'list' }, { slug: 'b', visibility: 'hide' }] })
  if (req.url === '/responses') {
    bodies.push(JSON.parse(raw))
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    for (const event of fake.stream.shift() ?? []) res.write(`event: ${(event as any).type}\ndata: ${JSON.stringify(event)}\n\n`)
    return res.end()
  }
  res.writeHead(404).end()
}
const server = createServer(handle)
before(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
after(() => server.close())
beforeEach(() => {
  forms = []
  bodies = []
  fake = { scope: ALL, subject: 'user-1', stream: [] }
})

function setup(reply: Record<string, string> = {}, account?: Account) {
  let saved = account
  const auth = createAuth({
    issuer: base,
    signInTimeoutMs: 500,
    store: { load: async () => saved, save: async (a) => void (saved = a) },
    openBrowser: async (href) => {
      authorize = new URL(href)
      const back = new URL(authorize.searchParams.get('redirect_uri')!)
      back.search = new URLSearchParams({ code: 'c', state: authorize.searchParams.get('state')!, client_id: 'oaiapp_1', ...reply }).toString()
      await fetch(back)
    },
  })
  return { auth, account: () => saved! }
}

test('first sign-in registers, proves PKCE and keeps the issued client id', async () => {
  const { auth, account } = setup()
  await auth.signIn()
  const sent = authorize.searchParams
  assert.equal(sent.get('client_id'), 'dynamic_agent_client')
  assert.match(sent.get('redirect_uri')!, /^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/)
  assert.equal(sent.get('code_challenge'), createHash('sha256').update(forms[0].code_verifier).digest('base64url'))
  assert.equal(forms[0].client_id, 'oaiapp_1')
  assert.equal(account().clientId, 'oaiapp_1')
  assert.equal(await auth.accessToken(), 'access-1')

  await auth.signIn()
  assert.equal(authorize.searchParams.get('client_id'), 'oaiapp_1')
  assert.equal(authorize.searchParams.get('agent_name_hint'), null)
  assert.equal(authorize.searchParams.get('ext_agent_host_id'), sent.get('ext_agent_host_id'))
})

test('sign-in refuses a forged state, cancelled consent, wrong nonce and another account', async () => {
  await assert.rejects(setup({ state: 'forged' }).auth.signIn(), { kind: 'timeout', message: /GET \/auth\/callback with code, state, client_id/ })
  await assert.rejects(setup({ error: 'access_denied' }).auth.signIn(), { kind: 'denied' })
  fake.nonce = 'replayed'
  await assert.rejects(setup().auth.signIn(), { kind: 'invalid' })
  fake.nonce = undefined
  await assert.rejects(setup({}, { hostId: 'h', clientId: 'oaiapp_1', subject: 'someone-else' }).auth.signIn(), { kind: 'invalid' })
})

test('sign-in without plan permission never hands out a token, and asks again next time', async () => {
  fake.scope = 'openid email'
  const { auth } = setup()
  await assert.rejects(auth.signIn(), { kind: 'plan_not_allowed' })
  await assert.rejects(auth.accessToken(), { kind: 'plan_not_allowed' })
  fake.scope = ALL
  await auth.signIn()
  assert.equal(authorize.searchParams.get('prompt'), 'consent')
})

const expired = (): Account => ({ hostId: 'h', clientId: 'oaiapp_1', subject: 'user-1', accessToken: 'old', refreshToken: 'r0', expiresAt: 0, scopes: ALL.split(' ') })

test('overlapping requests share one refresh and save the rotated token', async () => {
  const { auth, account } = setup({}, expired())
  fake.nonce = 'unused'
  assert.deepEqual(await Promise.all([auth.accessToken(), auth.accessToken()]), ['access-1', 'access-1'])
  assert.equal(forms.length, 1)
  assert.equal(account().refreshToken, 'refresh-1')
})

test('a dead refresh token asks for reconnect; an outage keeps the credentials', async () => {
  fake.token = { status: 503, body: {} }
  const outage = setup({}, expired())
  await assert.rejects(outage.auth.accessToken(), { kind: 'unavailable' })
  assert.equal(outage.account().refreshToken, 'r0')
  fake.token = { status: 400, body: { error: 'invalid_grant', error_reason: 'refresh_token_invalidated' } }
  const dead = setup({}, expired())
  await assert.rejects(dead.auth.accessToken(), { kind: 'reconnect' })
  assert.equal(dead.account().refreshToken, undefined)
  assert.equal(dead.account().clientId, 'oaiapp_1')
})

test('sign-out clears tokens but keeps the registration', async () => {
  const { auth, account } = setup({}, expired())
  assert.equal(await auth.signOut(), true)
  assert.deepEqual(account(), { hostId: 'h', clientId: 'oaiapp_1', subject: 'user-1' })
})

const text = (value: string) => ({ type: 'response.output_text.delta', delta: value })
const done = { type: 'response.completed', response: { usage: { input_tokens: 10, output_tokens: 5 } } }
const question = { model: 'a', name: 'n', instructions: 'i', input: 'q', schema: z.object({ ok: z.boolean() }) }
const ai = () => createAi({ baseURL: base, token: async () => 't' })

test('a request sends only what the plan route supports and ignores unknown events', async () => {
  fake.stream = [[{ type: 'response.metadata', metadata: {} }, text('{"ok":'), text('true}'), done]]
  const answer = await ai().ask({ ...question, effort: 'low' })
  assert.deepEqual([answer.data, answer.inputTokens, answer.outputTokens], [{ ok: true }, 10, 5])
  assert.deepEqual(Object.keys(bodies[0]).sort(), ['input', 'instructions', 'model', 'reasoning', 'store', 'stream', 'text'])
  assert.deepEqual([bodies[0].store, bodies[0].stream], [false, true])
  assert.deepEqual(bodies[0].text.format.schema, { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false })
  assert.deepEqual(await ai().models(), [{ slug: 'a', name: 'A' }])
})

test('bad output is retried once, then refused', async () => {
  fake.stream = [[text('nope'), done], [text('{"ok":true}'), done]]
  assert.equal((await ai().ask(question)).inputTokens, 20)
  fake.stream = [[text('nope'), done], [text('{"ok":1}'), done]]
  await assert.rejects(ai().ask(question), { kind: 'bad_output' })
})

test('a cut-off answer or a limit reached mid-answer is never treated as complete', async () => {
  fake.stream = [[text('{"ok":true}')]]
  await assert.rejects(ai().ask(question), { kind: 'unavailable' })
  fake.stream = [[text('{"ok":true}'), { type: 'response.failed', response: { error: { code: 'subscription_sharing_usage_limit_exceeded', message: 'x' } } }]]
  await assert.rejects(ai().ask(question), { kind: 'limit' })
  // What the real service sends: a normal 200, then this.
  fake.stream = [[{ type: 'error', sequence_number: 3, error: { type: 'invalid_request_error', code: 'subscription_sharing_usage_limit_exceeded', message: 'x', param: null } }]]
  await assert.rejects(ai().ask(question), { kind: 'limit' })
})
