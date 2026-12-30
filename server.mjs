// Lokaal dashboard voor ODC-verbruik per asset. Geen externe pakketten nodig (Node 18+).
//   node server.mjs          live data; vraagt domein, client ID en client secret
//   node server.mjs --demo   toont de eerder opgehaalde JSON-bestanden
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import readline from 'node:readline';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DEMO = process.argv.includes('--demo');
const PORT = Number(process.env.PORT) || 4318;
const CACHE_MS = 5 * 60 * 1000;

function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer.trim());
    });
    if (hidden) rl._writeToOutput = () => {};
  });
}

let config;
let token; // { value, expires }
const cache = new Map();

async function getToken() {
  if (token && Date.now() < token.expires) return token.value;
  const discovery = await getJson(`https://${config.domain}/identity/.well-known/openid-configuration`);
  const res = await fetch(discovery.token_endpoint, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: config.id, client_secret: config.secret }),
  });
  if (!res.ok) throw new HttpError(res.status, 'Token ophalen mislukt. Controleer client ID en secret.');
  const body = await res.json();
  token = { value: body.access_token, expires: Date.now() + (body.expires_in - 60) * 1000 };
  return token.value;
}

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function getJson(url, headers) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new HttpError(res.status, `ODC gaf status ${res.status} op ${new URL(url).pathname}`);
  return res.json();
}

const api = async (pathname) =>
  getJson(`https://${config.domain}${pathname}`, { Authorization: `Bearer ${await getToken()}` });

async function cached(key, fresh, load) {
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit;
  const entry = { at: Date.now(), data: await load() };
  cache.set(key, entry);
  return entry;
}

const readSaved = async (name) =>
  JSON.parse((await readFile(path.join(ROOT, name), 'utf8')).replace(/^\uFEFF/, ''));

async function loadEnvironments() {
  if (DEMO) return (await readSaved('environments.json')).results;
  try {
    return (await api('/api/portfolios/v2/environments')).results;
  } catch (err) {
    if (err.status !== 404) throw err;
    return (await api('/api/portfolios/v1/environments')).results;
  }
}

// Voegt vervolgpagina's samen per metriek en asset.
async function loadUsage(envKey) {
  if (DEMO) return (await readSaved('usage-by-asset.json')).results;
  const base = `/api/subscription/v1/environments/${encodeURIComponent(envKey)}/entitlements/usage/by-asset`;
  const metrics = new Map();
  let offset = 0;
  for (let i = 0; i < 50; i++) {
    const body = await api(offset ? `${base}?limit=100&offset=${offset}` : base);
    for (const metric of body.results) {
      const seen = metrics.get(metric.id);
      if (!seen) metrics.set(metric.id, { ...metric, assets: [...(metric.assets ?? [])] });
      else {
        const keys = new Set(seen.assets.map((a) => a.assetKey));
        seen.assets.push(...(metric.assets ?? []).filter((a) => !keys.has(a.assetKey)));
      }
    }
    const page = body.page;
    if (!page || page.nextPageOffset >= page.totalResults || page.nextPageOffset <= offset) break;
    offset = page.nextPageOffset;
  }
  return [...metrics.values()];
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2' };
const FILES = ['index.html', 'aspect-white.png', 'NewBlackTypeface-Medium.woff2'];

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}

async function handle(req, res) {
  // Alleen aanvragen voor localhost, zodat een andere website de data niet kan uitlezen.
  if (![`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host)) return send(res, 403, '{}');
  const url = new URL(req.url, `http://${req.headers.host}`);
  const fresh = url.searchParams.has('fresh');

  if (url.pathname === '/api/environments') {
    const { data } = await cached('environments', fresh, loadEnvironments);
    return send(res, 200, JSON.stringify({ demo: DEMO, environments: data }));
  }
  if (url.pathname === '/api/usage') {
    const { data: environments } = await cached('environments', false, loadEnvironments);
    const env = environments.find((e) => e.key === url.searchParams.get('env'));
    if (!env) return send(res, 400, JSON.stringify({ error: 'Onbekende omgeving.' }));
    // In demomodus is alleen van Production een respons bewaard.
    if (DEMO && env.purpose !== 'Production') return send(res, 200, JSON.stringify({ at: Date.now(), metrics: [] }));
    const { at, data } = await cached(`usage:${env.key}`, fresh, () => loadUsage(env.key));
    return send(res, 200, JSON.stringify({ at, metrics: data }));
  }

  const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  if (!FILES.includes(name)) return send(res, 404, '{}');
  // Een ontbrekend bestand (zoals het merkfont) mag de pagina niet laten falen.
  const file = await readFile(path.join(ROOT, 'public', name)).catch(() => null);
  if (!file) return send(res, 404, '{}');
  return send(res, 200, file, TYPES[path.extname(name)]);
}

if (!DEMO) {
  const domain = process.env.ODC_DOMAIN || (await ask('ODC Portal domein: '));
  config = {
    domain: domain.replace(/^https?:\/\//, '').replace(/\/.*$/, ''),
    id: process.env.ODC_CLIENT_ID || (await ask('Client ID: ')),
    secret: process.env.ODC_CLIENT_SECRET || (await ask('Client secret (onzichtbaar): ', true)),
  };
  try {
    await getToken();
  } catch (err) {
    // Bij netwerkfouten staat de echte oorzaak in err.cause.
    const cause = err.cause ? ` (${err.cause.code ?? err.cause.message})` : '';
    console.error(`Aanmelden mislukt: ${err.message}${cause}`);
    process.exit(1);
  }
}

http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    console.error(err.message);
    const hint = err.status === 403 ? ' Controleer de rechten van de API-client voor deze stage.' : '';
    send(res, 502, JSON.stringify({ error: err.message + hint }));
  });
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Dashboard: http://localhost:${PORT}${DEMO ? '  (demo met bewaarde data)' : ''}`);
});
