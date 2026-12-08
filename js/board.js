// Design Board: an infinite canvas for system design diagrams.
// Pan/zoom, ~35 components, connectors, zones, sticky notes, undo/redo, copy/paste, align,
// multiple boards saved in localStorage, templates, a traffic simulation (QPS → utilisation),
// an automatic design review, live-checked challenges, and export to PNG / SVG / JSON / Mermaid.
import { ICONS as BASE } from './scene.js';
import { TEMPLATES, CHALLENGES, LEARN } from './board-data.js';

const NS = 'http://www.w3.org/2000/svg';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const uid = (p = 'n') => p + Math.random().toString(36).slice(2, 9);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = v => v >= 1e6 ? (v / 1e6).toFixed(v >= 1e7 ? 0 : 1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + 'k' : String(Math.round(v));

const ICONS = {
  ...BASE,
  phone: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2',
  monitor: 'M3 4h18v12H3zM8 20h8M12 16v4',
  queue: 'M3 7h18v10H3zM9 7v10M15 7v10',
  cloud: 'M7 18a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.6-1.5A4 4 0 1 1 17.5 18z',
  box: 'M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7M12 11v10',
  fn: 'M15 3h-2a3 3 0 0 0-3 3v12a3 3 0 0 1-3 3M7 10h8',
  radio: 'M12 12h.01M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8',
  stream: 'M3 6h14M3 12h18M3 18h10',
  mail: 'M3 5h18v14H3zM3 5l9 7 9-7',
  frame: 'M3 3h18v18H3z',
  note: 'M5 3h14v12l-6 6H5zM13 21v-6h6',
  text: 'M5 5h14M12 5v14M9 19h6',
};

export const CATS = { Clients: '#a78bfa', Edge: '#60a5fa', Compute: '#2dd4bf', Data: '#fbbf24', Messaging: '#f472b6', Platform: '#94a3b8', AI: '#818cf8', Code: '#f97316', Annotate: '#9ca3af' };
// type: [label, category, icon, shape, capacity per instance (req/s, 0 = not modelled), flow behaviour, help]
export const TYPES = {
  users: ['Users', 'Clients', 'user', 'users', 0, 'source', 'Where traffic starts. Set the peak requests per second it generates.'],
  client: ['Web browser', 'Clients', 'monitor', 'box', 0, 'source', 'A browser client. Generates traffic.'],
  mobile: ['Mobile app', 'Clients', 'phone', 'box', 0, 'source', 'A mobile client. Generates traffic; often offline, often on slow networks.'],
  iot: ['Devices / IoT', 'Clients', 'chip', 'box', 0, 'source', 'Many small devices sending telemetry.'],
  extapi: ['External service', 'Clients', 'cloud', 'box', 5000, 'pass', 'A third-party API (payments, SMS, push). Plan for its rate limits, latency and outages.'],
  dns: ['DNS', 'Edge', 'globe', 'box', 0, 'sink', 'Resolves names to addresses; can route by geography or health. Cached heavily, so it carries little load.'],
  cdn: ['CDN', 'Edge', 'cloud', 'box', 0, 'cache', 'Edge caches close to users. Only misses (1 − hit ratio) reach the origin.'],
  lb: ['Load balancer', 'Edge', 'scale', 'box', 50000, 'split', 'Spreads requests across its targets and removes unhealthy ones. Run at least two.'],
  gateway: ['API gateway', 'Edge', 'route', 'box', 20000, 'split', 'Single entry point: routing, auth, rate limiting, request shaping.'],
  waf: ['WAF / firewall', 'Edge', 'shield', 'box', 50000, 'pass', 'Filters malicious traffic before it reaches your services.'],
  service: ['Service', 'Compute', 'server', 'box', 1000, 'pass', 'Stateless application servers. Scale horizontally with replicas.'],
  ws: ['WebSocket server', 'Compute', 'chat', 'box', 2000, 'pass', 'Holds long-lived connections for real-time push. Stateful: clients must find the right server.'],
  worker: ['Workers', 'Compute', 'gear', 'box', 500, 'pass', 'Background consumers that process jobs from a queue or log.'],
  fn: ['Serverless function', 'Compute', 'fn', 'box', 1000, 'pass', 'Scales to zero and up automatically; mind cold starts and concurrency limits.'],
  cron: ['Scheduler', 'Compute', 'clock', 'box', 0, 'source', 'Starts work on a schedule. Generates traffic.'],
  sql: ['SQL database', 'Data', 'db', 'cyl', 5000, 'pass', 'Relational, transactional. Scale reads with replicas and caches, writes by sharding.'],
  nosql: ['NoSQL database', 'Data', 'db', 'cyl', 20000, 'pass', 'Document or wide-column store, partitioned for horizontal scale.'],
  kv: ['Key-value store', 'Data', 'key', 'cyl', 50000, 'pass', 'Get/put by key at high throughput; partitioned and replicated.'],
  cache: ['Cache', 'Data', 'bolt', 'box', 100000, 'cache', 'In-memory cache (Redis, Memcached). Only misses (1 − hit ratio) flow onward.'],
  obj: ['Object storage', 'Data', 'box', 'box', 0, 'pass', 'Blobs: images, video, backups (S3-like). Highly durable, scales on its own.'],
  search: ['Search index', 'Data', 'search', 'cyl', 3000, 'pass', 'Inverted index for full-text and filtered search.'],
  warehouse: ['Data warehouse', 'Data', 'grid', 'cyl', 200, 'pass', 'Columnar analytics store for large scans, not for serving requests.'],
  vector: ['Vector database', 'Data', 'sparkle', 'cyl', 2000, 'pass', 'Approximate nearest-neighbour search over embeddings.'],
  tsdb: ['Time-series DB', 'Data', 'chart', 'cyl', 50000, 'pass', 'Metrics and events by time; compression and downsampling.'],
  queue: ['Message queue', 'Messaging', 'queue', 'queue', 20000, 'pass', 'Buffers work between producers and consumers; absorbs spikes.'],
  topic: ['Pub/Sub topic', 'Messaging', 'radio', 'queue', 50000, 'pass', 'Every subscriber gets a copy of each message.'],
  stream: ['Event log (Kafka)', 'Messaging', 'stream', 'queue', 100000, 'pass', 'Partitioned, replayable log; consumers track offsets.'],
  auth: ['Auth service', 'Platform', 'lock', 'box', 5000, 'pass', 'Issues and validates identities and tokens.'],
  idgen: ['ID generator', 'Platform', 'flag', 'box', 50000, 'pass', 'Hands out unique (often time-ordered) IDs.'],
  coord: ['Coordination', 'Platform', 'key', 'box', 5000, 'pass', 'etcd / ZooKeeper: leader election, membership, config.'],
  monitor: ['Monitoring', 'Platform', 'chart', 'box', 0, 'sink', 'Logs, metrics, traces and alerts.'],
  notify: ['Push / email / SMS', 'Platform', 'mail', 'box', 5000, 'pass', 'Delivery to user devices through providers.'],
  llm: ['LLM inference (GPU)', 'AI', 'llm', 'box', 20, 'pass', 'GPU servers running a model. Low requests/s per replica; batching raises it.'],
  embed: ['Embedding model', 'AI', 'brain', 'box', 500, 'pass', 'Turns text into vectors for retrieval.'],
  class: ['Class (UML)', 'Code', 'code', 'class', 0, 'none', 'A UML class box for low-level design: name, a stereotype in the subtitle («interface», «abstract», «enum»), then fields and methods one per line.'],
  zone: ['Zone / region', 'Annotate', 'frame', 'zone', 0, 'none', 'A frame to group components: region, VPC, data centre, team boundary. Dragging it moves what is inside.'],
  note: ['Sticky note', 'Annotate', 'note', 'note', 0, 'none', 'Requirements, estimates, assumptions, open questions.'],
  text: ['Text', 'Annotate', 'text', 'text', 0, 'none', 'A free text label.'],
};
const SHAPE = { class: [210, 120], box: [160, 60], cyl: [160, 74], queue: [170, 58], users: [140, 80], zone: [440, 280], note: [200, 120], text: [200, 40] };
const SWATCH = ['', '#2dd4bf', '#60a5fa', '#a78bfa', '#f472b6', '#fbbf24', '#4ade80', '#f87171', '#94a3b8'];

/* ---------------- storage ---------------- */
const LS = 'loop:boards';
const idx = () => { try { return JSON.parse(localStorage.getItem(LS)) || { list: [], cur: null }; } catch { return { list: [], cur: null }; } };
const saveIdx = x => localStorage.setItem(LS, JSON.stringify(x));
const loadB = id => { try { return JSON.parse(localStorage.getItem('loop:board:' + id)); } catch { return null; } };
function store(b) {
  b.updated = Date.now();
  try { localStorage.setItem('loop:board:' + b.id, JSON.stringify(b)); } catch { toast('Could not save: browser storage is full. Export to JSON.'); }
  const x = idx(), e = x.list.find(i => i.id === b.id);
  if (e) { e.name = b.name; e.updated = b.updated; } else x.list.unshift({ id: b.id, name: b.name, updated: b.updated });
  x.cur = b.id; saveIdx(x);
}
function makeBoard(name, tpl) {
  const t = tpl ? JSON.parse(JSON.stringify(tpl)) : { nodes: [], edges: [] };
  return { id: uid('b'), name, nodes: t.nodes || [], edges: t.edges || [], notes: t.notes || '', view: null, challenge: null };
}

// Copies a lesson diagram (at its current step) into a new board. Called from the lesson page.
const ICON2TYPE = { server: 'service', db: 'sql', user: 'client', search: 'search', globe: 'cdn', shield: 'waf', bolt: 'cache', layers: 'queue', chart: 'monitor', llm: 'llm', brain: 'embed', lock: 'auth', key: 'kv', clock: 'cron', gear: 'worker', chat: 'ws', route: 'gateway', scale: 'lb', flag: 'idgen', folder: 'obj', doc: 'obj', grid: 'warehouse', sparkle: 'vector', graph: 'nosql', code: 'service', tool: 'service', filter: 'gateway', eye: 'monitor', dollar: 'extapi', chip: 'iot', play: 'service' };
export function boardFromLesson(L, st) {
  const { nodes, edges } = sceneToBoard(L.nodes, st);
  const b = makeBoard(`${L.t} (from lesson)`, { nodes, edges, notes: `Copied from the lesson “${L.t}”. Edit freely: add replicas, caches and queues, then turn on Simulate traffic and run a Review.` });
  store(b);
}
// Converts a lesson/project diagram state into board nodes and edges (positions scaled for the board).
export function sceneToBoard(defs = {}, st = {}) {
  const L = { nodes: defs };
  const shown = new Set(st.show || Object.keys(L.nodes || {}));
  const nodes = [];
  for (const [id, d0] of Object.entries(L.nodes || {})) {
    if (!shown.has(id)) continue;
    const d = { ...d0, ...(st.n?.[id] || {}) };
    if (d.k === 'plot') continue;
    let type = d.k === 'class' ? 'class' : d.k === 'db' ? 'sql' : d.k === 'user' ? 'users' : d.k === 'text' ? 'note' : d.k === 'chips' ? 'note' : d.k === 'doc' ? 'obj' : (ICON2TYPE[d.i] || 'service');
    if (d.t2) type = d.t2;
    const label = d.k === 'text' ? (d.t || d.l || '') : d.k === 'chips' ? `${d.l ? d.l + ': ' : ''}${(d.c || []).join(', ')}` : String(d.l || '').replace(/\n/g, ' ');
    const extra = d.k === 'class' ? { fields: (d.fs || []).join('\n'), methods: (d.ms || []).join('\n') } : {};
    nodes.push({ id, type, x: Math.round(d.x * 1.35), y: Math.round(d.y * 1.35), label, sub: d.k === 'text' ? '' : (d.sub || ''), ...extra, props: d.k === 'user' ? { qps: 1000 } : { ...(d.props || {}) } });
  }
  const ids = new Set(nodes.map(n => n.id));
  const edges = (st.f || []).filter(([a, b]) => ids.has(a) && ids.has(b)).map(([a, b, kind, label], i) => ({ id: `e${i}_${a}_${b}`, from: a, to: b, label: label || '', style: kind === 'acc2' ? 'async' : kind === 'dim' ? 'data' : 'sync' }));
  return { nodes, edges };
}

/* ---------------- module state ---------------- */
let B, root, svg, world, gEdges, gNodes, gOver, grid, mini, panel, V, sel = new Set(), undoS = [], redoS = [];
let simOn = false, SIM = null, tool = 'select', snapOn = true, spaceDown = false, tab = 'inspect', hlIds = new Set(), clip = null, raf = 0, saveT = 0;
const P = {};
function readPal() {
  const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
  Object.assign(P, { bg: v('--bg'), panel: v('--panel'), panel2: v('--panel2'), node: v('--node'), line: v('--line'), line2: v('--line2'), text: v('--text'), muted: v('--muted'), faint: v('--faint'), acc: v('--acc'), acc2: v('--acc2'), warn: v('--warn'), bad: v('--bad'), good: v('--good'), grid: v('--grid'), dark: document.documentElement.dataset.theme !== 'light' });
}
const node = id => B.nodes.find(n => n.id === id);
const edge = id => B.edges.find(e => e.id === id);
const T = n => TYPES[n.type] || TYPES.service;
const lines = s => String(s || '').split('\n').filter(x => x.trim() !== '');
const classH = n => 34 + (/^«/.test(n.sub || '') ? 14 : 0) + Math.max(1, lines(n.fields).length) * 15 + Math.max(1, lines(n.methods).length) * 15 + 18;
const dims = n => { const d = SHAPE[T(n)[3]]; return [n.w || d[0], n.h || (T(n)[3] === 'class' ? classH(n) : d[1])]; };
const colOf = n => n.color || CATS[T(n)[1]];
const capOf = n => { const c = n.props?.cap !== undefined && n.props.cap !== '' ? +n.props.cap : T(n)[4]; return c > 0 ? c * Math.max(1, +(n.props?.replicas || 1)) : 0; };
const snap = v => snapOn ? Math.round(v / 10) * 10 : v;
const mk = (tag, a = {}, p) => { const e = document.createElementNS(NS, tag); for (const k in a) if (a[k] !== undefined && a[k] !== null) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
const tx = (p, x, y, s, a = {}) => { const t = mk('text', { x, y, ...a }, p); t.textContent = s; return t; };
function wrap(s, max) {
  const out = [];
  for (const para of String(s).split('\n')) { let line = ''; for (const w of para.split(' ')) { if ((line + ' ' + w).trim().length > max && line) { out.push(line); line = w; } else line = (line + ' ' + w).trim(); } out.push(line); }
  return out;
}
const snapshot = () => JSON.stringify({ nodes: B.nodes, edges: B.edges, notes: B.notes });
function pushUndo(s = snapshot()) { undoS.push(s); if (undoS.length > 120) undoS.shift(); redoS = []; }
function restore(s) { const o = JSON.parse(s); B.nodes = o.nodes; B.edges = o.edges; B.notes = o.notes || ''; sel = new Set([...sel].filter(id => node(id) || edge(id))); changed(); }
function undo() { if (!undoS.length) return; redoS.push(snapshot()); restore(undoS.pop()); }
function redo() { if (!redoS.length) return; undoS.push(snapshot()); restore(redoS.pop()); }
function mutate(fn) { pushUndo(); fn(); changed(); }
function changed(full = true) {
  clearTimeout(saveT); saveT = setTimeout(() => store(B), 250);
  if (simOn || tab === 'review' || tab === 'challenge') SIM = simulate();
  draw(); if (full) side();
}

/* ---------------- simulation ---------------- */
function simulate() {
  const N = new Map(B.nodes.map(n => [n.id, n])), out = new Map(), inc = new Map();
  for (const e of B.edges) {
    if (e.style === 'data' || !N.has(e.from) || !N.has(e.to)) continue;
    if (!out.has(e.from)) out.set(e.from, []); out.get(e.from).push(e);
    if (!inc.has(e.to)) inc.set(e.to, []); inc.get(e.to).push(e);
  }
  const order = [], state = new Map(), back = new Set();
  const visit = id => { state.set(id, 1); for (const e of out.get(id) || []) { const s = state.get(e.to); if (s === 1) back.add(e.id); else if (!s) visit(e.to); } state.set(id, 2); order.push(id); };
  for (const n of B.nodes) if (T(n)[5] === 'source' && !state.get(n.id)) visit(n.id);
  for (const n of B.nodes) if (!state.get(n.id)) visit(n.id);
  order.reverse();
  const flow = {}, ef = {}, util = {};
  const has = v => v !== undefined && v !== null && v !== '';
  for (const id of order) {
    const n = N.get(id), beh = T(n)[5];
    let q = beh === 'source' ? +(n.props?.qps ?? 1000) || 0 : 0;
    for (const e of inc.get(id) || []) if (!back.has(e.id)) q += ef[e.id] || 0;
    flow[id] = q;
    const cap = capOf(n); util[id] = cap ? q / cap : null;
    const outs = (out.get(id) || []).filter(e => !back.has(e.id)), fixed = outs.filter(e => has(e.share));
    const rest = Math.max(0, 1 - fixed.reduce((a, e) => a + (+e.share || 0) / 100, 0));
    for (const e of outs) {
      let s;
      if (has(e.share)) s = (+e.share || 0) / 100;
      else if (beh === 'split') s = rest / Math.max(1, outs.length - fixed.length);
      else if (beh === 'cache') s = 1 - clamp(+(n.props?.hit ?? (n.type === 'cdn' ? 90 : 80)), 0, 100) / 100;
      else if (beh === 'sink' || beh === 'none') s = 0;
      else s = 1;
      ef[e.id] = q * s;
    }
  }
  return { flow, ef, util };
}

/* ---------------- review ---------------- */
const DATA = ['sql', 'nosql', 'kv', 'vector', 'warehouse', 'search', 'tsdb'];
const NOSPOF = new Set(['class', 'users', 'client', 'mobile', 'iot', 'extapi', 'dns', 'cdn', 'obj', 'monitor', 'cron', 'zone', 'note', 'text', 'notify']);
function review() {
  const S = SIM || simulate(), F = [], add = (lvl, msg, ids = []) => F.push({ lvl, msg, ids });
  const real = B.nodes.filter(n => T(n)[1] !== 'Annotate');
  if (!real.length) return { F: [{ lvl: 'info', msg: 'The board is empty. Drag components from the left, or start from a template.', ids: [] }], score: null };
  const outE = id => B.edges.filter(e => e.from === id), inE = id => B.edges.filter(e => e.to === id);
  for (const n of real) {
    const u = S.util[n.id], name = `**${n.label || T(n)[0]}**`;
    if (u !== null && u > 1) add('bad', `${name} is overloaded: ${fmt(S.flow[n.id])}/s against a capacity of ${fmt(capOf(n))}/s (${Math.round(u * 100)}%). Add replicas, put a cache in front, or shard.`, [n.id]);
    else if (u !== null && u > .75) add('warn', `${name} is running hot at ${Math.round(u * 100)}% of capacity. Leave headroom for spikes and for losing an instance.`, [n.id]);
    if (!NOSPOF.has(n.type) && +(n.props?.replicas || 1) < 2 && inE(n.id).some(e => e.style !== 'data') && (S.flow[n.id] > 0 || !simOn)) {
      const sameTypePeers = real.filter(m => m.type === n.type && m.id !== n.id && B.edges.some(e => (e.from === n.id && e.to === m.id) || (e.to === n.id && e.from === m.id))).length;
      if (!sameTypePeers) add('warn', `${name} runs as a single instance: a single point of failure. ${DATA.includes(n.type) ? 'Add a replica with failover.' : 'Set replicas to 2 or more.'}`, [n.id]);
    }
    if (!outE(n.id).length && !inE(n.id).length) add('info', `${name} is not connected to anything.`, [n.id]);
  }
  const clients = real.filter(n => T(n)[1] === 'Clients' && n.type !== 'extapi');
  for (const c of clients) {
    for (const e of outE(c.id)) {
      const t = node(e.to); if (!t) continue;
      if (DATA.includes(t.type)) add('bad', `Clients talk to **${t.label || T(t)[0]}** directly. Put a service in between for auth, validation, pooling and evolution.`, [c.id, t.id]);
      if ((t.type === 'service') && (+(t.props?.replicas || 1) > 1)) add('warn', `Clients reach the replicated **${t.label || 'service'}** without a load balancer or gateway in front.`, [c.id, t.id]);
    }
    const directSvc = outE(c.id).map(e => node(e.to)).filter(t => t && t.type === 'service');
    if (directSvc.length > 1) add('warn', 'Clients connect to several app servers directly. Put a load balancer in front.', [c.id, ...directSvc.map(t => t.id)]);
  }
  for (const n of real.filter(n => ['sql', 'nosql'].includes(n.type))) {
    const u = S.util[n.id];
    const cached = B.edges.some(e => e.to === n.id && node(e.from)?.type === 'cache');
    if (!cached && u !== null && u > .5) add('tip', `**${n.label || T(n)[0]}** is busy (${Math.round(u * 100)}%) and has no cache in front. For read-heavy traffic, add a cache.`, [n.id]);
  }
  for (const n of real.filter(n => ['queue', 'topic', 'stream'].includes(n.type))) {
    if (!outE(n.id).length) add('bad', `Nothing consumes from **${n.label || T(n)[0]}**: messages pile up forever.`, [n.id]);
    if (!inE(n.id).length) add('warn', `Nothing produces into **${n.label || T(n)[0]}**.`, [n.id]);
  }
  for (const n of real.filter(n => n.type === 'worker')) {
    const reqIn = inE(n.id).filter(e => e.style !== 'data');
    if (reqIn.length && !reqIn.some(e => ['queue', 'topic', 'stream', 'cron'].includes(node(e.from)?.type))) add('tip', `**${n.label || 'Workers'}** usually pull from a queue or log, which gives buffering and retries.`, [n.id]);
  }
  for (const n of real.filter(n => n.type === 'llm')) {
    if (!B.nodes.some(m => ['gateway', 'cache'].includes(m.type))) add('tip', 'LLM calls are slow and expensive: a gateway (rate limits, fallbacks) or a cache in front helps.', [n.id]);
  }
  if (real.length > 4 && !real.some(n => n.type === 'monitor')) add('tip', 'Add **monitoring** (logs, metrics, traces, alerts): you cannot operate what you cannot see.', []);
  if (real.length > 3 && !real.some(n => T(n)[5] === 'source')) add('info', 'Add a **Users** or client node and set its traffic to turn on the capacity checks.', []);
  const w = { bad: 15, warn: 6, tip: 2, info: 0 };
  const score = Math.max(0, 100 - F.reduce((a, f) => a + w[f.lvl], 0));
  const rank = { bad: 0, warn: 1, tip: 2, info: 3 };
  F.sort((a, b) => rank[a.lvl] - rank[b.lvl]);
  return { F, score };
}
function helpers() {
  const S = SIM || simulate(), arr = t => Array.isArray(t) ? t : [t];
  const of = t => B.nodes.filter(n => arr(t).includes(n.type));
  const link = (a, b) => B.edges.some(e => arr(a).includes(node(e.from)?.type) && arr(b).includes(node(e.to)?.type));
  const reach = (a, b) => {
    const targets = new Set(of(b).map(n => n.id)), seen = new Set(), st = of(a).map(n => n.id);
    while (st.length) { const id = st.pop(); for (const e of B.edges) if (e.from === id && !seen.has(e.to)) { if (targets.has(e.to)) return true; seen.add(e.to); st.push(e.to); } }
    return false;
  };
  return {
    has: (t, n = 1) => of(t).length >= n, count: t => of(t).length, link, reach,
    // label helpers for guided-project checks: named(/shortener/i), linkN(/api/i, /cache/i), async(types, types)
    named: re => B.nodes.some(n => re.test(n.label || '')),
    linkN: (ra, rb) => B.edges.some(e => ra.test(node(e.from)?.label || '') && rb.test(node(e.to)?.label || '')),
    async: (a, b) => B.edges.some(e => e.style === 'async' && arr(a).includes(node(e.from)?.type) && arr(b).includes(node(e.to)?.type)),
    rep: (t, n) => of(t).some(x => +(x.props?.replicas || 1) >= n),
    noOverload: () => B.nodes.some(n => T(n)[5] === 'source') && Object.values(S.util).every(u => u === null || u <= 1),
  };
}

/* ---------------- drawing ---------------- */
function applyView() {
  if (!root) return;
  world.setAttribute('transform', `translate(${V.x},${V.y}) scale(${V.z})`);
  grid.setAttribute('patternTransform', `translate(${V.x},${V.y}) scale(${V.z})`);
  root.querySelector('#bzoom').textContent = Math.round(V.z * 100) + '%';
  B.view = V; drawMini();
}
function draw() { cancelAnimationFrame(raf); raf = requestAnimationFrame(drawNow); }
function drawNow() {
  if (!root) return;
  readPal();
  gEdges.innerHTML = ''; gNodes.innerHTML = '';
  renderInto(gEdges, gNodes, false);
  drawMini();
}
function renderInto(ge, gn, exporting) {
  const zones = B.nodes.filter(n => n.type === 'zone'), rest = B.nodes.filter(n => n.type !== 'zone');
  for (const n of zones) drawNode(gn, n, exporting);
  for (const e of B.edges) drawEdge(ge, e, exporting);
  for (const n of rest) drawNode(gn, n, exporting);
}
function clipPt(n, tx2, ty2) {
  const [w, h] = dims(n), dx = tx2 - n.x, dy = ty2 - n.y;
  const s = Math.min(Math.abs((w / 2 + 5) / (dx || 1e-6)), Math.abs((h / 2 + 5) / (dy || 1e-6)));
  return [n.x + dx * s, n.y + dy * s];
}
function edgeGeom(A, Bn) {
  const [x1, y1] = clipPt(A, Bn.x, Bn.y), [x2, y2] = clipPt(Bn, A.x, A.y);
  const horiz = Math.abs(x2 - x1) > Math.abs(y2 - y1), k = .45;
  const c1 = horiz ? [x1 + (x2 - x1) * k, y1] : [x1, y1 + (y2 - y1) * k], c2 = horiz ? [x2 - (x2 - x1) * k, y2] : [x2, y2 - (y2 - y1) * k];
  const d = `M${x1},${y1} C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${x2},${y2}`;
  const mx = (x1 + 3 * c1[0] + 3 * c2[0] + x2) / 8, my = (y1 + 3 * c1[1] + 3 * c2[1] + y2) / 8;
  return { d, mx, my, len: Math.hypot(x2 - x1, y2 - y1) };
}
function marker(defs, color) {
  const id = 'ar' + color.replace(/[^a-z0-9]/gi, '');
  if (!defs.querySelector('#' + id)) {
    const m = mk('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
    mk('path', { d: 'M0,0 L10,5 L0,10 z', fill: color }, m);
  }
  return `url(#${id})`;
}
function drawEdge(p, e, exporting) {
  const A = node(e.from), Bn = node(e.to); if (!A || !Bn) return;
  const g = mk('g', { 'data-eid': exporting ? null : e.id, class: 'be' }, p);
  const { d, mx, my, len } = edgeGeom(A, Bn);
  const on = sel.has(e.id) && !exporting;
  const col = on ? P.acc : e.color || (e.style === 'async' ? P.acc2 : e.style === 'data' ? P.muted : (P.dark ? '#8b96ad' : '#5b6478'));
  const defs = p.ownerSVGElement.querySelector('defs');
  const pid = (exporting ? 'x' : 'p') + e.id;
  if (!exporting) mk('path', { d, stroke: 'transparent', 'stroke-width': 14, fill: 'none' }, g);
  mk('path', { d, id: pid, fill: 'none', stroke: col, 'stroke-width': on ? 2.6 : 1.7, 'stroke-dasharray': e.style === 'async' ? '7 5' : e.style === 'data' ? '2 5' : null, 'stroke-linecap': 'round',
    'marker-end': e.dir === 'none' ? null : marker(defs, col), 'marker-start': e.dir === 'both' ? marker(defs, col) : null }, g);
  const q = simOn && SIM ? SIM.ef[e.id] : undefined;
  if (!exporting && simOn && q > 0) {
    const dur = clamp(3.2 - Math.log10(q + 1) * .55, .5, 3.2) * Math.max(.6, len / 260), n = q > 5000 ? 4 : q > 500 ? 3 : 2;
    for (let i = 0; i < n; i++) { const c = mk('circle', { r: 3.6, fill: e.style === 'async' ? P.acc2 : P.acc, class: 'simdot' }, g); const am = mk('animateMotion', { dur: dur + 's', repeatCount: 'indefinite', begin: (i * dur / n) + 's' }, c); mk('mpath', { href: '#' + pid }, am); }
  }
  const lab = [e.label, simOn && q !== undefined ? `${fmt(q)}/s` : ''].filter(Boolean).join(' · ');
  if (lab) {
    const w = lab.length * 6.3 + 12;
    mk('rect', { x: mx - w / 2, y: my - 9, width: w, height: 18, rx: 5, fill: P.panel, stroke: on ? P.acc : 'none' }, g);
    tx(g, mx, my + 4, lab, { 'text-anchor': 'middle', 'font-size': 10.5, fill: P.muted });
  }
}
function drawNode(p, n, exporting) {
  const t = T(n), shape = t[3], [w, h] = dims(n), x0 = n.x - w / 2, y0 = n.y - h / 2, col = colOf(n);
  const on = sel.has(n.id) && !exporting, warnHl = hlIds.has(n.id) && !exporting;
  const g = mk('g', { 'data-id': exporting ? null : n.id, class: 'bn' + (on ? ' on' : '') }, p);
  if (n.notes && !exporting) mk('title', {}, g).textContent = n.notes;
  const u = simOn && SIM ? SIM.util[n.id] : null;
  const stroke = on ? P.acc : warnHl ? P.bad : u !== null && u !== undefined ? (u > 1 ? P.bad : u > .75 ? P.warn : P.good) : P.line2;
  const sw = on || warnHl ? 2.4 : 1.5;
  if (shape === 'zone') {
    mk('rect', { x: x0, y: y0, width: w, height: h, rx: 14, fill: col, 'fill-opacity': .06, stroke: on ? P.acc : col, 'stroke-width': on ? 2.2 : 1.4, 'stroke-dasharray': '8 6' }, g);
    tx(g, x0 + 14, y0 + 22, n.label || 'Zone', { 'font-size': 13, 'font-weight': 700, fill: col });
    if (n.sub) tx(g, x0 + 14, y0 + 38, n.sub, { 'font-size': 11, fill: P.muted });
  } else if (shape === 'note') {
    mk('rect', { x: x0 + 3, y: y0 + 5, width: w, height: h, rx: 4, fill: 'rgba(0,0,0,.15)' }, g);
    mk('rect', { x: x0, y: y0, width: w, height: h, rx: 4, fill: n.color ? n.color : '#fde68a', stroke: on ? P.acc : '#d9a90f', 'stroke-width': on ? 2.4 : 1 }, g);
    wrap(n.label || '', Math.floor((w - 20) / 6.9)).slice(0, Math.floor((h - 14) / 16)).forEach((ln, i) => tx(g, x0 + 10, y0 + 22 + i * 16, ln, { 'font-size': 12.5, fill: '#3b2a05' }));
  } else if (shape === 'text') {
    const lines = String(n.label || 'Text').split('\n');
    if (on) mk('rect', { x: x0, y: y0, width: w, height: h, rx: 6, fill: 'none', stroke: P.acc, 'stroke-dasharray': '4 4' }, g);
    else mk('rect', { x: x0, y: y0, width: w, height: h, fill: 'transparent' }, g);
    lines.forEach((ln, i) => tx(g, n.x, n.y + 6 - (lines.length - 1) * 10 + i * 20, ln, { 'text-anchor': 'middle', 'font-size': n.props?.size || 17, 'font-weight': 700, fill: n.color || P.text }));
  } else if (shape === 'class') {
    const st = /^«/.test(n.sub || '') ? n.sub : '';
    mk('rect', { x: x0 + 3, y: y0 + 5, width: w, height: h, rx: 6, fill: 'rgba(0,0,0,.14)' }, g);
    mk('rect', { x: x0, y: y0, width: w, height: h, rx: 6, fill: P.node, stroke, 'stroke-width': sw }, g);
    mk('rect', { x: x0 + 1, y: y0 + 1, width: w - 2, height: 4, rx: 2, fill: col }, g);
    let yy = y0 + 20;
    if (st) { tx(g, n.x, yy, st, { 'text-anchor': 'middle', 'font-size': 10.5, 'font-style': 'italic', fill: P.muted }); yy += 14; }
    tx(g, n.x, yy, n.label || 'Class', { 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, 'font-style': /interface|abstract/.test(st) ? 'italic' : null, fill: P.text });
    yy += 10; mk('line', { x1: x0, y1: yy, x2: x0 + w, y2: yy, stroke: P.line2 }, g); yy += 15;
    const fl = lines(n.fields), ml = lines(n.methods), mono = { 'font-size': 11, 'font-family': 'ui-monospace, Menlo, Consolas, monospace', fill: P.muted };
    (fl.length ? fl : ['']).forEach(f => { tx(g, x0 + 10, yy, f, mono); yy += 15; });
    mk('line', { x1: x0, y1: yy - 10, x2: x0 + w, y2: yy - 10, stroke: P.line2 }, g); yy += 4;
    (ml.length ? ml : ['']).forEach(m => { tx(g, x0 + 10, yy, m, { ...mono, fill: P.text }); yy += 15; });
  } else if (shape === 'users') {
    if (on || warnHl) mk('rect', { x: x0, y: y0, width: w, height: h, rx: 12, fill: 'none', stroke, 'stroke-width': sw, 'stroke-dasharray': '4 4' }, g);
    else mk('rect', { x: x0, y: y0, width: w, height: h, fill: 'transparent' }, g);
    const cs = ['#2dd4bf', '#a78bfa', '#fbbf24'];
    for (let i = 0; i < 3; i++) { const cx = n.x + (i - 1) * 26; mk('circle', { cx, cy: n.y - 22, r: 8, fill: cs[i], opacity: .9 }, g); mk('path', { d: `M${cx - 11},${n.y + 4} a11 11 0 0 1 22 0 z`, fill: cs[i], opacity: .75 }, g); }
    tx(g, n.x, n.y + 22, n.label || 'Users', { 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 600, fill: P.text });
    if (n.sub) tx(g, n.x, n.y + 36, n.sub, { 'text-anchor': 'middle', 'font-size': 10.5, fill: P.muted });
  } else {
    const reps = +(n.props?.replicas || 1);
    if (reps > 1) for (let k = 2; k >= 1; k--) {
      if (shape === 'cyl') mk('path', { d: cyl(x0 + k * 6, y0 - k * 6, w, h), fill: P.node, stroke: P.line2, 'stroke-width': 1, opacity: .8 }, g);
      else mk('rect', { x: x0 + k * 6, y: y0 - k * 6, width: w, height: h, rx: 10, fill: P.node, stroke: P.line2, 'stroke-width': 1, opacity: .8 }, g);
    }
    mk('rect', { x: x0 + 3, y: y0 + 5, width: w, height: h, rx: 10, fill: 'rgba(0,0,0,.14)' }, g);
    if (shape === 'cyl') {
      mk('path', { d: cyl(x0, y0, w, h), fill: P.node, stroke, 'stroke-width': sw }, g);
      mk('path', { d: `M${x0},${y0 + 10} a${w / 2},10 0 0 0 ${w},0`, fill: 'none', stroke, 'stroke-width': sw }, g);
    } else {
      mk('rect', { x: x0, y: y0, width: w, height: h, rx: 10, fill: P.node, stroke, 'stroke-width': sw }, g);
      mk('rect', { x: x0 + 1, y: y0 + 1, width: w - 2, height: 4, rx: 2, fill: col }, g);
      if (shape === 'queue') for (const dx of [34, 24, 14]) mk('line', { x1: x0 + w - dx, y1: y0 + 12, x2: x0 + w - dx, y2: y0 + h - 8, stroke: col, 'stroke-width': 1.5, opacity: .7 }, g);
    }
    const ico = ICONS[t[2]], cy = n.y + (shape === 'cyl' ? 5 : 1), hasIco = ico && w >= 110;
    if (hasIco) { const ig = mk('g', { transform: `translate(${x0 + 12},${cy - 12})` }, g); mk('path', { d: ico, fill: 'none', stroke: col, 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, ig); }
    const lx = hasIco ? x0 + 44 : n.x, anchor = hasIco ? 'start' : 'middle', maxc = Math.floor((w - (hasIco ? 52 : 16) - (shape === 'queue' ? 36 : 0)) / 7.2);
    const lab = String(n.label || t[0]), lines = wrap(lab, maxc).slice(0, 2), sub = n.sub ? wrap(n.sub, Math.floor(maxc * 1.15))[0] : '';
    const base = cy + 4 - (lines.length - 1) * 7.5 - (sub ? 7 : 0);
    lines.forEach((ln, i) => tx(g, lx, base + i * 15, ln, { 'text-anchor': anchor, 'font-size': 13, 'font-weight': 600, fill: P.text }));
    if (sub) tx(g, lx, base + lines.length * 15 - 1, sub, { 'text-anchor': anchor, 'font-size': 10.5, fill: P.muted });
    if (reps > 1) { const bw = String(reps).length * 7 + 18; mk('rect', { x: x0 + w - bw + 8, y: y0 - 9, width: bw, height: 18, rx: 9, fill: col }, g); tx(g, x0 + w - bw / 2 + 8, y0 + 4, '×' + reps, { 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: '#06131a' }); }
  }
  // traffic pill
  if (simOn && SIM && T(n)[1] !== 'Annotate') {
    const q = SIM.flow[n.id] || 0, uu = SIM.util[n.id];
    const label = `${fmt(q)}/s` + (uu !== null && uu !== undefined ? ` · ${Math.round(uu * 100)}%` : '');
    const pw = label.length * 6.4 + 16, py = y0 - (+(n.props?.replicas || 1) > 1 ? 30 : 18);
    const pc = uu === null || uu === undefined ? P.muted : uu > 1 ? P.bad : uu > .75 ? P.warn : P.good;
    mk('rect', { x: n.x - pw / 2, y: py - 10, width: pw, height: 20, rx: 10, fill: P.panel2, stroke: pc }, g);
    tx(g, n.x, py + 4, label, { 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 600, fill: pc });
  }
  if (!exporting) {
    for (const [px, py, sd] of [[n.x, y0, 't'], [x0 + w, n.y, 'r'], [n.x, y0 + h, 'b'], [x0, n.y, 'l']]) mk('circle', { cx: px, cy: py, r: 5.5, class: 'bport', 'data-port': n.id + ':' + sd }, g);
    if (on && sel.size === 1) mk('rect', { x: x0 + w - 6, y: y0 + h - 6, width: 12, height: 12, rx: 3, class: 'bresize', 'data-resize': n.id }, g);
  }
}
const cyl = (x0, y0, w, h) => `M${x0},${y0 + 10} a${w / 2},10 0 0 1 ${w},0 v${h - 20} a${w / 2},10 0 0 1 ${-w},0 z`;

function bbox(list = B.nodes) {
  if (!list.length) return { x: -400, y: -300, w: 800, h: 600 };
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const n of list) { const [w, h] = dims(n); a = Math.min(a, n.x - w / 2); b = Math.min(b, n.y - h / 2 - 34); c = Math.max(c, n.x + w / 2 + 14); d = Math.max(d, n.y + h / 2 + 8); }
  return { x: a, y: b, w: c - a, h: d - b };
}
function drawMini() {
  if (!mini || !root) return;
  const bb = bbox(), r = svg.getBoundingClientRect();
  const vx = -V.x / V.z, vy = -V.y / V.z, vw = r.width / V.z, vh = r.height / V.z;
  const x = Math.min(bb.x, vx), y = Math.min(bb.y, vy), X = Math.max(bb.x + bb.w, vx + vw), Y = Math.max(bb.y + bb.h, vy + vh);
  const pad = 40; mini.setAttribute('viewBox', `${x - pad} ${y - pad} ${X - x + pad * 2} ${Y - y + pad * 2}`);
  mini.innerHTML = '';
  for (const n of B.nodes) { const [w, h] = dims(n); mk('rect', { x: n.x - w / 2, y: n.y - h / 2, width: w, height: h, rx: 8, fill: n.type === 'zone' ? 'none' : colOf(n), stroke: n.type === 'zone' ? colOf(n) : 'none', 'stroke-width': 6, opacity: n.type === 'zone' ? .6 : .75 }, mini); }
  mk('rect', { x: vx, y: vy, width: vw, height: vh, fill: 'none', stroke: P.acc || '#2dd4bf', 'stroke-width': Math.max(4, (X - x) / 120), rx: 6 }, mini);
}

/* ---------------- view helpers ---------------- */
const toWorld = (cx, cy) => { const r = svg.getBoundingClientRect(); return [(cx - r.left - V.x) / V.z, (cy - r.top - V.y) / V.z]; };
function zoomAt(f, cx, cy) {
  const r = svg.getBoundingClientRect(); cx ??= r.left + r.width / 2; cy ??= r.top + r.height / 2;
  const z = clamp(V.z * f, .1, 4), [wx, wy] = toWorld(cx, cy);
  V.z = z; V.x = cx - r.left - wx * z; V.y = cy - r.top - wy * z; applyView();
}
function fit(list) {
  const r = svg.getBoundingClientRect(), bb = bbox(list && list.length ? list : B.nodes);
  if (!r.width) return;
  const z = clamp(Math.min((r.width - 80) / bb.w, (r.height - 80) / bb.h), .15, 1.5);
  V.z = z; V.x = r.width / 2 - (bb.x + bb.w / 2) * z; V.y = r.height / 2 - (bb.y + bb.h / 2) * z; applyView();
}
function centerWorld() { const r = svg.getBoundingClientRect(); return toWorld(r.left + r.width / 2, r.top + r.height / 2); }

/* ---------------- editing ---------------- */
function addNode(type, x, y, extra = {}) {
  const n = { id: uid(), type, x: snap(x), y: snap(y), label: extra.label ?? (type === 'note' ? 'Requirements, estimates, assumptions…' : type === 'text' ? 'Title' : TYPES[type][0]), sub: '', props: TYPES[type][5] === 'source' ? { qps: 1000 } : {}, ...extra };
  B.nodes.push(n); return n;
}
function addEdge(from, to) {
  if (from === to || B.edges.some(e => e.from === from && e.to === to)) return null;
  const a = node(from), b = node(to);
  const style = [a, b].some(n => ['queue', 'topic', 'stream'].includes(n?.type)) ? 'async' : 'sync';
  const e = { id: uid('e'), from, to, label: '', style }; B.edges.push(e); return e;
}
function del(ids = sel) {
  if (!ids.size) return;
  mutate(() => {
    B.nodes = B.nodes.filter(n => !ids.has(n.id));
    B.edges = B.edges.filter(e => !ids.has(e.id) && !ids.has(e.from) && !ids.has(e.to));
    sel = new Set();
  });
}
function copySel() {
  const ns = B.nodes.filter(n => sel.has(n.id)); if (!ns.length) return false;
  const ids = new Set(ns.map(n => n.id));
  clip = JSON.stringify({ nodes: ns, edges: B.edges.filter(e => ids.has(e.from) && ids.has(e.to)) });
  try { localStorage.setItem('loop:clip', clip); } catch { /* ignore */ }
  return true;
}
function paste(dx = 30, dy = 30) {
  const c = clip || localStorage.getItem('loop:clip'); if (!c) return;
  const o = JSON.parse(c), map = {};
  mutate(() => {
    sel = new Set();
    for (const n of o.nodes) { const m = { ...JSON.parse(JSON.stringify(n)), id: uid(), x: n.x + dx, y: n.y + dy }; map[n.id] = m.id; B.nodes.push(m); sel.add(m.id); }
    for (const e of o.edges) B.edges.push({ ...e, id: uid('e'), from: map[e.from], to: map[e.to] });
  });
}
function inside(z, n) { const [w, h] = dims(z); return n !== z && Math.abs(n.x - z.x) < w / 2 && Math.abs(n.y - z.y) < h / 2; }

/* ---------------- inline editors ---------------- */
function editLabel(n) {
  const r = svg.getBoundingClientRect(), [w, h] = dims(n), host = root.querySelector('.bd-canvas');
  const multi = n.type === 'note' || n.type === 'text';
  const ta = document.createElement('textarea');
  ta.className = 'bd-edit'; ta.value = n.label || '';
  const sx = n.x * V.z + V.x, sy = n.y * V.z + V.y;
  const ew = Math.max(160, w * V.z), eh = multi ? Math.max(60, h * V.z) : 34;
  Object.assign(ta.style, { left: (sx - ew / 2) + 'px', top: (sy - eh / 2) + 'px', width: ew + 'px', height: eh + 'px' });
  host.appendChild(ta); ta.focus(); ta.select();
  let done = false;
  const finish = ok => { if (done) return; done = true; const v = ta.value; ta.remove(); if (ok && v !== n.label) mutate(() => { n.label = v; }); };
  ta.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') finish(false); if (e.key === 'Enter' && !(multi && e.shiftKey) && !multi) { e.preventDefault(); finish(true); } if (e.key === 'Enter' && multi && (e.ctrlKey || e.metaKey)) finish(true); };
  ta.onblur = () => finish(true);
  void r;
}
function editEdgeLabel(e) {
  const A = node(e.from), Bn = node(e.to); if (!A || !Bn) return;
  const { mx, my } = edgeGeom(A, Bn), host = root.querySelector('.bd-canvas');
  const inp = document.createElement('input'); inp.className = 'bd-edit'; inp.value = e.label || ''; inp.placeholder = 'label, e.g. HTTPS, reads, replication';
  Object.assign(inp.style, { left: (mx * V.z + V.x - 110) + 'px', top: (my * V.z + V.y - 16) + 'px', width: '220px', height: '32px' });
  host.appendChild(inp); inp.focus(); inp.select();
  let done = false;
  const finish = ok => { if (done) return; done = true; const v = inp.value; inp.remove(); if (ok && v !== e.label) mutate(() => { e.label = v; }); };
  inp.onkeydown = ev => { ev.stopPropagation(); if (ev.key === 'Escape') finish(false); if (ev.key === 'Enter') finish(true); };
  inp.onblur = () => finish(true);
}
function quickAdd(cx, cy, fromId) {
  root.querySelector('.bd-quick')?.remove();
  const host = root.querySelector('.bd-canvas'), r = host.getBoundingClientRect();
  const box = document.createElement('div'); box.className = 'bd-quick';
  box.style.left = clamp(cx - r.left, 10, r.width - 250) + 'px'; box.style.top = clamp(cy - r.top, 10, r.height - 300) + 'px';
  box.innerHTML = `<input placeholder="Add a component… (cache, queue, db)"><div class="bd-qlist"></div>`;
  host.appendChild(box);
  const inp = box.querySelector('input'), list = box.querySelector('.bd-qlist');
  const [wx, wy] = toWorld(cx, cy);
  let hits = [], k = 0;
  const show = () => {
    const q = inp.value.trim().toLowerCase();
    const rank = ([id, t]) => { const l = t[0].toLowerCase(); return id === q || l === q ? 0 : l.startsWith(q) || id.startsWith(q) ? 1 : l.split(/[\s/(]+/).some(w => w.startsWith(q)) ? 2 : 3; };
    hits = Object.entries(TYPES).filter(([id, t]) => !q || (id + ' ' + t[0] + ' ' + t[1]).toLowerCase().includes(q)).sort((a, b) => q ? rank(a) - rank(b) : 0).slice(0, 9); k = 0;
    list.innerHTML = hits.map(([id, t], i) => `<button data-t="${id}" class="${i ? '' : 'sel'}"><i style="background:${CATS[t[1]]}"></i>${esc(t[0])}<small>${t[1]}</small></button>`).join('') || '<p class="note">No match</p>';
  };
  const pick = type => {
    box.remove();
    mutate(() => { const n = addNode(type, wx, wy); if (fromId) addEdge(fromId, n.id); sel = new Set([n.id]); });
  };
  inp.oninput = show;
  inp.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Escape') box.remove();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); k = (k + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; list.querySelectorAll('button').forEach((b, i) => b.classList.toggle('sel', i === k)); }
    if (e.key === 'Enter' && hits[k]) pick(hits[k][0]);
  };
  list.onpointerdown = e => { const b = e.target.closest('[data-t]'); if (b) { e.preventDefault(); pick(b.dataset.t); } };
  inp.onblur = () => setTimeout(() => box.remove(), 150);
  show(); inp.focus();
}

/* ---------------- export ---------------- */
function slug() { return (B.name || 'design').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'design'; }
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
function exportSVG() {
  readPal();
  const bb = bbox(), pad = 40, wasSel = sel; sel = new Set();
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('xmlns', NS); s.setAttribute('viewBox', `${bb.x - pad} ${bb.y - pad - 30} ${bb.w + pad * 2} ${bb.h + pad * 2 + 30}`);
  s.setAttribute('width', Math.round(bb.w + pad * 2)); s.setAttribute('height', Math.round(bb.h + pad * 2 + 30));
  s.setAttribute('font-family', 'Inter, Segoe UI, Helvetica, Arial, sans-serif');
  mk('defs', {}, s);
  mk('rect', { x: bb.x - pad, y: bb.y - pad - 30, width: bb.w + pad * 2, height: bb.h + pad * 2 + 30, fill: P.bg }, s);
  tx(s, bb.x - pad + 18, bb.y - pad - 4, B.name || 'Design', { 'font-size': 16, 'font-weight': 700, fill: P.text });
  const ge = mk('g', {}, s), gn = mk('g', {}, s);
  renderInto(ge, gn, true);
  sel = wasSel;
  return { str: '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(s), w: bb.w + pad * 2, h: bb.h + pad * 2 + 30 };
}
async function exportPNG(scale = 2) {
  const { str, w, h } = exportSVG();
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(str);
  await img.decode();
  const c = document.createElement('canvas'), k = Math.min(scale, 16000 / Math.max(w, h));
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const ctx = c.getContext('2d'); ctx.fillStyle = P.bg; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
  c.toBlob(b => download(b, slug() + '.png'), 'image/png');
}
function mermaid() {
  const id = s => 'n_' + s.replace(/[^a-zA-Z0-9_]/g, '_');
  const q = s => String(s || '').replace(/"/g, "'");
  const shape = n => { const t = T(n)[3], l = q(n.label || T(n)[0]) + (n.sub ? `<br/><small>${q(n.sub)}</small>` : ''); return t === 'cyl' ? `[("${l}")]` : t === 'queue' ? `[["${l}"]]` : t === 'users' ? `(("${l}"))` : `["${l}"]`; };
  const lines = ['flowchart LR'];
  const placed = new Set();
  for (const z of B.nodes.filter(n => n.type === 'zone')) {
    lines.push(`  subgraph ${id(z.id)}["${q(z.label)}"]`);
    for (const n of B.nodes.filter(n => !['zone', 'note', 'text'].includes(n.type) && !placed.has(n.id) && inside(z, n))) { lines.push(`    ${id(n.id)}${shape(n)}`); placed.add(n.id); }
    lines.push('  end');
  }
  for (const n of B.nodes.filter(n => !['zone', 'note', 'text'].includes(n.type) && !placed.has(n.id))) lines.push(`  ${id(n.id)}${shape(n)}`);
  for (const e of B.edges) { const ar = e.style === 'async' ? '-.->' : e.style === 'data' ? '-.-' : '-->'; lines.push(`  ${id(e.from)} ${ar}${e.label ? `|"${q(e.label)}"|` : ''} ${id(e.to)}`); }
  return lines.join('\n');
}
function importJSON(file) {
  const r = new FileReader();
  r.onload = () => {
    try {
      const o = JSON.parse(r.result);
      if (!Array.isArray(o.nodes) || !Array.isArray(o.edges)) throw new Error('not a board');
      const nodes = o.nodes.filter(n => n && typeof n.id === 'string' && TYPES[n.type] && isFinite(n.x) && isFinite(n.y)).map(n => ({ id: n.id, type: n.type, x: +n.x, y: +n.y, w: n.w ? +n.w : undefined, h: n.h ? +n.h : undefined, label: String(n.label ?? ''), sub: String(n.sub ?? ''), notes: String(n.notes ?? ''), fields: n.fields !== undefined ? String(n.fields) : undefined, methods: n.methods !== undefined ? String(n.methods) : undefined, color: typeof n.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(n.color) ? n.color : undefined, props: typeof n.props === 'object' && n.props ? Object.fromEntries(Object.entries(n.props).filter(([, v]) => typeof v === 'number' || typeof v === 'string').map(([k, v]) => [k, v])) : {} }));
      const ids = new Set(nodes.map(n => n.id));
      const edges = o.edges.filter(e => e && ids.has(e.from) && ids.has(e.to)).map(e => ({ id: String(e.id || uid('e')), from: e.from, to: e.to, label: String(e.label ?? ''), style: ['sync', 'async', 'data'].includes(e.style) ? e.style : 'sync', dir: ['both', 'none'].includes(e.dir) ? e.dir : undefined, share: e.share !== undefined && e.share !== '' ? +e.share : undefined }));
      const b = makeBoard(String(o.name || file.name.replace(/\.json$/i, '')).slice(0, 80) + ' (imported)', { nodes, edges, notes: String(o.notes || '') });
      store(b); open(b.id); toast(`Imported ${nodes.length} components and ${edges.length} connections.`);
    } catch (err) { toast('That file is not a board JSON.'); }
  };
  r.readAsText(file);
}
function toast(msg) {
  const t = document.createElement('div'); t.className = 'bd-toast'; t.textContent = msg;
  (root || document.body).appendChild(t); setTimeout(() => t.classList.add('show'), 10); setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2600);
}

/* ---------------- side panels ---------------- */
const field = (label, html, hint = '') => `<label class="bd-f"><span>${label}</span>${html}${hint ? `<small>${hint}</small>` : ''}</label>`;
function side() {
  if (!panel) return;
  root.querySelectorAll('.bd-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  if (tab === 'review') return sideReview();
  if (tab === 'challenge') return sideChallenge();
  const ns = B.nodes.filter(n => sel.has(n.id)), es = B.edges.filter(e => sel.has(e.id));
  if (ns.length === 1 && !es.length) return sideNode(ns[0]);
  if (es.length === 1 && !ns.length) return sideEdge(es[0]);
  if (ns.length + es.length > 1) {
    panel.innerHTML = `<h3>${ns.length} components${es.length ? `, ${es.length} connections` : ''}</h3>
      <div class="bd-btns">${ns.length > 1 ? `<button class="btn" data-a="al-l">⇤ Align left</button><button class="btn" data-a="al-c">↔ Centre</button><button class="btn" data-a="al-t">⇡ Align top</button><button class="btn" data-a="al-m">↕ Middle</button><button class="btn" data-a="di-h">Distribute ↔</button><button class="btn" data-a="di-v">Distribute ↕</button>` : ''}</div>
      <div class="bd-btns"><button class="btn" data-a="zone">▢ Group in a zone</button><button class="btn" data-a="dup">Duplicate</button><button class="btn" data-a="del">Delete</button></div>
      ${ns.length > 1 ? field('Replicas for all', `<input type="number" min="1" max="999" data-all="replicas" placeholder="e.g. 3">`) : ''}`;
    return;
  }
  const real = B.nodes.filter(n => T(n)[1] !== 'Annotate').length;
  panel.innerHTML = `<h3>Board</h3>
    ${field('Name', `<input data-b="name" value="${esc(B.name)}">`)}
    <p class="note">${real} components · ${B.edges.length} connections</p>
    ${field('Requirements, estimates, decisions', `<textarea data-b="notes" rows="7" placeholder="Functional requirements, non-functional requirements, back-of-envelope numbers, API, data model, trade-offs…">${esc(B.notes || '')}</textarea>`, 'Saved with the board and exported in the JSON.')}
    <div class="bd-help"><b>Quick help</b>
    <ul><li>Drag a component from the left, or <b>double-click</b> empty space and type.</li>
    <li>Hover a component and drag from a <b>dot</b> to connect. Drop on empty space to create and connect in one go.</li>
    <li>Double-click to rename. <kbd>Del</kbd> deletes, <kbd>Ctrl</kbd>+<kbd>Z</kbd>/<kbd>Y</kbd> undo/redo, <kbd>Ctrl</kbd>+<kbd>C</kbd>/<kbd>V</kbd>/<kbd>D</kbd> copy, paste, duplicate.</li>
    <li>Scroll to zoom, drag with <kbd>Space</kbd>, the middle button or the Hand tool to pan. <kbd>F</kbd> fits the design, <kbd>Shift</kbd>-drag selects a box.</li>
    <li><b>Simulate traffic</b> pushes requests/s from client nodes through the graph and shows the load on each component.</li></ul></div>`;
}
function sideNode(n) {
  const t = T(n), beh = t[5], cat = t[1], learn = LEARN[n.type];
  const opts = Object.entries(TYPES).map(([id, x]) => `<option value="${id}" ${id === n.type ? 'selected' : ''}>${x[1]} · ${esc(x[0])}</option>`).join('');
  const u = SIM && simOn ? SIM.util[n.id] : null;
  panel.innerHTML = `<h3><i class="bd-dot" style="background:${colOf(n)}"></i>${esc(t[0])}</h3>
    <p class="note">${esc(t[6])}${learn ? ` <a href="https://pranav-sri-vasthav-tenali-gnana.github.io/learn-system-design/#/${learn}/1" target="_blank" rel="noopener">Learn more in Fanout ↗</a>` : ''}</p>
    ${field(n.type === 'note' ? 'Text' : 'Label', n.type === 'note' || n.type === 'text' ? `<textarea data-n="label" rows="4">${esc(n.label)}</textarea>` : `<input data-n="label" value="${esc(n.label)}">`)}
    ${cat === 'Annotate' ? '' : field('Subtitle', `<input data-n="sub" value="${esc(n.sub || '')}" placeholder="e.g. Redis cluster, stateless">`)}
    ${field('Type', `<select data-n="type">${opts}</select>`)}
    ${n.type === 'class' ? field('Fields (one per line)', `<textarea data-n="fields" rows="4" placeholder="- id: int&#10;- spots: list[Spot]">${esc(n.fields || '')}</textarea>`) + field('Methods (one per line)', `<textarea data-n="methods" rows="4" placeholder="+ park(v): Ticket&#10;+ leave(t): Money">${esc(n.methods || '')}</textarea>`, 'Put «interface», «abstract» or «enum» in the subtitle for a stereotype.') : ''}
    ${beh === 'source' ? field('Traffic generated (requests/s, peak)', `<input type="number" min="0" data-p="qps" value="${n.props?.qps ?? 1000}">`, 'Used by Simulate traffic and the capacity checks.') : ''}
    ${cat !== 'Annotate' && cat !== 'Code' && beh !== 'source' && !['dns', 'monitor'].includes(n.type) ? `<div class="bd-row">${field('Replicas', `<input type="number" min="1" max="9999" data-p="replicas" value="${n.props?.replicas || 1}">`)}${t[4] ? field('Capacity / instance (req/s)', `<input type="number" min="1" data-p="cap" value="${n.props?.cap ?? ''}" placeholder="${t[4]}">`) : ''}</div>` : ''}
    ${beh === 'cache' ? field('Hit ratio (%)', `<input type="number" min="0" max="100" data-p="hit" value="${n.props?.hit ?? (n.type === 'cdn' ? 90 : 80)}">`, 'Only misses continue to the next component.') : ''}
    ${u !== null && u !== undefined ? `<div class="bd-util ${u > 1 ? 'bad' : u > .75 ? 'warn' : 'good'}"><b>${fmt(SIM.flow[n.id])}/s</b> of ${fmt(capOf(n))}/s capacity · ${Math.round(u * 100)}%<span class="bar"><i style="width:${Math.min(100, u * 100)}%"></i></span></div>` : ''}
    ${field('Colour', `<div class="bd-sw">${SWATCH.map(c => `<button data-color="${c}" style="background:${c || CATS[cat]}" class="${(n.color || '') === c ? 'on' : ''}" title="${c ? c : 'default'}"></button>`).join('')}</div>`)}
    ${cat === 'Annotate' ? '' : field('Notes', `<textarea data-n="notes" rows="3" placeholder="Why it is here, sizing, alternatives…">${esc(n.notes || '')}</textarea>`, 'Shown as a tooltip on the board.')}
    <div class="bd-btns"><button class="btn" data-a="dup">Duplicate</button><button class="btn" data-a="front">Bring to front</button><button class="btn" data-a="back">Send to back</button><button class="btn" data-a="del">Delete</button></div>`;
}
function sideEdge(e) {
  const A = node(e.from), Bn = node(e.to), q = SIM && simOn ? SIM.ef[e.id] : undefined;
  panel.innerHTML = `<h3>Connection</h3><p class="note">${esc(A?.label)} → ${esc(Bn?.label)}${q !== undefined ? ` · <b>${fmt(q)}/s</b>` : ''}</p>
    ${field('Label', `<input data-e="label" value="${esc(e.label)}" placeholder="HTTPS, reads, replication…">`)}
    ${field('Kind', `<div class="bd-seg">${[['sync', 'Request (sync)'], ['async', 'Message (async)'], ['data', 'Data / replication']].map(([k, l]) => `<button data-style="${k}" class="${(e.style || 'sync') === k ? 'on' : ''}">${l}</button>`).join('')}</div>`, 'Data / replication links carry no request traffic in the simulation.')}
    ${field('Arrow', `<div class="bd-seg">${[['', '→'], ['both', '↔'], ['none', '—']].map(([k, l]) => `<button data-dir="${k}" class="${(e.dir || '') === k ? 'on' : ''}">${l}</button>`).join('')}</div>`)}
    ${field('Share of the source’s traffic (%)', `<input type="number" min="0" max="100" data-e="share" value="${e.share ?? ''}" placeholder="auto">`, 'Auto: load balancers split evenly, caches pass only misses, everything else sends 100%. Set e.g. 10 for “10% of requests are writes”.')}
    <div class="bd-btns"><button class="btn" data-a="rev">⇄ Reverse</button><button class="btn" data-a="del">Delete</button></div>`;
}
function sideReview() {
  SIM = simulate();
  const { F, score } = review();
  const ico = { bad: '✕', warn: '!', tip: '✦', info: 'i' };
  panel.innerHTML = `<h3>Design review</h3>
    ${score !== null ? `<div class="bd-score"><b class="${score >= 85 ? 'good' : score >= 60 ? 'warn' : 'bad'}">${score}</b><small>/ 100<br>${F.filter(f => f.lvl === 'bad').length} problems · ${F.filter(f => f.lvl === 'warn').length} warnings · ${F.filter(f => f.lvl === 'tip').length} tips</small></div>` : ''}
    <p class="note">Checks run on every change: capacity at the traffic you set, single points of failure, risky links, consumers for queues, and missing building blocks. Hover a finding to highlight it.</p>
    <div class="bd-find">${F.map((f, i) => `<div class="bf ${f.lvl}" data-f="${i}"><i>${ico[f.lvl]}</i><span>${mdl(f.msg)}</span></div>`).join('') || '<p class="note">No findings. Nice design.</p>'}</div>`;
  panel.querySelectorAll('.bf').forEach(el => {
    const f = F[+el.dataset.f];
    el.onmouseenter = () => { hlIds = new Set(f.ids); draw(); };
    el.onmouseleave = () => { hlIds = new Set(); draw(); };
    el.onclick = () => { if (f.ids.length) { sel = new Set(f.ids); fit(B.nodes.filter(n => f.ids.includes(n.id))); tab = 'inspect'; draw(); side(); } };
  });
}
const mdl = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
function sideChallenge() {
  const ch = CHALLENGES.find(c => c.id === B.challenge);
  if (!ch && String(B.challenge).startsWith('proj:')) {   // a guided-project task opened after a reload: load its checks
    panel.innerHTML = '<p class="note">Loading the project task…</p>';
    const want = B.challenge;
    Promise.resolve().then(() => { if (B && B.challenge === want) side(); });
    return;
  }
  if (!ch) {
    panel.innerHTML = `<h3>Challenges</h3><p class="note">Design a system from a brief. Each challenge creates a fresh board with the traffic set; the requirements tick themselves as your design meets them. Compare with a reference design when you are done.</p>
      ${CHALLENGES.filter(c => !c.proj).map(c => `<div class="bd-ch"><b>${esc(c.title)}</b><p>${esc(c.brief)}</p><button class="btn primary" data-ch="${c.id}">Start</button> <a class="btn" href="https://pranav-sri-vasthav-tenali-gnana.github.io/learn-system-design/#/${c.lesson}/1" target="_blank" rel="noopener">Fanout lesson ↗</a></div>`).join('')}`;
    return;
  }
  SIM = simulate();
  const h = helpers(), res = ch.checks.map(([t, f]) => { let ok = false; try { ok = !!f(h); } catch { ok = false; } return [t, ok]; });
  const done = res.filter(r => r[1]).length;
  panel.innerHTML = `<h3>${esc(ch.title)}</h3><p class="note">${esc(ch.brief)}</p>
    <div class="bd-score"><b class="${done === res.length ? 'good' : 'warn'}">${done}/${res.length}</b><small>requirements met${done === res.length ? '<br>🎉 All met. Now run a Review and compare with the reference.' : ''}</small></div>
    <ul class="bd-checks">${res.map(([t, ok]) => `<li class="${ok ? 'ok' : ''}"><i>${ok ? '✓' : ''}</i>${esc(t)}</li>`).join('')}</ul>
    ${ch.proj && !ch.qps ? '' : `<p class="note">Traffic: set your client node to <b>${fmt(ch.qps)}/s</b> (already set if you started from the challenge). Capacity per instance uses the defaults in the inspector unless you change them.</p>`}
    ${ch.proj ? `<div class="bd-btns"><a class="btn primary" href="${ch.back}">← Back to the project</a>${ch.refTpl ? '<button class="btn" data-a="ref">Open reference design</button>' : ''}</div>`
    : `<div class="bd-btns"><button class="btn" data-a="ref">Open reference design</button><a class="btn" href="https://pranav-sri-vasthav-tenali-gnana.github.io/learn-system-design/#/${ch.lesson}/1" target="_blank" rel="noopener">Fanout lesson ↗</a><button class="btn" data-a="leave">Leave challenge</button></div>`}`;
  if (ch.proj) { const k = 'loop:projpass:' + ch.id.slice(5); if (done === res.length) localStorage.setItem(k, '1'); }
}

// Guided projects: register a task's live checks as a challenge and open a board for it.
// spec: { id: 'proj:<project>:<step>', title, brief, checks, qps, back, nodes?, edges?, refTpl? }
export function registerChallenge(spec) {
  const i = CHALLENGES.findIndex(c => c.id === spec.id), ch = { ...spec, proj: true };
  if (i >= 0) CHALLENGES[i] = ch; else CHALLENGES.push(ch);
}
export function startProjectTask(spec) {
  registerChallenge(spec);
  const b = makeBoard(spec.title, { nodes: spec.nodes || [], edges: spec.edges || [], notes: spec.brief });
  b.challenge = spec.id;
  store(b);
  localStorage.setItem('loop:boardtab', 'challenge');
}

/* ---------------- toolbar menus ---------------- */
function menu(btn, items) {
  root.querySelector('.bd-menu')?.remove();
  const m = document.createElement('div'); m.className = 'bd-menu';
  m.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : `<button data-i="${i}" ${it.dis ? 'disabled' : ''}>${it.html || esc(it.t)}${it.k ? `<kbd>${it.k}</kbd>` : ''}</button>`).join('');
  const r = btn.getBoundingClientRect(), rr = root.getBoundingClientRect();
  m.style.left = (r.left - rr.left) + 'px'; m.style.top = (r.bottom - rr.top + 4) + 'px';
  root.appendChild(m);
  m.onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; m.remove(); items[+b.dataset.i].f(); };
  setTimeout(() => document.addEventListener('pointerdown', function off(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('pointerdown', off); } }), 0);
}
function boardsMenu(btn) {
  const x = idx();
  const items = x.list.slice(0, 30).map(b => ({ html: `${b.id === B.id ? '● ' : ''}${esc(b.name)}<small>${new Date(b.updated).toLocaleString()}</small>`, f: () => open(b.id) }));
  items.push('-', { t: '＋ New blank board', f: () => newFrom(TEMPLATES[0]) }, { t: 'Duplicate this board', f: () => { const b = { ...JSON.parse(JSON.stringify(B)), id: uid('b'), name: B.name + ' (copy)' }; store(b); open(b.id); } },
    { t: 'Rename…', f: () => { const v = prompt('Board name', B.name); if (v && v.trim()) { B.name = v.trim().slice(0, 80); store(B); refreshTop(); side(); } } },
    { t: 'Delete this board…', f: () => { if (!confirm(`Delete “${B.name}”? This cannot be undone (export it first if you want a copy).`)) return; localStorage.removeItem('loop:board:' + B.id); const y = idx(); y.list = y.list.filter(b => b.id !== B.id); y.cur = y.list[0]?.id || null; saveIdx(y); B = null; mountBoard(); } });
  menu(btn, items);
}
function newFrom(tpl, opts = {}) {
  const b = makeBoard(opts.name || (tpl.id === 'blank' ? 'Untitled design' : tpl.name), tpl);
  if (opts.challenge) b.challenge = opts.challenge;
  store(b); open(b.id, true);
}
function open(id, fitIt = true) {
  const b = loadB(id); if (!b) return;
  B = b; sel = new Set(); undoS = []; redoS = []; hlIds = new Set();
  const x = idx(); x.cur = id; saveIdx(x);
  V = b.view && isFinite(b.view.z) ? { ...b.view } : { x: 0, y: 0, z: 1 };
  refreshTop(); SIM = simulate(); draw(); side();
  if (fitIt || !b.view) requestAnimationFrame(() => fit());
  else applyView();
}
function refreshTop() { const n = root.querySelector('#bname'); if (n) n.textContent = B.name; root.querySelector('#bsim')?.classList.toggle('on', simOn); root.querySelector('#bsnap')?.classList.toggle('on', snapOn); root.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === tool)); }

/* ---------------- mount ---------------- */
export function renderBoard(view) {
  window.__boardCleanup?.();
  view.innerHTML = `<div class="bd">
    <div class="bd-top">
      <button class="btn bd-boards" id="bboards" title="Your boards"><span id="bname"></span> ▾</button>
      <button class="btn" id="btpl">Templates ▾</button>
      <span class="bd-sep"></span>
      <button class="btn" data-tool="select" title="Select (V)">⌖</button><button class="btn" data-tool="hand" title="Pan (H)">✋</button>
      <button class="btn" id="bundo" title="Undo (Ctrl+Z)">↶</button><button class="btn" id="bredo" title="Redo (Ctrl+Y)">↷</button>
      <span class="bd-sep"></span>
      <button class="btn" id="bzout" title="Zoom out">−</button><button class="btn" id="bzoom" title="Reset to 100%">100%</button><button class="btn" id="bzin" title="Zoom in">+</button><button class="btn" id="bfit" title="Fit (F)">⤢ Fit</button>
      <button class="btn" id="bsnap" title="Snap to grid">⊞ Snap</button>
      <span class="bd-sep"></span>
      <button class="btn" id="bsim" title="Push requests/s from client nodes through the design">▶ Simulate traffic</button>
      <span style="flex:1"></span>
      <button class="btn" id="bimport" title="Import a board JSON">⇪ Import</button>
      <button class="btn primary" id="bexport">⇩ Export ▾</button>
      <input type="file" id="bfile" accept=".json,application/json" hidden>
    </div>
    <div class="bd-main">
      <aside class="bd-pal"><input class="bd-search" placeholder="Search components…"><div class="bd-items"></div></aside>
      <div class="bd-canvas">
        <svg id="bsvg"><defs><pattern id="bgrid" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1.1" class="bgdot"></circle></pattern></defs>
          <rect width="100%" height="100%" fill="url(#bgrid)"></rect><g id="bworld"><g id="bedges"></g><g id="bnodes"></g><g id="bover"></g></g></svg>
        <div class="bd-minimap" title="Click to move the view"><svg id="bmini" preserveAspectRatio="xMidYMid meet"></svg></div>
        <div class="bd-hint">Double-click to add · drag from a dot to connect · scroll to zoom · Space+drag to pan</div>
      </div>
      <aside class="bd-side"><div class="bd-tabs"><button data-tab="inspect">Inspect</button><button data-tab="review">Review</button><button data-tab="challenge">Challenges</button></div><div class="bd-panel" id="bpanel"></div></aside>
    </div></div>`;
  root = view.querySelector('.bd'); svg = root.querySelector('#bsvg'); world = root.querySelector('#bworld');
  gEdges = root.querySelector('#bedges'); gNodes = root.querySelector('#bnodes'); gOver = root.querySelector('#bover'); grid = root.querySelector('#bgrid'); mini = root.querySelector('#bmini'); panel = root.querySelector('#bpanel');
  readPal();
  // palette
  const items = root.querySelector('.bd-items'), search = root.querySelector('.bd-search');
  const pal = q => {
    q = (q || '').toLowerCase();
    items.innerHTML = Object.keys(CATS).map(cat => {
      const list = Object.entries(TYPES).filter(([id, t]) => t[1] === cat && (!q || (id + ' ' + t[0] + ' ' + t[6]).toLowerCase().includes(q)));
      return list.length ? `<div class="bd-cat">${cat}</div>` + list.map(([id, t]) => `<div class="bd-item" draggable="true" data-type="${id}" title="${esc(t[6])}"><svg viewBox="0 0 24 24"><path d="${ICONS[t[2]]}" stroke="${CATS[cat]}"></path></svg>${esc(t[0])}</div>`).join('') : '';
    }).join('');
  };
  pal(); search.oninput = () => pal(search.value);
  items.ondragstart = e => { const it = e.target.closest('[data-type]'); if (it) { e.dataTransfer.setData('text/loop', it.dataset.type); e.dataTransfer.effectAllowed = 'copy'; } };
  items.onclick = e => { const it = e.target.closest('[data-type]'); if (!it) return; const [x, y] = centerWorld(); mutate(() => { const n = addNode(it.dataset.type, x + (Math.random() - .5) * 60, y + (Math.random() - .5) * 60); sel = new Set([n.id]); }); };
  const canvas = root.querySelector('.bd-canvas');
  canvas.ondragover = e => { if (e.dataTransfer.types.includes('text/loop')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } };
  canvas.ondrop = e => { const t = e.dataTransfer.getData('text/loop'); if (!TYPES[t]) return; e.preventDefault(); const [x, y] = toWorld(e.clientX, e.clientY); mutate(() => { const n = addNode(t, x, y); sel = new Set([n.id]); }); };
  // minimap click
  root.querySelector('.bd-minimap').onpointerdown = e => {
    const r = mini.getBoundingClientRect(), vb = mini.viewBox.baseVal, s = Math.max(vb.width / r.width, vb.height / r.height);
    const ox = (r.width - vb.width / s) / 2, oy = (r.height - vb.height / s) / 2;
    const wx = vb.x + (e.clientX - r.left - ox) * s, wy = vb.y + (e.clientY - r.top - oy) * s, rr = svg.getBoundingClientRect();
    V.x = rr.width / 2 - wx * V.z; V.y = rr.height / 2 - wy * V.z; applyView(); store(B);
  };
  // toolbar
  root.querySelector('#bboards').onclick = e => boardsMenu(e.currentTarget);
  root.querySelector('#btpl').onclick = e => menu(e.currentTarget, TEMPLATES.map(t => ({ html: `${esc(t.name)}<small>${esc(t.desc)}</small>`, f: () => newFrom(t) })));
  root.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { tool = b.dataset.tool; refreshTop(); });
  root.querySelector('#bundo').onclick = undo; root.querySelector('#bredo').onclick = redo;
  root.querySelector('#bzin').onclick = () => zoomAt(1.2); root.querySelector('#bzout').onclick = () => zoomAt(1 / 1.2);
  root.querySelector('#bzoom').onclick = () => zoomAt(1 / V.z); root.querySelector('#bfit').onclick = () => fit();
  root.querySelector('#bsnap').onclick = () => { snapOn = !snapOn; refreshTop(); };
  root.querySelector('#bsim').onclick = () => { simOn = !simOn; SIM = simulate(); refreshTop(); draw(); side(); if (simOn && !B.nodes.some(n => T(n)[5] === 'source')) toast('Add a Users or client node: traffic starts there.'); };
  root.querySelector('#bimport').onclick = () => root.querySelector('#bfile').click();
  root.querySelector('#bfile').onchange = e => { const f = e.target.files[0]; if (f) importJSON(f); e.target.value = ''; };
  root.querySelector('#bexport').onclick = e => menu(e.currentTarget, [
    { html: 'PNG image<small>2× resolution, for docs and slides</small>', f: () => exportPNG(2).catch(() => toast('PNG export failed; try SVG.')) },
    { html: 'PNG image, 4×<small>for print or large screens</small>', f: () => exportPNG(4).catch(() => toast('PNG export failed; try SVG.')) },
    { html: 'SVG vector<small>scales to any size, editable in Figma / Inkscape</small>', f: () => download(new Blob([exportSVG().str], { type: 'image/svg+xml' }), slug() + '.svg') },
    { html: 'JSON (re-importable)<small>the full board, to back up or share</small>', f: () => download(new Blob([JSON.stringify({ app: 'loop-board', version: 1, name: B.name, notes: B.notes, nodes: B.nodes, edges: B.edges }, null, 2)], { type: 'application/json' }), slug() + '.json') },
    { html: 'Mermaid (copy to clipboard)<small>paste into GitHub, Notion or docs</small>', f: () => navigator.clipboard.writeText(mermaid()).then(() => toast('Mermaid diagram copied.'), () => download(new Blob([mermaid()], { type: 'text/plain' }), slug() + '.mmd')) },
    { html: 'Mermaid file (.mmd)', f: () => download(new Blob([mermaid()], { type: 'text/plain' }), slug() + '.mmd') },
  ]);
  root.querySelector('.bd-tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (!b) return; tab = b.dataset.tab; hlIds = new Set(); SIM = simulate(); draw(); side(); };
  // side panel events
  panel.oninput = e => {
    const t = e.target;
    if (t.dataset.b) { B[t.dataset.b] = t.value; if (t.dataset.b === 'name') refreshTop(); clearTimeout(saveT); saveT = setTimeout(() => store(B), 300); return; }
    const n = B.nodes.find(x => sel.has(x.id)), ed = B.edges.find(x => sel.has(x.id));
    if (t.dataset.all) { const v = Math.max(1, +t.value || 1); pushUndo(); B.nodes.filter(x => sel.has(x.id) && T(x)[1] !== 'Annotate').forEach(x => { x.props = { ...x.props, replicas: v }; }); changed(false); return; }
    if (n && t.dataset.n && t.dataset.n !== 'type') { if (!t._u) { pushUndo(); t._u = 1; } n[t.dataset.n] = t.value; changed(false); return; }
    if (n && t.dataset.p) { if (!t._u) { pushUndo(); t._u = 1; } n.props = { ...n.props }; if (t.value === '') delete n.props[t.dataset.p]; else n.props[t.dataset.p] = +t.value; changed(false); return; }
    if (ed && t.dataset.e) { if (!t._u) { pushUndo(); t._u = 1; } if (t.dataset.e === 'share') { if (t.value === '') delete ed.share; else ed.share = clamp(+t.value, 0, 100); } else ed[t.dataset.e] = t.value; changed(false); }
  };
  panel.onchange = e => {
    const t = e.target, n = B.nodes.find(x => sel.has(x.id));
    if (n && t.dataset.n === 'type') mutate(() => { const old = T(n)[0]; n.type = t.value; if (!n.label || n.label === old) n.label = TYPES[t.value][0]; if (TYPES[t.value][5] === 'source' && n.props.qps === undefined) n.props = { ...n.props, qps: 1000 }; });
    else if (t.dataset.n || t.dataset.p || t.dataset.e) side();
  };
  panel.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const n = B.nodes.find(x => sel.has(x.id)), ed = B.edges.find(x => sel.has(x.id)), ns = B.nodes.filter(x => sel.has(x.id));
    if (b.dataset.color !== undefined && n) return mutate(() => { ns.forEach(x => { if (b.dataset.color) x.color = b.dataset.color; else delete x.color; }); });
    if (b.dataset.style && ed) return mutate(() => { ed.style = b.dataset.style; });
    if (b.dataset.dir !== undefined && ed) return mutate(() => { if (b.dataset.dir) ed.dir = b.dataset.dir; else delete ed.dir; });
    if (b.dataset.ch) { const ch = CHALLENGES.find(c => c.id === b.dataset.ch); newFrom({ id: 'ch', nodes: [{ id: uid(), type: 'users', x: 0, y: 0, label: 'Users', sub: `peak ${fmt(ch.qps)} req/s`, props: { qps: ch.qps } }, { id: uid(), type: 'note', x: 0, y: -190, w: 320, h: 140, label: ch.brief, sub: '', props: {} }], edges: [], notes: ch.brief }, { name: 'Challenge: ' + ch.title, challenge: ch.id }); tab = 'challenge'; simOn = true; refreshTop(); side(); draw(); return; }
    const a = b.dataset.a; if (!a) return;
    if (a === 'del') return del();
    if (a === 'dup') { if (copySel()) paste(40, 40); return; }
    if (a === 'front' && n) return mutate(() => { B.nodes = B.nodes.filter(x => x !== n).concat(n); });
    if (a === 'back' && n) return mutate(() => { B.nodes = [n, ...B.nodes.filter(x => x !== n)]; });
    if (a === 'rev' && ed) return mutate(() => { [ed.from, ed.to] = [ed.to, ed.from]; });
    if (a === 'zone') return mutate(() => { const bb = bbox(ns); const z = { id: uid(), type: 'zone', x: bb.x + bb.w / 2, y: bb.y + bb.h / 2 - 10, w: bb.w + 60, h: bb.h + 70, label: 'Zone', sub: '', props: {} }; B.nodes.unshift(z); sel = new Set([z.id]); });
    if (a.startsWith('al-') || a.startsWith('di-')) return mutate(() => align(a, ns));
    if (a === 'ref') { const ch = CHALLENGES.find(c => c.id === B.challenge); const t = ch.refTpl || TEMPLATES.find(x => x.id === ch.template); if (t) newFrom(t, { name: 'Reference: ' + t.name }); tab = 'review'; side(); return; }
    if (a === 'leave') { B.challenge = null; store(B); side(); }
  };
  bindCanvas();
  // theme changes re-render with the new palette
  const mo = new MutationObserver(() => { readPal(); draw(); });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const ro = new ResizeObserver(() => drawMini()); ro.observe(svg);
  const keys = onKey.bind(null), keyUp = e => { if (e.code === 'Space') { spaceDown = false; svg.classList.remove('panning'); } };
  document.addEventListener('keydown', keys); document.addEventListener('keyup', keyUp);
  window.__boardCleanup = () => { document.removeEventListener('keydown', keys); document.removeEventListener('keyup', keyUp); mo.disconnect(); ro.disconnect(); if (B) store(B); window.__boardCleanup = null; root = null; panel = null; mini = null; };
  mountBoard();
}
function mountBoard() {
  const x = idx();
  let id = x.cur && loadB(x.cur) ? x.cur : x.list.find(b => loadB(b.id))?.id;
  if (!id) { const b = makeBoard('My first design', TEMPLATES.find(t => t.id === 'web-scale')); store(b); id = b.id; toast('Welcome! This starter design is yours to edit. Templates and Challenges are above and on the right.'); }
  if (localStorage.getItem('loop:boardtab') === 'challenge') { localStorage.removeItem('loop:boardtab'); tab = 'challenge'; simOn = true; }
  open(id, !loadB(id)?.view);
}
function align(a, ns) {
  if (ns.length < 2) return;
  const L = Math.min(...ns.map(n => n.x - dims(n)[0] / 2)), Tp = Math.min(...ns.map(n => n.y - dims(n)[1] / 2));
  const cx = ns.reduce((s, n) => s + n.x, 0) / ns.length, cy = ns.reduce((s, n) => s + n.y, 0) / ns.length;
  if (a === 'al-l') ns.forEach(n => { n.x = L + dims(n)[0] / 2; });
  if (a === 'al-c') ns.forEach(n => { n.x = cx; });
  if (a === 'al-t') ns.forEach(n => { n.y = Tp + dims(n)[1] / 2; });
  if (a === 'al-m') ns.forEach(n => { n.y = cy; });
  if (a === 'di-h' || a === 'di-v') {
    const k = a === 'di-h' ? 'x' : 'y', s = [...ns].sort((p, q) => p[k] - q[k]), lo = s[0][k], hi = s.at(-1)[k];
    s.forEach((n, i) => { n[k] = lo + (hi - lo) * i / (s.length - 1); });
  }
}

/* ---------------- pointer & keyboard ---------------- */
let drag = null;
function bindCanvas() {
  svg.addEventListener('wheel', e => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) >= 40 || e.deltaMode) zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? .05 : e.ctrlKey ? .01 : .0018)), e.clientX, e.clientY);
    else { V.x -= e.deltaX; V.y -= e.deltaY; applyView(); }
    clearTimeout(saveT); saveT = setTimeout(() => store(B), 400);
  }, { passive: false });
  svg.oncontextmenu = e => e.preventDefault();
  svg.onpointerdown = e => {
    root.querySelector('.bd-menu')?.remove();
    const t = e.target, [wx, wy] = toWorld(e.clientX, e.clientY);
    svg.setPointerCapture(e.pointerId);
    if (e.button === 1 || e.button === 2 || spaceDown || (tool === 'hand' && e.button === 0)) { drag = { mode: 'pan', sx: e.clientX, sy: e.clientY, ox: V.x, oy: V.y }; svg.classList.add('panning'); return; }
    const port = t.closest('[data-port]');
    if (port) { const [id] = port.dataset.port.split(':'); drag = { mode: 'connect', from: id }; return; }
    const rs = t.closest('[data-resize]');
    if (rs) { const n = node(rs.dataset.resize), [w, h] = dims(n); drag = { mode: 'resize', n, sx: wx, sy: wy, w0: w, h0: h, x0: n.x - w / 2, y0: n.y - h / 2, snap0: snapshot(), moved: false }; return; }
    const ng = t.closest('[data-id]');
    if (ng) {
      const id = ng.dataset.id;
      if (e.shiftKey || e.ctrlKey || e.metaKey) { sel.has(id) ? sel.delete(id) : sel.add(id); }
      else if (!sel.has(id)) sel = new Set([id]);
      const moving = new Set([...sel].filter(x => node(x)));
      for (const z of B.nodes.filter(n => moving.has(n.id) && n.type === 'zone')) for (const n of B.nodes) if (inside(z, n)) moving.add(n.id);
      drag = { mode: 'move', sx: wx, sy: wy, orig: new Map([...moving].map(i => { const n = node(i); return [i, [n.x, n.y]]; })), snap0: snapshot(), moved: false };
      draw(); side(); return;
    }
    const eg = t.closest('[data-eid]');
    if (eg) { const id = eg.dataset.eid; if (e.shiftKey) sel.add(id); else sel = new Set([id]); draw(); side(); return; }
    drag = { mode: 'marquee', sx: wx, sy: wy, add: e.shiftKey, base: new Set(sel), moved: false };
  };
  svg.onpointermove = e => {
    if (!drag) return;
    const [wx, wy] = toWorld(e.clientX, e.clientY);
    if (drag.mode === 'pan') { V.x = drag.ox + e.clientX - drag.sx; V.y = drag.oy + e.clientY - drag.sy; applyView(); return; }
    if (drag.mode === 'move') {
      const dx = wx - drag.sx, dy = wy - drag.sy;
      if (!drag.moved && Math.hypot(dx, dy) * V.z < 3) return;
      if (!drag.moved) { pushUndo(drag.snap0); drag.moved = true; }
      for (const [id, [ox, oy]] of drag.orig) { const n = node(id); if (n) { n.x = snap(ox + dx); n.y = snap(oy + dy); } }
      if (simOn) SIM = simulate();
      draw(); return;
    }
    if (drag.mode === 'resize') {
      if (!drag.moved) { pushUndo(drag.snap0); drag.moved = true; }
      const n = drag.n, w = Math.max(60, snap(drag.w0 + wx - drag.sx)), h = Math.max(30, snap(drag.h0 + wy - drag.sy));
      n.w = w; n.h = h; n.x = drag.x0 + w / 2; n.y = drag.y0 + h / 2; draw(); return;
    }
    if (drag.mode === 'connect') {
      const A = node(drag.from); if (!A) return;
      const [x1, y1] = clipPt(A, wx, wy);
      gOver.innerHTML = '';
      mk('path', { d: `M${x1},${y1} L${wx},${wy}`, stroke: P.acc, 'stroke-width': 2, 'stroke-dasharray': '6 4', fill: 'none' }, gOver);
      const tg = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-id]');
      root.querySelectorAll('.bn.target').forEach(x => x.classList.remove('target'));
      if (tg && tg.dataset.id !== drag.from) tg.classList.add('target');
      return;
    }
    if (drag.mode === 'marquee') {
      drag.moved = true;
      const x = Math.min(drag.sx, wx), y = Math.min(drag.sy, wy), w = Math.abs(wx - drag.sx), h = Math.abs(wy - drag.sy);
      gOver.innerHTML = ''; mk('rect', { x, y, width: w, height: h, fill: P.acc, 'fill-opacity': .08, stroke: P.acc, 'stroke-dasharray': '5 4', 'stroke-width': 1 / V.z }, gOver);
      sel = new Set(drag.add ? drag.base : []);
      for (const n of B.nodes) { const [nw, nh] = dims(n); const full = n.x - nw / 2 >= x && n.x + nw / 2 <= x + w && n.y - nh / 2 >= y && n.y + nh / 2 <= y + h; const hit = n.x + nw / 2 > x && n.x - nw / 2 < x + w && n.y + nh / 2 > y && n.y - nh / 2 < y + h; if (n.type === 'zone' ? full : hit) sel.add(n.id); }
      draw();
    }
  };
  svg.onpointerup = e => {
    if (!drag) return;
    const d = drag; drag = null; gOver.innerHTML = ''; svg.classList.remove('panning');
    if (d.mode === 'pan') { store(B); return; }
    if (d.mode === 'connect') {
      root.querySelectorAll('.bn.target').forEach(x => x.classList.remove('target'));
      const tg = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-id]');
      if (tg && tg.dataset.id !== d.from) { mutate(() => { const ed = addEdge(d.from, tg.dataset.id); if (ed) sel = new Set([ed.id]); }); }
      else if (!tg) quickAdd(e.clientX, e.clientY, d.from);
      return;
    }
    if (d.mode === 'move' || d.mode === 'resize') { if (d.moved) changed(); return; }
    if (d.mode === 'marquee') { if (!d.moved && !d.add) { sel = new Set(); draw(); } side(); }
  };
  svg.ondblclick = e => {
    const t = document.elementFromPoint(e.clientX, e.clientY) || e.target, ng = t.closest('[data-id]'), eg = t.closest('[data-eid]');
    if (ng) return editLabel(node(ng.dataset.id));
    if (eg) return editEdgeLabel(edge(eg.dataset.eid));
    quickAdd(e.clientX, e.clientY);
  };
}
function onKey(e) {
  if (!root) return;
  const tag = document.activeElement?.tagName;
  if (/INPUT|TEXTAREA|SELECT/.test(tag) || !document.getElementById('searchPop')?.hidden) return;
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  if (e.code === 'Space') { spaceDown = true; svg.classList.add('panning'); e.preventDefault(); return; }
  if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
  if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); return; }
  if (mod && k === 'c') { if (copySel()) { e.preventDefault(); toast('Copied.'); } return; }
  if (mod && k === 'v') { e.preventDefault(); paste(); return; }
  if (mod && k === 'd') { e.preventDefault(); if (copySel()) paste(40, 40); return; }
  if (mod && k === 'a') { e.preventDefault(); sel = new Set(B.nodes.map(n => n.id)); draw(); side(); return; }
  if (mod && k === 's') { e.preventDefault(); store(B); toast('Saved in this browser. Use Export to download.'); return; }
  if (mod) return;
  if (k === 'delete' || k === 'backspace') { e.preventDefault(); del(); return; }
  if (k === 'escape') { sel = new Set(); draw(); side(); return; }
  if (k === 'f') { fit(sel.size ? B.nodes.filter(n => sel.has(n.id)) : null); return; }
  if (k === 'v') { tool = 'select'; refreshTop(); return; }
  if (k === 'h') { tool = 'hand'; refreshTop(); return; }
  if (k === '=' || k === '+') { zoomAt(1.2); return; }
  if (k === '-') { zoomAt(1 / 1.2); return; }
  if (k === 'enter' && sel.size === 1) { const n = node([...sel][0]); if (n) { e.preventDefault(); editLabel(n); } return; }
  const arrows = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
  if (arrows[k] && sel.size) { e.preventDefault(); const st = e.shiftKey ? 50 : 10; mutate(() => { for (const n of B.nodes.filter(n => sel.has(n.id))) { n.x += arrows[k][0] * st; n.y += arrows[k][1] * st; } }); }
}
