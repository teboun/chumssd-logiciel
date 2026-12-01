// Chumssd Gestion — application de bureau (macOS, Windows).
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs/promises');

app.setName('Chumssd Gestion');
if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 880, minWidth: 380, minHeight: 600,
    title: 'Chumssd Gestion', backgroundColor: '#0b1f4b', show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, '..', 'web', 'index.html'));
  win.once('ready-to-show', () => win.show());
  // External links (WhatsApp, etc.) open in the default browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url); }
  });
  win.on('closed', () => { win = null; });
}

// Save invoices, backups and exports with a native "Save as" dialog; PDFs open right after for printing.
ipcMain.handle('save-file', async (e, name, bytes) => {
  const safe = path.basename(String(name || 'fichier')).replace(/[\\/:*?"<>|]+/g, '-');
  const ext = path.extname(safe).slice(1).toLowerCase();
  const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), {
    defaultPath: path.join(app.getPath('documents'), safe),
    filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : [],
  });
  if (r.canceled || !r.filePath) return 'cancel';
  await fs.writeFile(r.filePath, Buffer.from(bytes));
  if (ext === 'pdf' || ext === 'html') shell.openPath(r.filePath);
  return 'ok';
});

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
