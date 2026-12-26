const { app, BrowserWindow, globalShortcut, ipcMain, screen, session, Tray, Menu, nativeImage } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), readline = require('readline');

// saved outside the app folder so settings survive new builds
const anki = require('./anki');
const checkUpdate = require('./updater');
const cfgFile = path.join(app.getPath('userData'), 'config.json');
const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return {}; } };
const load = () => ({ ...read(path.join(__dirname, 'config.json')), ...read(cfgFile) });
let panel, tray, dictOpen = false;
function version() {
  try {
    const get = n => fs.readFileSync(path.join(__dirname, n), 'utf8').trim();
    const date = new Date(get('date.txt')).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
    return `Build ${get('version.txt')}, ${date}`;
  } catch { return 'Development build'; }
}
let cfg = load(), win, ocr, ext, selecting = false;

function pushConfig() {
  const d = screen.getPrimaryDisplay(), k = d.scaleFactor, r = cfg.region;
  const region = r && { left: r.x * k, top: r.y * k, width: r.w * k, height: r.h * k };
  ocr.stdin.write(JSON.stringify({ ...cfg, region, paused: !!cfg.paused || dictOpen }) + '\n');
  win.webContents.send('config', cfg);
}
function setActive(on) {
  win.setIgnoreMouseEvents(!on);
  win.setOpacity(on || cfg.show_text || panel ? 1 : 0);
  win.webContents.send('active', on);
}
let sticky, latest, offSince = 0, warned = false;
function close() {
  clearInterval(sticky); sticky = null;
  anki.stopSoon();
  for (const type of ['mouseDown', 'mouseUp'])   // click empty space so Yomitan closes its popup
    win.webContents.sendInputEvent({ type, x: 1, y: 1, button: 'left', clickCount: 1 });
  setTimeout(() => {
    setActive(false);
    if (latest) win.webContents.send('text', latest, screen.getPrimaryDisplay().scaleFactor);
    latest = null;
  }, 50);
}
function cursor() {
  const p = screen.getCursorScreenPoint(), b = win.getBounds();
  return { x: p.x - b.x, y: p.y - b.y };
}
function onKey(down, shot) {
  if (selecting || panel?.isFocused()) return;
  clearInterval(sticky); sticky = null;
  if (!down) {      // stay open while the mouse is on a word or the popup
    offSince = 0;
    sticky = setInterval(() => win.webContents.send('probe', cursor()), 100);
    return;
  }
  if (shot) anki.watch(shot, cfg.anki_field || 'Picture', message => {
    if (!warned) tray.displayBalloon({ title: 'Screenshot not added', content: message });
    warned = true;
  });
  setActive(true);
  setTimeout(() => win.webContents.sendInputEvent({ type: 'mouseMove', ...cursor() }), 40);
}
ipcMain.on('probe', (_, hit) => {
  if (!sticky) return;
  if (hit) offSince = 0;
  else if (!offSince) offSince = Date.now();
  else if (Date.now() - offSince > 400) close();   // time to cross from word to popup
});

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
    if (m.type === 'key') onKey(m.down, m.shot);
    else if (sticky) latest = m.lines;
    else win.webContents.send('text', m.lines, screen.getPrimaryDisplay().scaleFactor);
  });
  pushConfig();
  setActive(false);
  if (!cfg.region) select();

  const icon = Buffer.alloc(16 * 16 * 4);
  for (let i = 0; i < icon.length; i += 4) icon.set([255, 200, 60, 255], i);
  tray = new Tray(nativeImage.createFromBitmap(icon, { width: 16, height: 16 }));
  tray.setToolTip('JP Overlay: ' + version());
  tray.displayBalloon({ title: 'JP Overlay started', content: version() });
  tray.on('click', openSettings);
  buildMenu();
  checkUpdate(tray, false);

  globalShortcut.register('Control+Alt+S', openSettings);
  globalShortcut.register('Control+Alt+R', select);
  globalShortcut.register('Control+Alt+Y', dictionaries);
  globalShortcut.register('Control+Alt+C', () => { cfg = load(); apply(); });
  globalShortcut.register('Control+Alt+Q', () => app.quit());
  ipcMain.on('region', (_, region) => {
    selecting = false;
    apply(region ? { region } : {});
    panel?.show();
  });
  ipcMain.on('set', (_, change) => apply(change));
  ipcMain.on('select', select);
  ipcMain.on('dictionaries', dictionaries);
  ipcMain.handle('get', () => ({ ...cfg, version: version() }));
  if (cfg.region) openSettings(); else select();

  function apply(change = {}) {
    cfg = { ...cfg, ...change };
    fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 2));
    pushConfig();
    if (!selecting) setActive(false);
    panel?.webContents.send('config', cfg);
    buildMenu();
  }
  function select() { selecting = true; panel?.hide(); setActive(true); win.webContents.send('select'); }
  function dictionaries() {
    const w = new BrowserWindow({ width: 1100, height: 800 });
    dictOpen = true; pushConfig();     // don't OCR this window
    w.on('closed', () => { dictOpen = false; pushConfig(); });
    // Yomitan skips unselectable text, so hovering the options won't look words up
    w.webContents.on('did-finish-load', () =>
      w.webContents.insertCSS('body, body *:not(input):not(textarea) { user-select: none !important; }'));
    w.loadURL(`chrome-extension://${ext.id}/settings.html`);
  }
  function openSettings() {
    if (panel) return panel.show();
    panel = new BrowserWindow({ width: 460, height: 720, title: 'JP Overlay settings',
      alwaysOnTop: true, autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'preload.js') } });
    panel.setContentProtection(true);
    panel.on('closed', () => { panel = null; setActive(false); });
    panel.loadFile('settings.html');
    setActive(false);
  }
  function buildMenu() {
    const tick = (label, key) => ({ label, type: 'checkbox', checked: !!cfg[key],
      click: item => apply({ [key]: item.checked }) });
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: version(), enabled: false },
      { label: 'Settings', click: openSettings },
      { label: 'Draw scan box', click: select },
      { label: 'Yomitan dictionaries', click: dictionaries },
      { type: 'separator' },
      tick('Pause scanning', 'paused'),
      tick('Show recognised text', 'show_text'),
      { label: 'Show scan box', type: 'checkbox', checked: cfg.show_box !== false,
        click: item => apply({ show_box: item.checked }) },
      { type: 'separator' },
      { label: 'Check for updates', click: () => checkUpdate(tray, true) },
      { label: 'Quit', click: () => app.quit() }
    ]));
  }
});
app.on('window-all-closed', () => {});
app.on('will-quit', () => ocr && ocr.kill());
