/* Local-only preview. Uses the production API handlers with an isolated SQLite
 * database and an in-memory R2 bucket; it never writes to the live shop. */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const database = require('../.test-db.cjs');
const { handleRequest: staticRequest } = require('../serve.js');

const root = path.resolve(__dirname, '..');
const load = (file) => import(pathToFileURL(path.join(root, 'functions', file)).href);
function publicMedia(value) {
  if (typeof value === 'string')
    return value.startsWith('/api/images/') ? 'https://nudema-mongolia.com' + value : value;
  if (Array.isArray(value)) return value.map(publicMedia);
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, publicMedia(item)]));
  return value;
}
async function createPreviewServer(seed) {
  const db = database();
  const { ensureSchema, writeState } = await load('_lib.js');
  await ensureSchema(db);
  const data = publicMedia(seed.data || seed);
  for (const name of ['products', 'taxonomy', 'settings', 'content', 'reviews']) {
    if (data[name] !== undefined) await writeState(db, name, data[name]);
  }
  const objects = new Map();
  const images = {
    async put(key, bytes, metadata) {
      objects.set(key, { bytes: new Uint8Array(bytes), ...metadata });
    },
    async get(key) {
      const object = objects.get(key);
      return object
        ? {
            body: object.bytes,
            size: object.bytes.length,
            httpEtag: '"' + key + '"',
            writeHttpMetadata(headers) {
              headers.set('Content-Type', object.httpMetadata.contentType);
            },
          }
        : null;
    },
  };
  const handlers = new Map([
    ['GET /api/storefront', (await load('api/storefront.js')).onRequestGet],
    ['GET /api/admin/state', (await load('api/admin/state.js')).onRequestGet],
    ['PUT /api/admin/catalog', (await load('api/admin/catalog.js')).onRequestPut],
    ['PUT /api/admin/store/products', (await load('api/admin/store/[name].js')).onRequestPut],
    ['POST /api/admin/images', (await load('api/admin/images.js')).onRequestPost],
    ['POST /api/orders', (await load('api/orders.js')).onRequestPost],
    ['GET /api/auth/account', (await load('api/auth/account.js')).onRequestGet],
  ]);
  const middleware = (await load('api/admin/_middleware.js')).onRequest;
  const imageHandler = (await load('api/images/[key].js')).onRequestGet;
  const server = http.createServer(async (req, res) => {
    try {
      const origin = 'http://127.0.0.1:' + server.address().port;
      const url = new URL(req.url, origin),
        method = req.method === 'HEAD' ? 'GET' : req.method;
      let handler = handlers.get(method + ' ' + url.pathname);
      const key = url.pathname.startsWith('/api/images/')
        ? decodeURIComponent(url.pathname.slice(12))
        : '';
      if (key && method === 'GET') handler = imageHandler;
      if (!handler) {
        if (url.pathname.startsWith('/api/')) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              ok: false,
              error: 'This API is not part of the local preview.',
            }),
          );
          return;
        }
        return staticRequest(req, res);
      }
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      const context = {
        request: new Request(url, {
          method,
          headers: req.headers,
          body: method === 'GET' ? undefined : body,
        }),
        env: { DB: db, IMAGES: images },
        data: {},
        params: { key, name: url.pathname.split('/').at(-1) },
      };
      context.next = () => handler(context);
      const response = url.pathname.startsWith('/api/admin/')
        ? await middleware(context)
        : await handler(context);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(req.method === 'HEAD' ? undefined : Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: error.message }));
    }
  });
  server.on('close', () => db.sqlite.close());
  return { server, db, objects, env: { DB: db, IMAGES: images }, data };
}
if (require.main === module)
  (async () => {
    const seed = process.argv[2]
      ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''))
      : await fetch('https://nudema-mongolia.com/api/storefront').then((r) => {
          if (!r.ok) throw new Error('Could not read public catalog.');
          return r.json();
        });
    const { server, data } = await createPreviewServer(seed);
    server.listen(4323, '127.0.0.1', () =>
      console.log(
        'Nudema React preview: http://127.0.0.1:4323/?ui=react · ' +
          data.products.length +
          ' public products · isolated local database',
      ),
    );
  })().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
module.exports = { createPreviewServer };
