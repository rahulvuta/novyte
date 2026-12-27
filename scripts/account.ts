// The developer's own sign-in, shared by the live scripts.
import { execFile } from 'node:child_process'
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createAuth, type Account } from '../src/main/auth.ts'

// shortcut: an owner-only plain file, for these scripts only. The app must encrypt it with Electron safeStorage.
const dir = join(homedir(), '.config', 'novyte')
const file = join(dir, 'phase0-account.json')
export const store = {
  load: async (): Promise<Account | undefined> => {
    try {
      return JSON.parse(await readFile(file, 'utf8'))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      throw error
    }
  },
  save: async (account: Account) => {
    await mkdir(dir, { recursive: true, mode: 0o700 })
    await writeFile(`${file}.tmp`, JSON.stringify(account), { mode: 0o600 })
    await chmod(`${file}.tmp`, 0o600)
    await rename(`${file}.tmp`, file)
  },
}
/** Live scripts use a light model, to spare the plan's limit. MODEL=<the app's model> measures what students really get. */
export const testModel = process.env.MODEL ?? 'gpt-6-luna'
export const auth = createAuth({
  store,
  signInTimeoutMs: 20 * 60_000,
  openBrowser: (url) => {
    console.log('Opening your browser. Choose your account and approve ChatGPT plan use.')
    execFile('open', [url], (error) => error && console.log('Could not open the browser.'))
  },
})
