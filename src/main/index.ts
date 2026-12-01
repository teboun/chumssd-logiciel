import { app, BrowserWindow, dialog, Menu, shell } from 'electron'
import { join } from 'node:path'
import { runAutoBackupIfDue, runBackup } from '../core/backup/service'
import { needsSetup } from '../core/auth/service'
import { AppCore } from '../core/context'
import { AppError } from '../core/errors'
import { registerIpc, Session, type MainContext } from './ipc'
import { Logger } from './logger'

// Development data stays inside the project folder (git-ignored), never
// mixed with a real shop's data. OPTICS_DATA_DIR overrides both.
const dataDir =
  process.env['OPTICS_DATA_DIR'] ?? (app.isPackaged ? app.getPath('userData') : join(process.cwd(), '.dev-data'))
const dbPath = join(dataDir, 'optics.sqlite')
const backupDir = join(dataDir, 'backups')
const logger = new Logger(join(dataDir, 'logs'))

const HOUR = 3600 * 1000

let mainWindow: BrowserWindow | null = null
let core: AppCore | null = null

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    title: 'Optics',
    backgroundColor: '#f8f9fa',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  })
  win.once('ready-to-show', () => win.show())

  // Links to websites open in the normal browser; the app window never
  // navigates away from the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) event.preventDefault()
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) void win.loadURL(devUrl)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
  return win
}

function setMenu(): void {
  if (!app.isPackaged) return // keep Electron's default menu (with dev tools) in development
  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]))
  } else {
    Menu.setApplicationMenu(null)
  }
}

function backupSafely(reason: 'auto' | 'quit'): void {
  if (!core || needsSetup(core)) return
  try {
    const result = reason === 'auto' ? runAutoBackupIfDue(core, backupDir) : runBackup(core, backupDir, 'quit')
    if (result) {
      logger.info(`Backup ${result.backup.name} written`)
      if (result.extraCopyError) logger.warn(result.extraCopyError)
    }
  } catch (error) {
    logger.error(`${reason} backup failed`, error)
  }
}

function startupFailure(error: unknown): void {
  logger.error('Could not open the database', error)
  const tooNew = error instanceof AppError && error.code === 'schema_too_new'
  dialog.showErrorBox(
    'Optics',
    tooNew
      ? "Ces données ont été créées par une version plus récente d'Optics. Installez la dernière version.\n\nهذه البيانات أُنشئت بإصدار أحدث من البرنامج. يرجى تثبيت آخر إصدار."
      : `Impossible d'ouvrir les données de la boutique.\nتعذّر فتح بيانات المحل.\n\n${dbPath}\n\nDétails / التفاصيل: ${join(dataDir, 'logs', 'optics.log')}`,
  )
  app.quit()
}

// One copy of the app at a time: two copies writing the same data would
// risk losing sales.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  void app.whenReady().then(() => {
    logger.info(`Optics ${app.getVersion()} starting; data in ${dataDir}`)
    try {
      core = new AppCore(dbPath)
    } catch (error) {
      startupFailure(error)
      return
    }

    const ctx: MainContext = {
      core,
      session: new Session(),
      backupDir,
      logger,
      version: app.getVersion(),
      window: () => mainWindow,
    }
    registerIpc(ctx)
    setMenu()
    mainWindow = createWindow()
    mainWindow.on('closed', () => {
      mainWindow = null
    })

    setTimeout(() => backupSafely('auto'), 10_000)
    setInterval(() => backupSafely('auto'), HOUR)
  })

  app.on('window-all-closed', () => {
    app.quit()
  })

  let quitBackupDone = false
  app.on('before-quit', () => {
    if (quitBackupDone) return
    quitBackupDone = true
    backupSafely('quit')
    core?.close()
    logger.info('Optics closed')
  })

  process.on('uncaughtException', (error) => logger.error('Uncaught exception', error))
  process.on('unhandledRejection', (reason) => logger.error('Unhandled rejection', reason))
}
