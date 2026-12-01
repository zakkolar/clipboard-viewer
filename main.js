const { app, BrowserWindow, clipboard, ipcMain } = require('electron');
const path = require('path');
const crypto = require('crypto');

let win = null;
let lastKey = null;

// Reads the clipboard and returns { key, payload() }.
// `key` is cheap to compare; `payload()` builds the (possibly large) data to send.
function snapshot() {
  const text = clipboard.readText();
  if (text) {
    return { key: 'text:' + text, payload: () => ({ kind: 'text', text }) };
  }

  const img = clipboard.readImage();
  if (!img.isEmpty()) {
    const { width, height } = img.getSize();
    const hash = crypto.createHash('md5').update(img.toBitmap()).digest('hex');
    return {
      key: `image:${width}x${height}:${hash}`,
      payload: () => ({ kind: 'image', width, height, dataUrl: img.toDataURL() })
    };
  }

  return { key: 'empty', payload: () => ({ kind: 'empty' }) };
}

function poll() {
  if (!win || win.isDestroyed()) return;
  const snap = snapshot();
  if (snap.key === lastKey) return;
  lastKey = snap.key;
  win.webContents.send('clipboard', snap.payload());
}

function createWindow() {
  win = new BrowserWindow({
    width: 360,
    height: 540,
    minWidth: 240,      // same 2:3 shape as the default size
    minHeight: 360,
    useContentSize: true,   // sizes are for the page area, not including the title bar, so the ratio matches the page's 360 × 540 design
    title: 'Clipboard',
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  win.setAspectRatio(360 / 540);   // keep the clipboard's shape when resizing (Linux window managers may ignore this)
  win.removeMenu();   // hide File/Edit/View bar on Linux/Windows (macOS menu is at top of screen, unaffected)
  win.setAlwaysOnTop(true, 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  win.loadFile('index.html');
  win.webContents.on('did-finish-load', () => { lastKey = null; poll(); });
}

// Dev only: reload the window when the renderer files change.
// (Changes to main.js itself still need a restart.)
function watchForChanges() {
  const fs = require('fs');
  const watched = new Set(['index.html', 'preload.js']);
  let timer = null;
  fs.watch(__dirname, (event, filename) => {
    if (!watched.has(filename)) return;
    clearTimeout(timer);   // editors often fire several events per save
    timer = setTimeout(() => {
      if (win && !win.isDestroyed()) win.webContents.reloadIgnoringCache();
    }, 100);
  });
}

app.whenReady().then(() => {
  ipcMain.handle('clear-clipboard', () => {
    clipboard.clear();
    poll();   // update the window right away instead of waiting for the next tick
  });
  createWindow();
  if (!app.isPackaged) watchForChanges();
  setInterval(poll, 500);   // Electron has no clipboard-change event, so poll
});

app.on('window-all-closed', () => app.quit());
