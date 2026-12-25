// A stand-in for the parts of GitHub's API the app uses, held in memory. Nothing here touches the network.
import crypto from 'node:crypto';
const sha = (type, buf) => crypto.createHash('sha1').update(`${type} ${buf.length}\0`).update(buf).digest('hex');
export const KEY = 'github_pat_' + 'T'.repeat(60);
export class FakeRepo {
  constructor({ isPrivate = true, files = {} } = {}) {
    this.private = isPrivate; this.objects = new Map(); this.head = ''; this.calls = []; this.fail = null; this.before = null; this.writable = true; this.lag = 0; this.old = '';
    if (Object.keys(files).length) this.commit(files, 'seed');
  }
  put(type, value) { const buf = Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value)), id = sha(type, buf); this.objects.set(id, value); return id; }
  tree(at = this.head) { return at ? this.objects.get(this.objects.get(at).tree) : {}; }
  // Someone else committing, such as Claude adding clothes. A null value deletes.
  commit(files, message = 'edit') {
    const next = { ...this.tree() };
    for (const [p, v] of Object.entries(files)) { if (v === null) delete next[p]; else next[p] = this.put('blob', Buffer.isBuffer(v) ? v : Buffer.from(typeof v === 'string' ? v : JSON.stringify(v, null, 2) + '\n')); }
    this.head = this.put('commit', { tree: this.put('tree', next), parents: [this.head], message, n: this.objects.size });
  }
  read(path) { const id = this.tree()[path]; return id ? JSON.parse(this.objects.get(id)) : null; }
  list(prefix) { return Object.keys(this.tree()).filter(p => p.startsWith(prefix)); }
  handle(method, path, key, body) {
    this.calls.push(method + ' ' + path);
    const no = (status, message) => ({ status, json: { message } });
    if (this.fail) { const f = this.fail(method, path); if (f) return f; }
    if (key !== KEY) return no(401, 'Bad credentials');
    if (!this.writable && method !== 'GET') return no(403, 'Resource not accessible by personal access token');
    this.before?.(method, path);
    if (path === '') return { status: 200, json: { private: this.private, default_branch: 'main' } };
    if (method === 'GET' && path === '/git/ref/heads/main') {
      if (!this.head) return no(409, 'Git Repository is empty.');
      return { status: 200, json: { object: { sha: this.lag-- > 0 ? this.old : this.head } } };
    }
    if (path === '/contents/README.md') { this.commit({ 'README.md': Buffer.from(body.content, 'base64') }); return { status: 201, json: {} }; }
    let m;
    if (method === 'GET' && (m = /^\/git\/commits\/(\w+)$/.exec(path))) { const c = this.objects.get(m[1]); return c ? { status: 200, json: { sha: m[1], tree: { sha: c.tree } } } : no(404, 'Not Found'); }
    if (method === 'GET' && (m = /^\/git\/trees\/(\w+)\?recursive=1$/.exec(path))) { const t = this.objects.get(m[1]); return t ? { status: 200, json: { sha: m[1], tree: Object.entries(t).map(([p, s]) => ({ path: p, type: 'blob', sha: s })) } } : no(404, 'Not Found'); }
    if (method === 'GET' && (m = /^\/git\/blobs\/(\w+)$/.exec(path))) { const b = this.objects.get(m[1]); return b ? { status: 200, raw: b } : no(404, 'Not Found'); }
    if (method === 'POST' && path === '/git/blobs') return { status: 201, json: { sha: this.put('blob', Buffer.from(body.content, body.encoding)) } };
    if (method === 'POST' && path === '/git/trees') {
      const next = { ...this.objects.get(body.base_tree) };
      for (const e of body.tree) {
        if (e.sha === null) { if (!next[e.path]) return no(422, 'path does not exist'); delete next[e.path]; }
        else next[e.path] = e.sha || this.put('blob', Buffer.from(e.content));
      }
      return { status: 201, json: { sha: this.put('tree', next) } };
    }
    if (method === 'POST' && path === '/git/commits') return { status: 201, json: { sha: this.put('commit', { ...body, n: this.objects.size }) } };
    if (method === 'PATCH' && path === '/git/refs/heads/main') {
      if (this.objects.get(body.sha).parents[0] !== this.head || body.force) return no(422, 'Update is not a fast forward');
      this.old = this.head; this.head = body.sha; if (this.nextLag) { this.lag = this.nextLag; this.nextLag = 0; }
      return { status: 200, json: {} };
    }
    return no(404, 'Not Found');
  }
  // Sends a browser context's calls to api.github.com here instead.
  async attach(context, owner = 'someone', repo = 'wardrobe-data') {
    const root = `https://api.github.com/repos/${owner}/${repo}`, cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    await context.route('https://api.github.com/**', async route => {
      if (context.down) return route.abort('internetdisconnected');
      const q = route.request(), url = q.url();
      if (q.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (!url.startsWith(root)) return route.fulfill({ status: 404, headers: cors, json: { message: 'Not Found' } });
      const r = this.handle(q.method(), url.slice(root.length), (q.headers().authorization || '').replace('Bearer ', ''), q.postDataJSON());
      return route.fulfill({ status: r.status, headers: cors, ...(r.raw ? { body: r.raw, contentType: 'application/octet-stream' } : { json: r.json }) });
    });
  }
}
