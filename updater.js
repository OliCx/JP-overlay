const { app, dialog } = require('electron');
const { spawn, execFile } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const { Readable } = require('stream'), { pipeline } = require('stream/promises');
const run = require('util').promisify(execFile);
const REPO = 'OliCx/JP-overlay';
let busy = false;

module.exports = async function check(tray, manual) {
  if (busy) return;
  busy = true;
  try {
    if (!app.isPackaged) return;
    const current = Number(fs.readFileSync(path.join(__dirname, 'version.txt'), 'utf8'));
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`);
    if (!res.ok) throw new Error('GitHub answered ' + res.status);
    const release = await res.json();
    const latest = Number(release.tag_name.slice(1));
    const asset = release.assets.find(a => a.name === 'JPOverlay.zip');
    if (!asset || !(latest > current)) {
      if (manual) await dialog.showMessageBox({ message: 'You are up to date.' });
      return;
    }
    const { response } = await dialog.showMessageBox({
      message: `Update ${release.tag_name} is available.`, buttons: ['Install and restart', 'Later'], cancelId: 1
    });
    if (response !== 0) return;
    tray.setToolTip('JP Overlay: downloading update...');
    tray.displayBalloon({ title: 'JP Overlay', content: 'Downloading the update. It restarts when ready.' });
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jpo-'));
    const zip = path.join(tmp, 'u.zip'), src = path.join(tmp, 'new');
    const dl = await fetch(asset.browser_download_url);
    if (!dl.ok) throw new Error('Download failed');
    await pipeline(Readable.fromWeb(dl.body), fs.createWriteStream(zip));
    fs.mkdirSync(src);
    await run('tar', ['-xf', zip, '-C', src]);
    const script = path.join(tmp, 'swap.js');
    fs.copyFileSync(path.join(__dirname, 'swap.js'), script);
    const exe = path.basename(process.execPath);
    // the freshly downloaded exe does the swap, running as plain Node
    spawn(path.join(src, exe), [script, String(process.pid), src, path.dirname(process.execPath), exe],
      { detached: true, stdio: 'ignore', cwd: tmp, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } }).unref();
    app.quit();
  } catch (e) {
    tray.setToolTip('JP Overlay');
    if (manual) dialog.showErrorBox('Update failed', String(e.message));
  } finally { busy = false; }
};
