// Where the wardrobe is kept: on this device (IndexedDB) and, if the owner links one, in their own private GitHub repo.
// Everything is saved here first, so the app works offline. Syncing happens afterwards, in the background.
//
//   window.wardrobe.db      small document store: items/{id}, wears/{id}, orders/{type}, settings/{name}, wants/{id}
//   window.wardrobe.assets  pictures, by id
//   window.wardrobe.sync    linking, syncing and its status
//   window.wardrobe.backup  one file with everything in it
//
// The repo holds one JSON file per document and one file per picture: see DATA-FORMAT.md.
{
  const KINDS = ['items', 'wears', 'orders', 'settings', 'wants'];
  const PICTURES = ['imageId', 'thumbId', 'originalImageId', 'backImageId', 'openImageId', 'openThumbId', 'insideId', 'frontId', 'wornImageId', 'wornThumbId'];
  // Fields that only make sense together: an edit to one side of a conflict brings its whole group.
  const TOGETHER = [['imageId', 'thumbId', 'originalImageId', 'useOriginal', 'neck'], ['openImageId', 'openThumbId', 'insideId', 'frontId'], ['wornImageId', 'wornThumbId']];
  const EXT = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' }, MIME = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
  const LINK = 'wardrobe.link', API = 'https://api.github.com';

  const hex = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
  const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v;
  const same = (a, b) => a === b || JSON.stringify(sorted(a ?? null)) === JSON.stringify(sorted(b ?? null));
  const isDoc = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const okPath = p => /^(items|wears|orders|settings|wants)\/[\w-]{1,80}$/.test(p);

  /* ---------- this device ---------- */
  // docs:   {path, data, base, sha}. data is what this device shows (null: deleted here), base is what the repo last had.
  // images: {id, type, buf, sha}. sha is empty until the picture is in the repo.
  // meta:   {k, v}
  const ask = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  let opening = null;
  const open = () => opening ||= new Promise((ok, no) => {
    const r = indexedDB.open('wardrobe', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('docs', { keyPath: 'path' }); r.result.createObjectStore('images', { keyPath: 'id' }); r.result.createObjectStore('meta', { keyPath: 'k' }); };
    r.onsuccess = () => { r.result.onclose = r.result.onversionchange = () => { r.result.close(); opening = null; }; ok(r.result); };
    r.onerror = () => { opening = null; no(r.error); };
  });
  // One transaction. fn may only wait on the store's own requests.
  async function tx(mode, fn) {
    const t = (await open()).transaction(['docs', 'images', 'meta'], mode), done = new Promise((ok, no) => { t.oncomplete = ok; t.onabort = t.onerror = () => no(t.error || new Error('aborted')); });
    done.catch(() => {});
    let out;
    try { out = await fn({ docs: t.objectStore('docs'), images: t.objectStore('images'), meta: t.objectStore('meta') }); }
    catch (e) { try { t.abort(); } catch {} throw e; }
    await done;
    return out;
  }
  const getMeta = async (k, or) => (await tx('readonly', s => ask(s.meta.get(k))))?.v ?? or;
  const setMeta = (k, v) => tx('readwrite', s => ask(s.meta.put({ k, v })));

  const docs = new Map(), urls = new Map(), held = new Map(); // what is stored, held in memory: path -> record, picture id -> address, picture id -> its sha
  const watchers = new Set();
  const tabs = 'BroadcastChannel' in window ? new BroadcastChannel('wardrobe') : null; // other open windows of the app
  const kindOf = path => path.split('/')[0];

  function show(id, rec) {
    const old = urls.get(id);
    held.set(id, rec.sha);
    urls.set(id, URL.createObjectURL(new Blob([rec.buf], { type: rec.type })));
    if (old) setTimeout(() => URL.revokeObjectURL(old), 30000);
  }
  async function loadAll() {
    const got = await tx('readonly', async s => {
      const ids = await ask(s.images.getAllKeys()), fresh = [];
      for (const id of ids) if (!urls.has(id)) fresh.push(await ask(s.images.get(id)));
      return { docs: await ask(s.docs.getAll()), here: new Set(ids), fresh };
    });
    docs.clear();
    for (const d of got.docs) docs.set(d.path, d);
    for (const i of got.fresh) show(i.id, i);
    for (const [id, u] of urls) if (!got.here.has(id)) { urls.delete(id); held.delete(id); setTimeout(() => URL.revokeObjectURL(u), 30000); }
  }
  let ready = loadAll();
  const settled = () => !linked() || !!state.last; // false only while a newly linked device waits for its first download
  function emit(kinds = KINDS) {
    for (const w of watchers) if (kinds.includes(w.kind)) w.tell();
  }
  function changed(paths, quiet) {
    emit([...new Set(paths.map(kindOf))]);
    if (!quiet) tabs?.postMessage('changed');
  }
  if (tabs) tabs.onmessage = () => { ready = ready.then(loadAll).then(() => { readLink(); return readLast(); }).then(() => { emit(); tellState(); }); };

  async function write(path, fn) {
    if (!okPath(path)) throw { code: 'invalid_argument' };
    await ready;
    let rec;
    try {
      rec = await tx('readwrite', async s => {
        const r = await ask(s.docs.get(path)) || { path, data: null, base: null, sha: '' };
        r.data = fn(r.data);
        await ask(r.data || r.base ? s.docs.put(r) : s.docs.delete(path));
        return r;
      });
    } catch (e) { throw e?.name === 'QuotaExceededError' ? { code: 'quota_exceeded' } : e; }
    if (rec.data || rec.base) docs.set(path, rec); else docs.delete(path);
    changed([path]);
    navigator.storage?.persist?.().catch(() => {});
    soon();
  }
  const plain = v => JSON.parse(JSON.stringify(v));
  const docRef = path => ({
    id: path.split('/')[1],
    set: v => write(path, () => plain(v)),
    update: v => write(path, old => { if (!old) throw { code: 'invalid_argument' }; return { ...old, ...plain(v) }; }),
    delete: () => write(path, () => null),
  });
  const db = {
    doc: docRef,
    collection: kind => ({
      doc: (id = hex(10)) => docRef(kind + '/' + id),
      onSnapshot(cb, fail) {
        let due = false;
        const w = { kind, tell() {
          if (due) return;
          due = true;
          queueMicrotask(() => { due = false; cb({ docs: [...docs.values()].filter(d => kindOf(d.path) === kind && d.data).map(d => ({ id: d.path.split('/')[1], data: () => d.data })), metadata: { fromCache: !settled() } }); });
        } };
        ready.then(() => { watchers.add(w); w.tell(); }, fail);
        return () => watchers.delete(w);
      },
    }),
  };

  const usedBy = list => new Set(list.flatMap(d => [d.data, d.base].flatMap(v => v ? PICTURES.map(k => v[k]) : [])).filter(Boolean));
  const inUse = list => new Set(list.flatMap(d => d.data ? PICTURES.map(k => d.data[k]) : []).filter(Boolean));
  const assets = {
    async upload(blob) {
      if (!EXT[blob.type]) throw { code: 'unsupported_type', message: 'That kind of picture can’t be saved.' };
      const rec = { id: hex(16), type: blob.type, buf: await blob.arrayBuffer(), sha: '' };
      try { await tx('readwrite', s => ask(s.images.put(rec))); } catch (e) { throw e?.name === 'QuotaExceededError' ? { code: 'quota_exceeded' } : e; }
      show(rec.id, rec);
      return { id: rec.id };
    },
    // Lets a picture go once nothing uses it. In the repo it goes with the next sync.
    async delete(id) {
      await tx('readwrite', async s => {
        if (inUse(await ask(s.docs.getAll())).has(id)) return;
        const rec = await ask(s.images.get(id));
        if (rec?.sha) { const drop = (await ask(s.meta.get('drop')))?.v || []; await ask(s.meta.put({ k: 'drop', v: [...new Set([...drop, id])] })); }
        else await ask(s.images.delete(id));
      });
      soon();
    },
    url: id => urls.get(id) || '',
  };

  /* ---------- putting two versions together ---------- */
  // Field by field: what only one side changed is kept from that side. If both changed the same thing, this device wins,
  // as its edit is the later one to arrive. An edit beats a delete, so nothing is lost by surprise.
  function merge(base, mine, theirs) {
    if (same(mine, theirs) || same(mine, base)) return theirs;
    if (same(theirs, base)) return mine;
    if (!mine || !theirs) return mine || theirs;
    if (!base) return { ...mine, ...theirs }; // both had it before they were linked: the shared copy leads
    const out = {}, keys = new Set([...Object.keys(base), ...Object.keys(mine), ...Object.keys(theirs)]);
    const touched = k => !same(mine[k], base[k]);
    for (const k of keys) {
      const group = TOGETHER.find(g => g.includes(k)), from = (group ? group.some(touched) : touched(k)) ? mine : theirs;
      if (from[k] !== undefined) out[k] = from[k];
    }
    return out;
  }

  /* ---------- GitHub ---------- */
  let link = null; // {owner, repo, token}. Kept only on this device, never in the repo, a backup or an error message.
  const readLink = () => { try { link = JSON.parse(localStorage.getItem(LINK)); } catch { link = null; } if (!link?.token || !link.owner || !link.repo) link = null; };
  readLink();
  const linked = () => !!link;
  const state = { status: 'idle', error: '', last: 0, waiting: 0, pictures: null };
  const listeners = new Set();
  const countWaiting = () => [...docs.values()].filter(d => !same(d.data, d.base)).length;
  function tellState(change) {
    Object.assign(state, change);
    state.waiting = linked() ? countWaiting() : 0;
    for (const l of listeners) l({ ...state, linked: linked(), owner: link?.owner || '', repo: link?.repo || '' });
  }
  const readLast = async () => { state.last = linked() ? await getMeta('last', 0) : 0; };
  ready = ready.then(readLast);

  class SyncError extends Error { constructor(code, text) { super(text); this.code = code; } }
  const WORDS = {
    offline: 'You’re offline. Changes are saved here and will sync when you’re back.',
    key: 'GitHub no longer accepts this key. It may have expired or been deleted. Make a new one and link again.',
    missing: 'That repo can’t be found with this key. Check the name, and that the key was given access to it.',
    readonly: 'This key can read the repo but not save to it. Make a new one with Contents set to “Read and write”.',
    public: 'That repo is public, so anyone could see your clothes. Make it private on GitHub, then try again.',
    busy: 'GitHub is asking for a break. It will try again in a few minutes.',
    down: 'GitHub didn’t answer properly. It will try again soon.',
    crowded: 'Another device kept saving at the same moment. It will try again soon.',
    storage: 'This device has no room left, so not everything could be downloaded.',
  };
  const fail = code => new SyncError(code, WORDS[code]);
  async function gh(to, path, { method = 'GET', body, raw } = {}) {
    let r;
    try {
      r = await fetch(`${to.api || API}/repos/${encodeURIComponent(to.owner)}/${encodeURIComponent(to.repo)}${path}`, {
        method, cache: 'no-store', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(45000),
        headers: { Authorization: 'Bearer ' + to.token, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body && JSON.stringify(body),
      });
      if (r.ok) return raw ? await r.arrayBuffer() : r.status === 204 ? null : await r.json();
    } catch (e) { throw fail(navigator.onLine === false || e?.name !== 'TimeoutError' ? 'offline' : 'down'); }
    if (r.status === 401) throw fail('key');
    if (r.status === 429 || (r.status === 403 && (r.headers.get('x-ratelimit-remaining') === '0' || r.headers.get('retry-after')))) throw fail('busy');
    if (r.status === 403) throw fail('readonly');
    if (r.status === 404) throw fail(method === 'GET' ? 'missing' : 'readonly');
    if (r.status === 409 || r.status === 422) throw new SyncError('clash', WORDS.crowded);
    throw fail('down');
  }
  async function pool(list, n, fn) {
    const todo = [...list];
    await Promise.all(Array.from({ length: Math.min(n, todo.length) }, async () => { while (todo.length) await fn(todo.shift()); }));
  }
  const bytesOf = s => new TextEncoder().encode(s);
  async function blobSha(bytes) { // the name git gives a file's contents
    const head = bytesOf(`blob ${bytes.byteLength}\0`), all = new Uint8Array(head.length + bytes.byteLength);
    all.set(head); all.set(new Uint8Array(bytes), head.length);
    return [...new Uint8Array(await crypto.subtle.digest('SHA-1', all))].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  const base64 = buf => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.slice(f.result.indexOf(',') + 1)); f.onerror = () => no(f.error); f.readAsDataURL(new Blob([buf])); });
  const fileOf = data => JSON.stringify(sorted(data), null, 2) + '\n';

  // Checks a repo before anything is sent to it. Refuses a public one.
  async function inspect(to) {
    const r = await gh(to, '');
    if (r.private !== true) throw fail('public');
    return { branch: r.default_branch || 'main' };
  }
  async function headOf(to, branch) {
    const at = () => gh(to, `/git/ref/heads/${encodeURIComponent(branch)}`);
    try { return (await at()).object.sha; }
    catch (e) {
      if (e.code !== 'clash' && e.code !== 'missing') throw e;
      // A brand new repo has no branch yet. Its first file is the guide to its own format.
      const guide = await fetch('DATA-FORMAT.md').then(r => r.ok ? r.text() : '').catch(() => '') || '# Wardrobe data\n';
      await gh(to, '/contents/README.md', { method: 'PUT', body: { message: 'Set up the wardrobe', content: await base64(bytesOf(guide)) } });
      return (await at()).object.sha;
    }
  }
  const treeOf = async (to, commit) => {
    const root = (await gh(to, '/git/commits/' + commit)).tree.sha, files = new Map(), pics = new Map();
    for (const f of (await gh(to, `/git/trees/${root}?recursive=1`)).tree) {
      if (f.type !== 'blob') continue;
      const d = /^((?:items|wears|orders|settings|wants)\/[\w-]{1,80})\.json$/.exec(f.path), p = /^images\/([\w-]{8,64})\.(webp|png|jpe?g)$/.exec(f.path);
      if (d) files.set(d[1], f.sha);
      if (p) pics.set(p[1], { sha: f.sha, path: f.path, type: MIME[p[2]] });
    }
    return { commit, root, files, pics };
  };

  let checked = '', tree = null;
  async function pull(to, tree) {
    // Read every file that differs from what this device last saw, then fold them all in at once.
    const mine = await tx('readonly', s => ask(s.docs.getAll())), known = new Map(mine.map(d => [d.path, d.sha])), got = new Map(), broken = new Set();
    await pool([...tree.files].filter(([p, sha]) => known.get(p) !== sha), 6, async ([p, sha]) => {
      const text = new TextDecoder().decode(await gh(to, '/git/blobs/' + sha, { raw: true }));
      let v = null;
      try { v = JSON.parse(text); } catch {}
      if (isDoc(v)) got.set(p, { v, sha }); else broken.add(p); // a file with a typo is left alone, not treated as deleted
    });
    const gone = mine.filter(d => d.base && !tree.files.has(d.path)).map(d => d.path);
    if (got.size || gone.length) {
      await tx('readwrite', async s => {
        for (const [path, { v, sha }] of got) {
          const r = await ask(s.docs.get(path)) || { path, data: null, base: null, sha: '' };
          // Deleted here but changed elsewhere: merge() brings it back.
          r.data = r.base || r.data ? merge(r.base, r.data, v) : v;
          r.base = v; r.sha = sha;
          await ask(s.docs.put(r));
        }
        for (const path of gone) {
          const r = await ask(s.docs.get(path));
          if (!r) continue;
          r.data = merge(r.base, r.data, null); r.base = null; r.sha = '';
          await ask(r.data ? s.docs.put(r) : s.docs.delete(path));
        }
      });
      await loadAll();
      changed([...got.keys(), ...gone]);
    }
    return broken;
  }
  // Downloads the pictures this device's clothes need and doesn't have yet, small ones first so the rows fill quickly.
  async function fetchPictures(to, tree) {
    const list = [...docs.values()].filter(d => d.data), small = new Set(list.map(d => d.data.thumbId || d.data.imageId));
    const need = [...inUse(list)].filter(id => tree.pics.has(id) && (!held.has(id) || (held.get(id) && held.get(id) !== tree.pics.get(id).sha))).sort((a, b) => small.has(b) - small.has(a));
    let done = 0, painted = Date.now();
    if (need.length) tellState({ pictures: [0, need.length] });
    try {
      await pool(need, 6, async id => {
        const p = tree.pics.get(id), rec = { id, type: p.type, buf: await gh(to, '/git/blobs/' + p.sha, { raw: true }), sha: p.sha };
        try { await tx('readwrite', s => ask(s.images.put(rec))); } catch (e) { throw e?.name === 'QuotaExceededError' ? fail('storage') : e; }
        show(id, rec);
        tellState({ pictures: [++done, need.length] });
        if (Date.now() - painted > 700) { painted = Date.now(); changed(['items/x'], true); }
      });
    } finally { tellState({ pictures: null }); if (done) changed(['items/x']); }
  }
  // Sends everything this device has changed as one commit. Returns false when there was nothing to send.
  async function push(to, tree, branch, broken) {
    const { list, drop } = await tx('readonly', async s => ({ list: await ask(s.docs.getAll()), drop: (await ask(s.meta.get('drop')))?.v || [] }));
    const dirty = list.filter(d => !same(d.data, d.base) && !broken.has(d.path)), used = inUse(list);
    const dropNow = drop.filter(id => !used.has(id) && tree.pics.has(id));
    const wanted = [...inUse(list)].filter(id => !tree.pics.has(id)), sent = [], entries = [];
    await pool(wanted, 3, async id => {
      const rec = await tx('readonly', s => ask(s.images.get(id)));
      if (!rec) return;
      const { sha } = await gh(to, '/git/blobs', { method: 'POST', body: { content: await base64(rec.buf), encoding: 'base64' } });
      const path = `images/${id}.${EXT[rec.type] || 'webp'}`;
      sent.push({ id, sha, path, type: rec.type });
      entries.push({ path, mode: '100644', type: 'blob', sha });
    });
    for (const d of dirty) {
      if (d.data) entries.push({ path: d.path + '.json', mode: '100644', type: 'blob', content: fileOf(d.data) });
      else if (tree.files.has(d.path)) entries.push({ path: d.path + '.json', mode: '100644', type: 'blob', sha: null });
    }
    for (const id of dropNow) entries.push({ path: tree.pics.get(id).path, mode: '100644', type: 'blob', sha: null });
    let next = tree;
    if (entries.length) {
      const made = await gh(to, '/git/trees', { method: 'POST', body: { base_tree: tree.root, tree: entries } });
      const n = dirty.length, commit = await gh(to, '/git/commits', { method: 'POST', body: { message: n ? `Update ${n} ${n === 1 ? 'entry' : 'entries'} from the app` : 'Update pictures from the app', tree: made.sha, parents: [tree.commit] } });
      await gh(to, `/git/refs/heads/${encodeURIComponent(branch)}`, { method: 'PATCH', body: { sha: commit.sha, force: false } });
      next = { commit: commit.sha, root: made.sha, files: new Map(tree.files), pics: new Map(tree.pics) };
    }
    const shas = new Map(await Promise.all(dirty.filter(d => d.data).map(async d => [d.path, await blobSha(bytesOf(fileOf(d.data)))])));
    for (const d of dirty) if (d.data) next.files.set(d.path, shas.get(d.path)); else next.files.delete(d.path);
    for (const p of sent) next.pics.set(p.id, p);
    for (const id of dropNow) next.pics.delete(id);
    await tx('readwrite', async s => {
      for (const d of dirty) {
        const r = await ask(s.docs.get(d.path));
        if (!r) continue;
        r.base = d.data; r.sha = shas.get(d.path) || ''; // anything changed while sending stays different, so it goes next time
        await ask(r.data || r.base ? s.docs.put(r) : s.docs.delete(d.path));
      }
      for (const p of sent) { const r = await ask(s.images.get(p.id)); if (r) { r.sha = p.sha; await ask(s.images.put(r)); held.set(p.id, p.sha); } }
      const left = ((await ask(s.meta.get('drop')))?.v || []).filter(id => !drop.includes(id));
      await ask(s.meta.put({ k: 'drop', v: left }));
      for (const id of drop) if (!used.has(id)) await ask(s.images.delete(id));
      if (next !== tree) { const past = (await ask(s.meta.get('past')))?.v || []; await ask(s.meta.put({ k: 'past', v: [...past, tree.commit].slice(-30) })); }
      await ask(s.meta.put({ k: 'head', v: next.commit }));
    });
    return { next, sent: entries.length > 0 };
  }
  // Pictures that came from the repo, are gone from it and are used by nothing.
  async function tidy(tree) {
    const old = [...held].filter(([id, sha]) => sha && !tree.pics.has(id)).map(([id]) => id);
    if (old.length) await tx('readwrite', async s => {
      const used = usedBy(await ask(s.docs.getAll()));
      for (const id of old) if (!used.has(id)) await ask(s.images.delete(id));
    });
  }

  // What "all here" is noted down as. It names the kinds of picture too, so that after an update that adds one, the device
  // looks again for pictures the older version didn't know to download.
  const whole = commit => [commit, ...PICTURES].join(' ');
  async function syncOnce(to) {
    const at = to.owner + '/' + to.repo;
    if (checked?.at !== at) checked = { at, ...await inspect(to) }; // once each time the app opens
    const { branch } = checked;
    for (let go = 0; go < 5; go++) {
      const [head, past, seen] = [await headOf(to, branch), await getMeta('past', []), await getMeta('head', '')];
      if (link !== to) return;
      const idle = !countWaiting() && !(await getMeta('drop', [])).length;
      if (idle && whole(head) === await getMeta('whole', '')) return; // nothing new on either side
      // Right after a save GitHub can briefly answer with the commit before it. That is old news, not a change.
      const stale = past.includes(head) && seen && head !== seen;
      let now = tree?.commit === (stale ? seen : head) && tree.at === at ? tree : { ...await treeOf(to, stale ? seen : head), at };
      const broken = await pull(to, now);
      if (link !== to) return;
      try {
        const { next } = await push(to, now, branch, broken);
        tree = { ...next, at };
        await fetchPictures(to, tree);
        await tidy(tree);
        await setMeta('whole', whole(tree.commit));
        await loadAll();
        return;
      } catch (e) { if (e.code !== 'clash') throw e; tree = null; await new Promise(ok => setTimeout(ok, 400 * (go + 1) + Math.random() * 400)); } // someone else saved first: take theirs in and try again
    }
    throw fail('crowded');
  }
  let running = null, again = false, timer = 0;
  const locked = fn => navigator.locks ? navigator.locks.request('wardrobe-sync', fn) : fn(); // one window at a time
  function syncNow() {
    if (!linked()) return Promise.resolve();
    if (running) { again = true; return running; }
    clearTimeout(timer);
    running = (async () => {
      await ready;
      const to = link;
      tellState({ status: 'syncing' });
      try {
        await locked(() => syncOnce(to));
        if (link !== to) return;
        const first = !state.last, last = Date.now();
        await setMeta('last', last);
        tellState({ status: 'idle', error: '', last });
        if (first) emit();
        tabs?.postMessage('changed');
      } catch (e) {
        if (link !== to) return;
        if (!(e instanceof SyncError)) console.error('Sync failed:', e?.name, e?.message);
        tellState({ status: e.code === 'offline' ? 'offline' : 'error', error: e instanceof SyncError ? e.message : WORDS.down });
      }
    })().finally(() => { running = null; if (again) { again = false; soon(); } });
    return running;
  }
  function soon() {
    if (!linked()) return;
    tellState();
    clearTimeout(timer);
    timer = setTimeout(syncNow, 1500);
  }

  // Forgets which repo everything came from but keeps the clothes. Linking again then adds this device's clothes to that repo.
  const forget = () => tx('readwrite', async s => {
    for (const r of await ask(s.docs.getAll())) { if (!r.data) { await ask(s.docs.delete(r.path)); continue; } r.base = null; r.sha = ''; await ask(s.docs.put(r)); }
    await new Promise((ok, no) => { const r = s.images.openCursor(); r.onerror = () => no(r.error); r.onsuccess = () => { const c = r.result; if (!c) return ok(); if (c.value.sha) c.update({ ...c.value, sha: '' }); c.continue(); }; });
    await ask(s.meta.clear());
    for (const id of held.keys()) held.set(id, '');
  });

  // A link code carries the repo and its key after the #, a part of an address that browsers never send anywhere.
  const parseCode = text => {
    const m = /#link=([\w.-]{1,100})\/([\w.-]{1,100})\/((?:github_pat_|ghp_)\w{20,250})\s*$/.exec(String(text).trim());
    return m ? { owner: m[1], repo: m[2], token: m[3] } : null;
  };
  const sync = {
    now: syncNow,
    watch(cb) { listeners.add(cb); ready.then(() => tellState()); },
    parseCode,
    isKey: t => /^(github_pat_|ghp_)\w{20,250}$/.test(t),
    code: () => link ? `${location.origin}${location.pathname.replace(/[^/]*$/, '')}#link=${link.owner}/${link.repo}/${link.token}` : '',
    // Checks the key and repo first, and changes nothing if they don't work.
    async link(to) {
      to = { owner: to.owner, repo: to.repo, token: to.token };
      const info = await inspect(to);
      if (running) await running;
      const before = link;
      if (!before || before.owner !== to.owner || before.repo !== to.repo) await forget();
      link = to; tree = null; checked = { at: to.owner + '/' + to.repo, ...info };
      localStorage.setItem(LINK, JSON.stringify(to));
      await readLast();
      await loadAll();
      emit(); tellState({ status: 'syncing', error: '' });
      await syncNow();
    },
    async unlink() {
      link = null; localStorage.removeItem(LINK); clearTimeout(timer); tree = null; checked = '';
      if (running) await running;
      await locked(forget);
      await loadAll();
      emit(); tellState({ status: 'idle', error: '', last: 0 });
      tabs?.postMessage('changed');
    },
  };
  addEventListener('online', syncNow);
  addEventListener('offline', () => { if (linked()) tellState({ status: 'offline', error: WORDS.offline }); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden || countWaiting()) syncNow(); });
  setInterval(() => { if (!document.hidden) syncNow(); }, 60000);
  ready.then(syncNow, () => {});

  /* ---------- a backup file ---------- */
  const FORMAT = 'wardrobe-backup';
  const backup = {
    async make() {
      await ready;
      const list = [...docs.values()].filter(d => d.data), parts = [`{"format":"${FORMAT}","version":1,"made":"${new Date().toISOString()}","docs":${JSON.stringify(Object.fromEntries(list.map(d => [d.path, d.data])))},"images":{`];
      let n = 0;
      for (const id of inUse(list)) {
        const r = await tx('readonly', s => ask(s.images.get(id)));
        if (r) parts.push(`${n++ ? ',' : ''}${JSON.stringify(id)}:{"type":${JSON.stringify(r.type)},"data":"${await base64(r.buf)}"}`);
      }
      return new Blob([...parts, '}}'], { type: 'application/json' });
    },
    // Adds what this device doesn't have. Anything already here stays as it is.
    async restore(file) {
      let b;
      try { b = JSON.parse(await file.text()); } catch {}
      if (b?.format !== FORMAT || !isDoc(b.docs) || !isDoc(b.images)) throw new Error('That isn’t a Wardrobe backup file.');
      const add = Object.entries(b.docs).filter(([p, v]) => okPath(p) && isDoc(v) && !docs.get(p)?.data), need = usedBy(add.map(([, data]) => ({ data })));
      for (const [id, v] of Object.entries(b.images)) {
        if (!need.has(id) || urls.has(id) || !/^[\w-]{8,64}$/.test(id) || !EXT[v?.type] || typeof v.data !== 'string') continue;
        const rec = { id, type: v.type, buf: Uint8Array.from(atob(v.data), c => c.charCodeAt(0)).buffer, sha: '' };
        await tx('readwrite', s => ask(s.images.put(rec)));
        show(id, rec);
      }
      await tx('readwrite', async s => { for (const [path, data] of add) { const r = await ask(s.docs.get(path)) || { path, base: null, sha: '' }; await ask(s.docs.put({ ...r, data })); } });
      await loadAll();
      changed(KINDS.map(k => k + '/x'));
      soon();
      return add.filter(([p]) => p.startsWith('items/')).length;
    },
  };

  window.wardrobe = { db, assets, sync, backup, merge };
}
