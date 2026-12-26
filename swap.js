process.noAsar = true;
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const [pid, src, dest, exe] = process.argv.slice(2);
const wait = ms => new Promise(r => setTimeout(r, ms));
const alive = () => { try { process.kill(Number(pid), 0); return true; } catch { return false; } };

(async () => {
  while (alive()) await wait(500);
  await wait(2000);
  const old = path.join(dest, '_old'), moved = [], names = fs.readdirSync(src);
  try {
    fs.rmSync(old, { recursive: true, force: true });
    fs.mkdirSync(old);
    for (const n of names) if (fs.existsSync(path.join(dest, n))) {
      fs.renameSync(path.join(dest, n), path.join(old, n));
      moved.push(n);
    }
    for (const n of names) fs.cpSync(path.join(src, n), path.join(dest, n), { recursive: true });
  } catch {
    for (const n of moved) {      // put the previous version back
      fs.rmSync(path.join(dest, n), { recursive: true, force: true });
      fs.renameSync(path.join(old, n), path.join(dest, n));
    }
  }
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  spawn(path.join(dest, exe), [], { detached: true, stdio: 'ignore', cwd: dest, env }).unref();
})();
