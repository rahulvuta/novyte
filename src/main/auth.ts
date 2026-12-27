// Sign in with ChatGPT for local open-source apps.
// Written from https://developers.openai.com/siwc/token-sharing-open-source/sign-in
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createRemoteJWKSet, jwtVerify } from 'jose'

const RESOURCE = 'https://api.openai.com/v1'
const PLAN_SCOPE = 'chatgpt.tokens.use.direct'
const SCOPES = `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`
const CALLBACK_PATH = '/auth/callback'
const DEAD_REFRESH_TOKEN = new Set([
  'invalid_grant',
  'invalid_refresh_token',
  'token_expired',
  'refresh_token_expired',
  'refresh_token_invalidated',
  'refresh_token_reused',
])

export type Account = {
  hostId: string
  clientId?: string
  subject?: string
  email?: string
  idToken?: string
  accessToken?: string
  refreshToken?: string
  expiresAt?: number
  scopes?: string[]
}

export type AccountStore = {
  load(): Promise<Account | undefined>
  save(account: Account): Promise<void>
}

export type AuthErrorKind = 'denied' | 'plan_not_allowed' | 'reconnect' | 'timeout' | 'invalid' | 'unavailable'

export class AuthError extends Error {
  kind: AuthErrorKind
  constructor(kind: AuthErrorKind, message: string) {
    super(message)
    this.kind = kind
  }
}

const random = () => randomBytes(32).toString('base64url')

export function createAuth(options: {
  store: AccountStore
  openBrowser: (url: string) => void
  issuer?: string
  signInTimeoutMs?: number
}) {
  const { store, openBrowser, issuer = 'https://auth.openai.com', signInTimeoutMs = 5 * 60_000 } = options
  const keys = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`))
  let pending: Promise<string> | undefined

  async function post(path: string, form: Record<string, string>) {
    let response: Response
    try {
      response = await fetch(`${issuer}/api/accounts/oauth/${path}`, {
        method: 'POST',
        body: new URLSearchParams(form),
        signal: AbortSignal.timeout(30_000),
      })
    } catch {
      throw new AuthError('unavailable', 'Could not reach OpenAI. Check your connection.')
    }
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>
    return { status: response.status, ok: response.ok, body }
  }

  /** `fresh` registers this app again, for accounts whose earlier registration was refused. */
  async function signIn({ fresh = false } = {}): Promise<Account> {
    const saved = await store.load()
    const hostId = saved?.hostId ?? `urn:uuid:${randomUUID()}`
    const known: Account = fresh || !saved ? { hostId } : saved
    await store.save(known)

    const state = random()
    const nonce = random()
    const verifier = random()
    const callback = await listenForCallback(state, signInTimeoutMs)

    const url = new URL(`${issuer}/api/accounts/authorize`)
    const params: Record<string, string> = {
      client_id: known.clientId ?? 'dynamic_agent_client',
      ext_agent_host_id: hostId,
      response_type: 'code',
      redirect_uri: callback.redirectUri,
      scope: SCOPES,
      resource: RESOURCE,
      state,
      nonce,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    }
    if (!known.clientId) params.agent_name_hint = 'Novyte'
    if (known.idToken) params.id_token_hint = known.idToken
    if (known.email) params.login_hint = known.email
    if (known.scopes && !known.scopes.includes(PLAN_SCOPE)) params.prompt = 'consent'
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value)
    openBrowser(url.href)

    const result = await callback.result
    const responseIssuer = result.get('iss')
    if (responseIssuer && responseIssuer !== issuer) throw new AuthError('invalid', 'The sign-in reply came from the wrong issuer.')
    const error = result.get('error')
    if (error === 'access_denied') throw new AuthError('denied', 'Sign-in was cancelled.')
    if (error) throw new AuthError('invalid', `Sign-in failed: ${error}`)

    const issuedId = result.get('client_id')
    if (known.clientId && issuedId && issuedId !== known.clientId) throw new AuthError('invalid', 'Sign-in returned a different app registration.')
    const clientId = known.clientId ?? issuedId
    const code = result.get('code')
    if (!clientId || clientId === 'dynamic_agent_client' || !code) throw new AuthError('invalid', 'Sign-in did not finish. Please try again.')

    const { ok, status, body } = await post('token', {
      grant_type: 'authorization_code',
      client_id: clientId,
      code,
      code_verifier: verifier,
      redirect_uri: callback.redirectUri,
      resource: RESOURCE,
    })
    if (!ok) {
      await store.save({ ...known, clientId })
      throw new AuthError(status >= 500 ? 'unavailable' : 'invalid', `Sign-in could not be completed (${status} ${body.error ?? ''}).`)
    }

    const { payload } = await jwtVerify(String(body.id_token), keys, { issuer, audience: clientId, algorithms: ['RS256'] })
    if (payload.nonce !== nonce || !payload.sub) throw new AuthError('invalid', 'The identity token did not match this sign-in.')
    if (known.subject && known.subject !== payload.sub) throw new AuthError('invalid', 'That is a different ChatGPT account.')

    const account = withTokens({ hostId, clientId, subject: payload.sub, email: payload.email as string | undefined }, body)
    await store.save(account)
    requirePlan(account)
    return account
  }

  /** A usable access token, refreshed when it is about to expire. */
  function accessToken(): Promise<string> {
    // Refresh tokens rotate, so overlapping callers must share one load and refresh.
    return (pending ??= currentToken().finally(() => (pending = undefined)))
  }

  async function currentToken(): Promise<string> {
    const account = await store.load()
    if (!account?.accessToken) throw new AuthError('reconnect', 'Sign in with ChatGPT to continue.')
    requirePlan(account)
    if ((account.expiresAt ?? 0) - Date.now() > 60_000) return account.accessToken
    return refresh(account)
  }

  async function refresh(account: Account): Promise<string> {
    if (!account.clientId || !account.refreshToken) throw new AuthError('reconnect', 'Sign in with ChatGPT to continue.')
    const { ok, body } = await post('token', {
      grant_type: 'refresh_token',
      client_id: account.clientId,
      refresh_token: account.refreshToken,
      resource: RESOURCE,
    })
    if (ok) {
      const next = withTokens(account, body)
      await store.save(next)
      requirePlan(next)
      return next.accessToken!
    }
    if (DEAD_REFRESH_TOKEN.has(String(body.error)) || DEAD_REFRESH_TOKEN.has(String(body.error_reason))) {
      await store.save({ ...account, accessToken: undefined, refreshToken: undefined, expiresAt: undefined })
      throw new AuthError('reconnect', 'Your ChatGPT sign-in expired. Reconnect to continue.')
    }
    throw new AuthError('unavailable', 'Could not renew your ChatGPT sign-in. Try again shortly.')
  }

  /** Returns false when OpenAI could not confirm that access was revoked. */
  async function signOut(): Promise<boolean> {
    const account = await store.load()
    if (!account) return true
    let revoked = true
    if (account.refreshToken && account.clientId) {
      revoked = await post('revoke', {
        token: account.refreshToken,
        token_type_hint: 'refresh_token',
        client_id: account.clientId,
      }).then((r) => r.ok, () => false)
    }
    await store.save({ hostId: account.hostId, clientId: account.clientId, subject: account.subject })
    return revoked
  }

  return { signIn, accessToken, signOut }
}

function withTokens(account: Account, body: Record<string, unknown>): Account {
  if (typeof body.access_token !== 'string') throw new AuthError('invalid', 'OpenAI did not return an access token.')
  return {
    ...account,
    accessToken: body.access_token,
    refreshToken: typeof body.refresh_token === 'string' ? body.refresh_token : account.refreshToken,
    idToken: typeof body.id_token === 'string' ? body.id_token : account.idToken,
    expiresAt: Date.now() + Number(body.expires_in ?? 3600) * 1000,
    scopes: typeof body.scope === 'string' ? body.scope.split(' ') : account.scopes,
  }
}

function requirePlan(account: Account) {
  if (!account.scopes?.includes(PLAN_SCOPE)) {
    throw new AuthError('plan_not_allowed', 'You are signed in, but Novyte was not given permission to use your ChatGPT plan.')
  }
}

async function listenForCallback(state: string, timeoutMs: number) {
  const { promise, resolve, reject } = Promise.withResolvers<URLSearchParams>()
  let stray = ''
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    const ours = request.method === 'GET' && url.pathname === CALLBACK_PATH && url.searchParams.get('state') === state
    response.writeHead(ours ? 200 : 404, { 'content-type': 'text/html; charset=utf-8', connection: 'close' })
    response.end(`<!doctype html><title>Novyte</title><p>${ours ? 'You can close this tab and go back to Novyte.' : 'This sign-in link is no longer valid. Go back to Novyte and try again.'}</p>`)
    if (ours) resolve(url.searchParams)
    // Names only: the values include the sign-in code.
    else if (url.pathname !== '/favicon.ico') stray = ` An unexpected reply arrived: ${request.method} ${url.pathname} with ${[...url.searchParams.keys()].join(', ') || 'nothing'}.`
  })
  await new Promise<void>((ready, failed) => {
    server.once('error', failed)
    server.listen(0, '127.0.0.1', ready)
  })
  const timer = setTimeout(() => reject(new AuthError('timeout', `Sign-in took too long. Please try again.${stray}`)), timeoutMs)
  const result = promise.finally(() => {
    clearTimeout(timer)
    server.close()
  })
  result.catch(() => {}) // the caller awaits this later; avoid an unhandled rejection if opening the browser throws
  return { redirectUri: `http://127.0.0.1:${(server.address() as AddressInfo).port}${CALLBACK_PATH}`, result }
}
