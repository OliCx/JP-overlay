const call = async (action, params) => {
  const res = await fetch('http://127.0.0.1:8765', { method: 'POST', body: JSON.stringify({ action, version: 6, params }) });
  const out = await res.json();
  if (out.error) throw new Error(out.error);
  return out.result;
};
let timer, stopAt, since, shot, field, onError;
const done = new Set();
async function poll() {
  try {
    for (const id of await call('findNotes', { query: 'added:1' })) {
      if (id < since || done.has(id)) continue;    // note ids are creation times in ms
      done.add(id);
      await call('updateNoteFields', { note: { id, fields: {},
        picture: [{ data: shot, filename: `jpoverlay-${id}.jpg`, fields: [field] }] } });
    }
  } catch (e) { onError(e.message); }
  timer = Date.now() < stopAt ? setTimeout(poll, 700) : null;
}
exports.watch = (data, name, report) => {
  [shot, field, onError] = [data, name, report];
  since = Date.now(); stopAt = Infinity;
  if (!timer) timer = setTimeout(poll, 700);
};
exports.stopSoon = () => { stopAt = Date.now() + 8000; };
