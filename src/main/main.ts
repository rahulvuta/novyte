import { mkdirSync } from 'node:fs'
import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, safeStorage, session, shell } from 'electron'
import { readConcept } from '../core/evidence.ts'
import { createAi } from './ai.ts'
import { createAuth, type Account, type AccountStore } from './auth.ts'
import { answerMessage, type Handlers, type Home } from './bridge.ts'
import { readEvidence } from './evidence.ts'
import { createLesson, type Screen } from './lesson.ts'
import { openStore } from './store.ts'

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined

// Tests point a development build at a pretend ChatGPT. A packaged app ignores this, so nothing can redirect a real login.
const testing = app.isPackaged ? {} : { server: process.env.NOVYTE_TEST_SERVER, data: process.env.NOVYTE_TEST_DATA }
if (testing.data) app.setPath('userData', testing.data)

const USAGE_PAGE = 'https://chatgpt.com/settings/usage'
const HEARTBEAT = 30_000

function accountStore(file: string): AccountStore {
  return {
    async load() {
      let locked: Buffer
      try {
        locked = await readFile(file)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
        throw error
      }
      try {
        return JSON.parse((await safeStorage.decryptStringAsync(locked)).result) as Account
      } catch {
        // The keychain entry is gone or changed, so the saved login is unreadable. Signing in again replaces it.
        return undefined
      }
    },
    async save(account) {
      await writeFile(`${file}.tmp`, await safeStorage.encryptStringAsync(JSON.stringify(account)), { mode: 0o600 })
      await rename(`${file}.tmp`, file)
    },
  }
}

function start() {
  const dir = app.getPath('userData')
  mkdirSync(dir, { recursive: true })
  const store = openStore(join(dir, 'novyte.db'))
  const accountFile = join(dir, 'account')
  const accounts = accountStore(accountFile)
  const auth = createAuth({ store: accounts, openBrowser: (url) => void shell.openExternal(url), issuer: testing.server, signInTimeoutMs: 20 * 60_000 })
  const ai = createAi({ token: auth.accessToken, baseURL: testing.server })
  let chosen: Promise<string> | undefined
  const model = () => (chosen ??= ai.models().then(([first]) => first.slug).catch((error) => { chosen = undefined; throw error }))
  const lesson = createLesson({ store, ai, model })

  let studying: string | undefined
  setInterval(() => studying && lesson.touch(studying), HEARTBEAT)

  const show = (screen: Screen) => {
    studying = screen.courseId
    void lesson.getAhead(screen.courseId)
    return screen
  }
  const count = ({ id, title }: { id: string; title: string }) => {
    const events = store.events(id)
    const states = store.course(id).concepts.map((c) => readConcept(events, c.id).status)
    return { id, title, ideas: states.length, shown: states.filter((s) => s === 'verified' || s === 'retained').length }
  }
  const home = async (): Promise<Home> => {
    studying = undefined
    const account = await accounts.load()
    return { signedIn: !!account?.refreshToken, email: account?.email ?? null, courses: store.courses().map(count) }
  }
  const handlers: Handlers = {
    home,
    signIn: async () => {
      await auth.signIn()
      window.show()
      return home()
    },
    signOut: async () => {
      const confirmed = await auth.signOut()
      chosen = undefined
      return { ...(await home()), unconfirmed: !confirmed }
    },
    usage: () => shell.openExternal(USAGE_PAGE),
    save: async () => {
      const { filePath } = await dialog.showSaveDialog(window, { defaultPath: 'Novyte study data.json' })
      if (!filePath) return false
      await writeFile(filePath, JSON.stringify({ app: 'Novyte', savedAt: new Date().toISOString(), courses: store.everything() }, null, 2))
      return true
    },
    erase: async () => {
      studying = undefined
      store.erase()
      const confirmed = await auth.signOut()
      chosen = undefined
      await rm(accountFile, { force: true })
      return { ...(await home()), unconfirmed: !confirmed }
    },
    zoom: async (size) => window.webContents.setZoomFactor(size),
    evidence: async (courseId) => {
      studying = undefined
      return readEvidence(store, courseId)
    },
    create: async (notes, minutes) => show(await lesson.create(notes, minutes)),
    start: async (courseId, minutes) => show(await lesson.start(courseId, minutes)),
    next: async (courseId) => show(await lesson.next(courseId)),
    act: async (courseId, stepId, action) => show(await lesson.act(courseId, stepId, action)),
    draft: async (courseId, stepId, draft) => lesson.draft(courseId, stepId, draft),
  }

  session.defaultSession.setPermissionRequestHandler((_contents, _permission, allow) => allow(false))
  const window = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 420,
    minHeight: 560,
    title: 'Novyte',
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#F1F5F3',
    webPreferences: { preload: join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false },
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  ipcMain.handle('novyte', (event, name, args) => {
    if (event.senderFrame !== window.webContents.mainFrame) throw new Error('Unknown sender')
    return answerMessage(handlers, name, args)
  })
  app.on('second-instance', () => (window.restore(), window.focus()))

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) void window.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL)
  else void window.loadFile(join(__dirname, '../renderer/main_window/index.html'))
}

if (app.requestSingleInstanceLock()) void app.whenReady().then(start)
else app.quit()
// shortcut: closing the window quits, even on a Mac, until there is more than one window to come back to.
app.on('window-all-closed', () => app.quit())
