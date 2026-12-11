const { app, BrowserWindow, net, protocol } = require('electron');
const { stat } = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const scheme = 'fm-local';
const origin = scheme + '://future-molding';
protocol.registerSchemesAsPrivileged([
  { scheme, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }
]);

async function serveBuild(request) {
  const target = new URL(request.url);
  if (target.host !== 'future-molding') return new Response(null, { status: 404 });
  const root = path.join(app.getAppPath(), 'dist');
  let filePath;
  try {
    const subPath = decodeURIComponent(target.pathname);
    if (subPath.includes('\\') || subPath.includes('\0')) return new Response(null, { status: 400 });
    filePath = path.resolve(root, '.' + (subPath === '/' ? '/index.html' : subPath));
    const relative = path.relative(root, filePath);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative) || !(await stat(filePath)).isFile()) {
      return new Response(null, { status: 404 });
    }
  } catch {
    return new Response(null, { status: 404 });
  }
  return net.fetch(pathToFileURL(filePath).href);
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1200, height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
    }
  });
  const startUrl = app.isPackaged ? origin + '/' : (process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173');
  const start = new URL(startUrl);
  const allow = (url) => {
    const next = new URL(url);
    return next.protocol === start.protocol && next.host === start.host;
  };
  win.webContents.on('will-navigate', (event, url) => { if (!allow(url)) event.preventDefault(); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  void win.loadURL(startUrl);
}

app.whenReady().then(() => {
  protocol.handle(scheme, serveBuild);
  createWindow();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
