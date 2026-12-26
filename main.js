const { app, BrowserWindow, globalShortcut, ipcMain, screen, session } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), readline = require('readline');

const cfgFile = path.join(__dirname, 'config.json');
const load = () => JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
let cfg = load(), win, ocr, ext, selecting = false;

function pushConfig() {
  const d = screen.getPrimaryDisplay(), k = d.scaleFactor, r = cfg.region;
  const region = r && { left: r.x * k, top: r.y * k, width: r.w * k, height: r.h * k };
  ocr.stdin.write(JSON.stringify({ ...cfg, region }) + '\n');
  win.webContents.send('config', cfg);
}
function setActive(on) {
  win.setIgnoreMouseEvents(!on);
  win.setOpacity(on || cfg.show_text ? 1 : 0);
  win.webContents.send('active', on);
}
function onKey(down) {
  if (selecting) return;
  if (!down) {               // click empty space so Yomitan closes its popup
    for (const type of ['mouseDown', 'mouseUp'])
      win.webContents.sendInputEvent({ type, x: 1, y: 1, button: 'left', clickCount: 1 });
    return setTimeout(() => setActive(false), 50);
  }
  setActive(true);
  const p = screen.getCursorScreenPoint(), b = win.getBounds();
  // nudge the mouse so a stationary cursor still triggers a lookup
  setTimeout(() => win.webContents.sendInputEvent({ type: 'mouseMove', x: p.x - b.x, y: p.y - b.y }), 40);
}

app.whenReady().then(async () => {
  const ses = session.defaultSession;
  ext = await (ses.extensions || ses).loadExtension(path.join(__dirname, 'yomitan'), { allowFileAccess: true });
  win = new BrowserWindow({
    ...screen.getPrimaryDisplay().bounds, transparent: true, frame: false, focusable: false,
    skipTaskbar: true, hasShadow: false, resizable: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setContentProtection(true);     // keep the overlay out of its own screenshots
  await win.loadFile('overlay.html');

  ocr = app.isPackaged
    ? spawn(path.join(__dirname, 'ocr', 'ocr.exe'), [], { windowsHide: true })
    : spawn('python', ['-u', path.join(__dirname, 'ocr.py')]);
  ocr.on('exit', code => { if (code) require('electron').dialog.showErrorBox('OCR stopped', log); });
  let log = '';
  ocr.stderr.on('data', d => { log = (log + d).slice(-2000); });
  ocr.stderr.pipe(process.stderr);
  readline.createInterface({ input: ocr.stdout }).on('line', line => {
    let m; try { m = JSON.parse(line); } catch { return; }
    if (m.type === 'key') onKey(m.down);
    else win.webContents.send('text', m.lines, screen.getPrimaryDisplay().scaleFactor);
  });
  pushConfig();
  setActive(false);
  if (!cfg.region) select();

  function select() { selecting = true; setActive(true); win.webContents.send('select'); }
  globalShortcut.register('Control+Alt+R', select);
  globalShortcut.register('Control+Alt+Y', () => {
    const s = new BrowserWindow({ width: 1100, height: 800 });
    s.loadURL(`chrome-extension://${ext.id}/settings.html`);
  });
  globalShortcut.register('Control+Alt+C', () => { cfg = load(); pushConfig(); setActive(false); });
  globalShortcut.register('Control+Alt+Q', () => app.quit());
  ipcMain.on('region', (_, region) => {
    cfg.region = region;
    fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 2));
    selecting = false; pushConfig(); setActive(false);
  });
});
app.on('window-all-closed', () => {});
app.on('will-quit', () => ocr && ocr.kill());
