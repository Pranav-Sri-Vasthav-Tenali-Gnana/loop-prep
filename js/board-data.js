// Design Board templates (reference architectures) and challenges.
// Node: [id, type, x, y, label, sub, props]   (x, y = centre in world units)
// Edge: [from, to, label, style ('sync' | 'async' | 'data'), share %]
// 'data' edges (replication, telemetry, sync) carry no request traffic in the simulation.
const T = (id, name, desc, nodes, edges, notes = '') => ({
  id, name, desc, notes,
  nodes: nodes.map(([nid, type, x, y, label, sub, props = {}]) => { const { w, h, ...rest } = props; return { id: nid, type, x, y, label, sub: sub || '', props: rest, ...(w ? { w } : {}), ...(h ? { h } : {}) }; }),
  edges: edges.map(([from, to, label, style, share], i) => ({ id: `e${i}_${from}_${to}`, from, to, label: label || '', style: style || 'sync', ...(share !== undefined ? { share } : {}) })),
});

export const TEMPLATES = [
  T('blank', 'Blank board', 'An empty infinite canvas.', [], []),

  T('web-scale', 'Web app at scale (millions of users)', 'The classic end state of scaling a web app: DNS, CDN, load balancer, stateless web tier, cache, primary + replicas, queue and workers, monitoring.', [
    ['users', 'users', 80, 300, 'Users', 'web + mobile', { qps: 6000 }],
    ['dns', 'dns', 80, 120, 'DNS', 'geo routing'],
    ['cdn', 'cdn', 330, 120, 'CDN', 'images, JS, CSS', { hit: 95 }],
    ['obj', 'obj', 600, 120, 'Object storage', 'static origin'],
    ['lb', 'lb', 330, 300, 'Load balancer', 'L7, health checks', { replicas: 2 }],
    ['web', 'service', 600, 300, 'Web servers', 'stateless', { replicas: 6 }],
    ['cache', 'cache', 870, 220, 'Cache', 'Redis cluster', { replicas: 3, hit: 85 }],
    ['db', 'sql', 1120, 300, 'Primary DB', 'writes', { replicas: 1 }],
    ['rep', 'sql', 1120, 440, 'Read replicas', 'async replication', { replicas: 2 }],
    ['q', 'queue', 600, 470, 'Message queue', 'async jobs', { replicas: 3 }],
    ['wk', 'worker', 870, 470, 'Workers', 'emails, thumbnails', { replicas: 3 }],
    ['mon', 'monitor', 1120, 120, 'Logs · metrics · traces', ''],
    ['zone', 'zone', 860, 378, 'Data centre (one region)', '', { w: 790, h: 400 }],
  ], [
    ['users', 'dns', 'resolve', 'sync', 0], ['users', 'cdn', 'static', 'sync', 60], ['users', 'lb', 'HTTPS', 'sync', 40],
    ['cdn', 'obj', 'origin fetch'], ['lb', 'web', ''], ['web', 'cache', 'reads', 'sync', 80], ['cache', 'rep', 'miss'],
    ['web', 'db', 'writes', 'sync', 15], ['db', 'rep', 'replication', 'data'], ['web', 'q', 'jobs', 'async', 5], ['q', 'wk', 'consume', 'async'],
    ['web', 'mon', 'telemetry', 'data'],
  ], 'Read-heavy (≈10:1). Reads served from cache, misses go to replicas, writes go to the primary. Static assets come from the CDN.'),

  T('url-shortener', 'URL shortener', '100M new URLs/day, 10:1 read/write. Base62 IDs from a counter-based generator, cache-heavy redirects, async click analytics.', [
    ['c', 'users', 80, 260, 'Clients', 'browsers, apps', { qps: 12000 }],
    ['lb', 'lb', 300, 260, 'Load balancer', '', { replicas: 2 }],
    ['api', 'service', 540, 260, 'Shortener API', 'POST /urls · GET /{code}', { replicas: 18 }],
    ['id', 'idgen', 540, 90, 'ID generator', 'range allocation → base62', { replicas: 2 }],
    ['cache', 'cache', 800, 200, 'Redirect cache', 'code → long URL', { replicas: 3, hit: 90 }],
    ['db', 'kv', 1050, 260, 'URL store', 'code → URL (sharded KV)', { replicas: 3 }],
    ['log', 'stream', 800, 420, 'Click events', 'Kafka topic', { replicas: 3 }],
    ['agg', 'worker', 1050, 420, 'Analytics consumers', 'batch 5k events/s each', { replicas: 4, cap: 5000 }],
    ['mon', 'monitor', 1050, 90, 'Monitoring', 'redirect p99, 5xx'],
    ['wh', 'warehouse', 1290, 420, 'Analytics warehouse', ''],
  ], [
    ['c', 'lb', 'HTTPS'], ['lb', 'api', ''], ['api', 'id', 'new id', 'sync', 9], ['api', 'cache', 'lookup', 'sync', 91], ['cache', 'db', 'miss'],
    ['api', 'db', 'insert', 'sync', 9], ['api', 'log', 'click', 'async', 91], ['log', 'agg', '', 'async'], ['agg', 'wh', 'batch load', 'data'], ['api', 'mon', 'metrics', 'data'],
  ], 'Writes ≈ 1.2k/s, reads ≈ 11.6k/s average, 5 years ≈ 182B URLs → 7 base62 chars. Redirect with 302 if you need analytics, 301 to let browsers cache.'),

  T('rate-limiter', 'Distributed rate limiter', 'A limiter in the gateway, counters in Redis, rules loaded from config, and 429 responses with headers.', [
    ['c', 'users', 80, 240, 'Clients', '', { qps: 8000 }],
    ['gw', 'gateway', 330, 240, 'API gateway + limiter', 'token bucket per key', { replicas: 3 }],
    ['redis', 'cache', 330, 430, 'Redis counters', 'INCR + EXPIRE / Lua', { replicas: 3, hit: 100 }],
    ['rules', 'cache', 600, 430, 'Rules cache', 'in-memory'],
    ['loader', 'worker', 860, 430, 'Rules loader', 'watches config'],
    ['cfg', 'obj', 1100, 430, 'Rules (YAML)', 'version-controlled'],
    ['api', 'service', 620, 240, 'API servers', '', { replicas: 10 }],
    ['mon', 'monitor', 860, 240, 'Monitoring', '429 rate, limiter latency'],
    ['n', 'note', 620, 80, 'Over the limit → 429 Too Many Requests with X-RateLimit-Remaining and Retry-After. Dropped or queued per rule.', ''],
  ], [
    ['c', 'gw', 'request'], ['gw', 'redis', 'check + incr', 'sync', 100], ['gw', 'api', 'allowed', 'sync', 85], ['loader', 'rules', 'refresh', 'data'], ['cfg', 'loader', 'pull', 'data'], ['rules', 'gw', 'rules', 'data'], ['gw', 'mon', 'metrics', 'data'],
  ]),

  T('news-feed', 'News feed', 'Publishing fans posts out to followers’ feed caches (hybrid push/pull for celebrities); reading assembles the feed from caches.', [
    ['c', 'users', 80, 280, 'Users', '', { qps: 20000 }],
    ['lb', 'lb', 290, 280, 'Load balancer', '', { replicas: 2 }],
    ['post', 'service', 520, 150, 'Post service', 'publish', { replicas: 4 }],
    ['feed', 'service', 520, 400, 'Feed service', 'read feed', { replicas: 30 }],
    ['pdb', 'sql', 780, 60, 'Post DB', '', { replicas: 2 }],
    ['pcache', 'cache', 1030, 230, 'Post cache', 'post objects', { replicas: 3, hit: 95 }],
    ['fq', 'queue', 780, 180, 'Fan-out queue', '', { replicas: 3 }],
    ['mon', 'monitor', 290, 120, 'Monitoring', 'feed p99, fan-out lag'],
    ['fw', 'worker', 1030, 110, 'Fan-out workers', 'push to followers', { replicas: 6 }],
    ['graph', 'nosql', 1270, 110, 'Social graph', 'follower lists', { replicas: 3 }],
    ['fcache', 'cache', 780, 400, 'News feed cache', 'user → [post ids]', { replicas: 6, hit: 97 }],
    ['ucache', 'cache', 780, 520, 'User cache', 'names, avatars', { replicas: 3, hit: 98 }],
  ], [
    ['c', 'lb', ''], ['lb', 'post', 'POST /feed', 'sync', 3], ['lb', 'feed', 'GET /feed', 'sync', 97],
    ['post', 'pdb', 'store', 'sync'], ['post', 'pcache', 'cache', 'sync'], ['post', 'fq', 'fan-out job', 'async'], ['fq', 'fw', '', 'async'], ['fw', 'graph', 'followers', 'sync'], ['fw', 'fcache', 'append id', 'async'],
    ['feed', 'fcache', 'post ids'], ['feed', 'pcache', 'hydrate posts'], ['feed', 'ucache', 'hydrate users'], ['lb', 'mon', 'metrics', 'data'],
  ], 'Fan-out on write for normal users, fan-out on read for celebrities (millions of followers). Feed cache keeps only recent post IDs.'),

  T('chat', 'Chat system', 'Stateless API servers for login and profiles; stateful WebSocket servers for messages; presence; KV message store; push notifications for offline users.', [
    ['c', 'users', 80, 280, 'Users', 'mobile + web', { qps: 15000 }],
    ['lb', 'lb', 300, 160, 'Load balancer', 'HTTP', { replicas: 2 }],
    ['api', 'service', 540, 160, 'API servers', 'login, profile, groups', { replicas: 4 }],
    ['disc', 'coord', 540, 40, 'Service discovery', 'pick a chat server', { replicas: 3 }],
    ['ws', 'ws', 300, 400, 'Chat servers', 'WebSocket, stateful', { replicas: 10 }],
    ['pres', 'service', 560, 520, 'Presence servers', 'heartbeats', { replicas: 5 }],
    ['id', 'idgen', 560, 290, 'Message ID gen', 'per-channel sequence', { replicas: 2 }],
    ['kv', 'kv', 820, 400, 'Message store', 'KV, partitioned by channel', { replicas: 3 }],
    ['q', 'queue', 820, 560, 'Message sync queue', 'per recipient', { replicas: 3 }],
    ['push', 'notify', 1070, 560, 'Push notifications', 'APNs / FCM', { replicas: 2 }],
    ['mon', 'monitor', 1070, 400, 'Monitoring', 'delivery latency, connections'],
    ['pkv', 'kv', 820, 660, 'Presence store', 'user → last seen', { replicas: 3 }],
  ], [
    ['c', 'lb', 'HTTPS', 'sync', 5], ['lb', 'api', ''], ['api', 'disc', 'assign server', 'sync', 20], ['c', 'ws', 'WebSocket', 'sync', 95],
    ['ws', 'id', 'next id', 'sync', 100], ['ws', 'kv', 'persist', 'sync', 100], ['ws', 'q', 'deliver', 'async', 100], ['q', 'push', 'offline users', 'async', 30], ['ws', 'pres', 'heartbeat', 'async', 20], ['pres', 'pkv', 'status'], ['ws', 'mon', 'metrics', 'data'],
  ]),

  T('notifications', 'Notification system', 'Internal services call a notification service that validates, rate-limits, looks up devices and settings, and enqueues per channel; workers talk to third-party providers with retries.', [
    ['svc', 'service', 80, 280, 'Services 1…N', 'billing, shipping, cron', { replicas: 3 }],
    ['cron', 'cron', 80, 120, 'Scheduler', 'marketing campaigns', { qps: 200 }],
    ['src', 'users', 80, 440, 'Event sources', '', { qps: 3000 }],
    ['ilb', 'lb', 210, 280, 'Internal LB', '', { replicas: 2 }],
    ['ns', 'service', 380, 280, 'Notification service', 'validate, rate-limit, template', { replicas: 6 }],
    ['cache', 'cache', 380, 470, 'User & device cache', 'settings, tokens', { replicas: 2, hit: 95 }],
    ['db', 'sql', 380, 620, 'User / device DB', '', { replicas: 2 }],
    ['qi', 'queue', 640, 100, 'iOS push queue', '', { replicas: 3 }], ['qa', 'queue', 640, 220, 'Android push queue', '', { replicas: 3 }], ['qs', 'queue', 640, 340, 'SMS queue', '', { replicas: 3 }], ['qe', 'queue', 640, 460, 'Email queue', '', { replicas: 3 }],
    ['w', 'worker', 880, 280, 'Channel workers', 'retry with backoff', { replicas: 10 }],
    ['mon', 'monitor', 880, 640, 'Monitoring', 'delivery rate, provider errors'],
    ['apns', 'extapi', 1130, 100, 'APNs', ''], ['fcm', 'extapi', 1130, 220, 'FCM', ''], ['sms', 'extapi', 1130, 340, 'SMS provider', ''], ['mail', 'extapi', 1130, 460, 'Email provider', ''],
    ['log', 'sql', 880, 520, 'Notification log', 'dedup + tracking', { replicas: 2 }],
  ], [
    ['svc', 'ilb', 'send()'], ['cron', 'ilb', ''], ['src', 'ilb', ''], ['ilb', 'ns', ''], ['w', 'mon', 'metrics', 'data'], ['ns', 'cache', 'settings', 'sync', 100], ['cache', 'db', 'miss'],
    ['ns', 'qi', '', 'async', 30], ['ns', 'qa', '', 'async', 40], ['ns', 'qs', '', 'async', 10], ['ns', 'qe', '', 'async', 20],
    ['qi', 'w', '', 'async'], ['qa', 'w', '', 'async'], ['qs', 'w', '', 'async'], ['qe', 'w', '', 'async'],
    ['w', 'apns', '', 'sync', 30], ['w', 'fcm', '', 'sync', 40], ['w', 'sms', '', 'sync', 10], ['w', 'mail', '', 'sync', 20], ['w', 'log', 'status', 'async', 100],
  ]),

  T('web-crawler', 'Web crawler', 'Frontier with politeness queues, DNS cache, downloaders, parsers, content and URL dedup, and storage.', [
    ['seed', 'note', 80, 80, 'Seed URLs: popular domains per country and topic', ''],
    ['cron', 'cron', 80, 280, 'Crawl scheduler', '', { qps: 2000 }],
    ['fr', 'queue', 320, 280, 'URL frontier', 'priority + politeness queues'],
    ['dl', 'worker', 570, 280, 'HTML downloaders', '', { replicas: 20 }],
    ['dns', 'cache', 570, 120, 'DNS cache', '', { hit: 98 }],
    ['parse', 'worker', 820, 280, 'Content parser', '', { replicas: 6 }],
    ['seen', 'kv', 820, 450, 'Content seen?', 'page fingerprints', { replicas: 3 }],
    ['store', 'obj', 1070, 280, 'Content storage', 'compressed pages'],
    ['ext', 'worker', 1070, 450, 'Link extractor + URL filter', '', { replicas: 4 }],
    ['useen', 'kv', 1070, 600, 'URL seen?', 'Bloom filter + store', { replicas: 3 }],
  ], [
    ['cron', 'fr', 'seed', 'async'], ['fr', 'dl', 'next URL', 'async'], ['dl', 'dns', 'resolve'], ['dl', 'parse', 'HTML', 'async'], ['parse', 'seen', 'dedup'],
    ['parse', 'store', 'new content', 'sync', 70], ['parse', 'ext', 'links', 'async', 70], ['ext', 'useen', 'filter'], ['ext', 'fr', 'new URLs', 'async', 30],
  ]),

  T('video', 'Video platform', 'Upload to object storage with presigned URLs, a transcoding DAG on workers, adaptive bitrate streaming through a CDN.', [
    ['c', 'users', 80, 280, 'Viewers & creators', '', { qps: 50000 }],
    ['cdn', 'cdn', 330, 120, 'CDN', 'video segments', { hit: 98 }],
    ['lb', 'lb', 330, 360, 'Load balancer', '', { replicas: 2 }],
    ['api', 'service', 580, 360, 'API servers', 'metadata, upload URLs', { replicas: 8 }],
    ['meta', 'sql', 840, 450, 'Metadata DB', '', { replicas: 3 }],
    ['mcache', 'cache', 840, 330, 'Metadata cache', '', { replicas: 3, hit: 95 }],
    ['raw', 'obj', 580, 560, 'Original storage', 'presigned upload'],
    ['tq', 'queue', 840, 600, 'Transcode jobs', ''],
    ['tw', 'worker', 1090, 600, 'Transcoding DAG', 'split · encode · merge', { replicas: 40 }],
    ['out', 'obj', 1090, 120, 'Transcoded storage', 'HLS / DASH renditions'],
  ], [
    ['c', 'cdn', 'stream', 'sync', 97], ['c', 'lb', 'API', 'sync', 3], ['cdn', 'out', 'origin'], ['lb', 'api', ''], ['api', 'mcache', 'metadata', 'sync', 98], ['mcache', 'meta', 'miss'], ['api', 'meta', 'writes', 'sync', 2],
    ['api', 'raw', 'upload URL', 'sync', 1], ['raw', 'tq', 'upload complete', 'async'], ['tq', 'tw', '', 'async'], ['tw', 'out', 'renditions', 'async'],
  ]),

  T('rag', 'RAG / LLM application', 'A gateway with semantic cache in front of an orchestrator that embeds the query, runs hybrid retrieval, reranks and calls GPU-served LLMs; an offline ingestion pipeline keeps the index fresh.', [
    ['u', 'users', 80, 260, 'Users', 'chat UI', { qps: 300 }],
    ['gw', 'gateway', 300, 260, 'LLM gateway', 'auth, rate limits, routing', { replicas: 2 }],
    ['sc', 'cache', 300, 420, 'Semantic cache', 'similar question → answer', { hit: 25, replicas: 2 }],
    ['orc', 'service', 540, 260, 'RAG orchestrator', '', { replicas: 4 }],
    ['emb', 'embed', 540, 100, 'Query embedding', '', { replicas: 2 }],
    ['vec', 'vector', 800, 120, 'Vector DB', 'HNSW, sharded', { replicas: 3 }],
    ['bm', 'search', 800, 260, 'Keyword index', 'BM25', { replicas: 2 }],
    ['rr', 'service', 800, 400, 'Reranker', 'cross-encoder', { replicas: 2 }],
    ['llm', 'llm', 1060, 260, 'LLM serving', 'vLLM, continuous batching', { replicas: 16 }],
    ['docs', 'obj', 540, 560, 'Source documents', ''],
    ['iq', 'queue', 800, 560, 'Ingestion queue', '', { replicas: 3 }],
    ['iw', 'worker', 1060, 560, 'Chunk + embed workers', '', { replicas: 4 }],
    ['ev', 'monitor', 1060, 420, 'Tracing & evals', 'quality, cost, latency'],
  ], [
    ['u', 'gw', 'question'], ['gw', 'sc', 'lookup', 'sync', 100], ['sc', 'orc', 'miss'], ['orc', 'emb', 'embed'], ['orc', 'vec', 'top-k'], ['orc', 'bm', 'keywords'], ['orc', 'rr', 'rerank'], ['orc', 'llm', 'prompt + context'],
    ['docs', 'iq', 'changed docs', 'async'], ['iq', 'iw', '', 'async'], ['iw', 'vec', 'upsert vectors', 'data'], ['orc', 'ev', 'traces', 'data'],
  ], '300 req/s peak, 25% semantic-cache hit rate; each LLM replica sustains ~20 req/s with continuous batching.'),

  T('kv-store', 'Distributed key-value store', 'Consistent hashing ring with replication factor 3, tunable quorums, gossip membership, hinted handoff and anti-entropy.', [
    ['c', 'users', 80, 260, 'Clients', '', { qps: 40000 }],
    ['co', 'service', 340, 260, 'Coordinator nodes', 'any node can coordinate', { replicas: 6 }],
    ['n1', 'kv', 640, 120, 'Node A', 'vnodes on the ring', { replicas: 1 }], ['n2', 'kv', 640, 260, 'Node B', '', { replicas: 1 }], ['n3', 'kv', 640, 400, 'Node C', '', { replicas: 1 }],
    ['g', 'coord', 900, 260, 'Gossip membership', 'failure detection'],
    ['n', 'note', 360, 470, 'N = 3, W = 2, R = 2 → R + W > N gives read-your-writes at quorum. Merkle trees repair divergent replicas.', ''],
  ], [
    ['c', 'co', 'get/put'], ['co', 'n1', 'replica 1', 'sync', 67], ['co', 'n2', 'replica 2', 'sync', 67], ['co', 'n3', 'replica 3', 'sync', 67],
    ['n1', 'g', '', 'data'], ['n2', 'g', '', 'data'], ['n3', 'g', '', 'data'],
  ]),
];

// Challenges: build it yourself, the board checks the requirements live.
// Each check: [description, h => boolean]. Helpers on h: has(types, n) · link(a, b) · reach(a, b) · rep(types, n) · noOverload() · count(types)
const CLIENT = ['users', 'client', 'mobile', 'iot'];
const DB = ['sql', 'nosql', 'kv'];
export const CHALLENGES = [
  { id: 'scale-1m', title: 'Scale a web app to 1M users', lesson: 'single-server', template: 'web-scale', qps: 6000,
    brief: 'A photo-sharing site has outgrown one server. Peak traffic: 6,000 requests/s, read-heavy (10:1). Static images should not hit your servers.',
    checks: [
      ['Users enter through a load balancer', h => h.link(CLIENT, ['lb', 'gateway'])],
      ['The web tier has at least 2 instances', h => h.rep('service', 2)],
      ['The load balancer itself is redundant (replicas ≥ 2)', h => h.rep(['lb', 'gateway'], 2)],
      ['A cache sits in front of the database', h => h.reach('cache', DB)],
      ['Static content is served by a CDN', h => h.link(CLIENT, 'cdn')],
      ['The database has a replica (replicas ≥ 2 or a second DB node)', h => h.rep(DB, 2) || h.count(DB) >= 2],
      ['No component is over capacity at 6k req/s', h => h.noOverload()],
    ] },
  { id: 'url', title: 'Design a URL shortener', lesson: 'design-url-shortener', template: 'url-shortener', qps: 12000,
    brief: '100M new links per day, 10 reads per write (~12k req/s at peak). Short codes must be unique. Redirects must be fast; clicks are counted for analytics.',
    checks: [
      ['Traffic is load-balanced across several API servers', h => h.link(CLIENT, ['lb', 'gateway']) && h.rep('service', 2)],
      ['Unique IDs come from an ID generator (or counter)', h => h.has('idgen')],
      ['Redirect lookups go through a cache', h => h.has('cache') && h.reach('service', 'cache')],
      ['Mappings live in a horizontally scalable store (KV / NoSQL)', h => h.has(['kv', 'nosql'])],
      ['Click analytics are asynchronous (queue or log)', h => h.reach('service', ['queue', 'stream', 'topic'])],
      ['Nothing is overloaded at 12k req/s', h => h.noOverload()],
    ] },
  { id: 'limiter', title: 'Design a rate limiter', lesson: 'design-rate-limiter', template: 'rate-limiter', qps: 8000,
    brief: 'Limit each API key to 100 requests per minute across a fleet of gateways. Rejected requests get HTTP 429.',
    checks: [
      ['Requests pass a limiter (gateway) before reaching the API', h => h.link(CLIENT, 'gateway') && h.link('gateway', 'service')],
      ['Counters are shared in a fast store (cache / KV)', h => h.link('gateway', ['cache', 'kv'])],
      ['The limiter tier is redundant', h => h.rep('gateway', 2)],
      ['Nothing is overloaded at 8k req/s', h => h.noOverload()],
    ] },
  { id: 'feed', title: 'Design a news feed', lesson: 'design-news-feed', template: 'news-feed', qps: 20000,
    brief: '10M daily users, feeds read far more than posts are written. Publishing should be fast even for users with many followers.',
    checks: [
      ['Publishing and reading are separate services', h => h.count('service') >= 2],
      ['Fan-out happens asynchronously (queue + workers)', h => h.has(['queue', 'stream']) && h.has('worker')],
      ['Feeds are read from a cache', h => h.reach('service', 'cache')],
      ['A store for the social graph or followers exists', h => h.count(['nosql', 'sql', 'kv']) >= 2],
      ['Nothing is overloaded at 20k req/s', h => h.noOverload()],
    ] },
  { id: 'chat', title: 'Design a chat system', lesson: 'design-chat', template: 'chat', qps: 15000,
    brief: '1:1 and small-group chat for 50M daily users, online presence, message history, push for offline users.',
    checks: [
      ['Clients keep persistent connections to WebSocket servers', h => h.link(CLIENT, 'ws')],
      ['Chat servers are horizontally scaled', h => h.rep('ws', 2)],
      ['Messages are persisted in a KV / wide-column store', h => h.reach('ws', ['kv', 'nosql'])],
      ['Offline users get push notifications', h => h.reach('ws', ['notify', 'extapi'])],
      ['Something tracks presence', h => h.reach('ws', ['service', 'cache', 'kv'])],
      ['Nothing is overloaded at 15k msg/s', h => h.noOverload()],
    ] },
  { id: 'notif', title: 'Design a notification system', lesson: 'design-notifications', template: 'notifications', qps: 3000,
    brief: 'Send push, SMS and email notifications for many internal services: 10M push, 1M SMS, 5M email per day. Never lose a notification; retry on provider failure.',
    checks: [
      ['Producers call one notification service', h => h.has('service', 2) || h.rep('service', 2)],
      ['Work is buffered in queues', h => h.count(['queue', 'stream']) >= 1],
      ['Workers deliver to third-party providers', h => h.link('worker', ['extapi', 'notify'])],
      ['Device tokens and settings are cached', h => h.has('cache')],
      ['Nothing is overloaded', h => h.noOverload()],
    ] },
  { id: 'rag', title: 'Design a RAG assistant', lesson: 'design-rag', template: 'rag', qps: 300,
    brief: 'An internal assistant answers questions from 2M documents. Peak 300 questions/s. Answers must cite fresh documents within an hour of a change.',
    checks: [
      ['Retrieval uses a vector index', h => h.has('vector')],
      ['Queries are embedded before retrieval', h => h.has('embed')],
      ['Answers come from LLM servers with enough capacity', h => h.has('llm') && h.noOverload()],
      ['An ingestion pipeline keeps the index fresh (queue + workers)', h => h.has(['queue', 'stream']) && h.has('worker')],
      ['There is a cache or gateway in front of the LLM path', h => h.has(['gateway', 'cache'])],
    ] },
];

// Which lesson explains each component (used for "Learn more" in the inspector).
export const LEARN = {
  users: 'napkin-math', client: 'request-journey', mobile: 'request-journey', dns: 'request-journey', cdn: 'cdn', lb: 'load-balancing', gateway: 'api-styles', waf: 'security-at-scale',
  service: 'stateless-tier', ws: 'realtime-push', worker: 'message-queues', fn: 'autoscaling-multi-dc', cron: 'batch-mapreduce', sql: 'data-models', nosql: 'data-models', kv: 'design-kv-store',
  cache: 'caching-basics', obj: 'design-object-storage', search: 'inverted-index', warehouse: 'oltp-olap', vector: 'design-vector-search', tsdb: 'design-metrics', queue: 'message-queues',
  topic: 'log-based-brokers', stream: 'log-based-brokers', auth: 'security-at-scale', idgen: 'unique-ids', coord: 'consensus-raft', monitor: 'observability', notify: 'design-notifications',
  llm: 'design-llm-serving', embed: 'design-rag', extapi: 'timeouts-retries', iot: 'napkin-math',
};
