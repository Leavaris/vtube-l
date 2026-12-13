/**
 * Optional local Electron launcher for running Leavaris VTuber Studio
 * as an offline desktop application alongside OBS Studio.
 *
 * Usage after building (`npm run build`):
 *   npm install -D electron
 *   npx electron electron/main.cjs
 *
 * Pass `--obs` to open directly in frameless OBS Stage Mode (800x800).
 * Pass `--transparent` with `--obs` for a transparent desktop window.
 */
const { app, BrowserWindow, session } = require('electron');
const path = require('path');

const args = process.argv.slice(2);
const obsMode = args.includes('--obs');
const transparent = args.includes('--transparent');
const devUrl = process.env.VITE_DEV_SERVER_URL;

function createWindow() {
  const win = new BrowserWindow({
    width: obsMode ? 800 : 1380,
    height: obsMode ? 800 : 880,
    backgroundColor: transparent ? '#00000000' : '#0B0D13',
    transparent,
    frame: !obsMode,
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'public', 'pwa-512x512.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (devUrl) {
    const url = obsMode
      ? `${devUrl}?obs=1&bg=${transparent ? 'transparent' : 'green'}`
      : devUrl;
    void win.loadURL(url);
  } else {
    const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
    void win.loadFile(indexPath, {
      search: obsMode
        ? `obs=1&bg=${transparent ? 'transparent' : 'green'}`
        : undefined,
    });
  }
}

app.whenReady().then(() => {
  // Grant camera and microphone permissions for live face & lip-sync tracking
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(permission === 'media' || permission === 'mediaKeySystem');
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
