import { createServer } from 'node:http';

// Only public reads used by index.html. Never forward browser headers or cookies.
const routes = [
  /^\/users\/v1\/users\/[1-9]\d{0,15}$/,
  /^\/friends\/v1\/users\/[1-9]\d{0,15}\/(friends|followers|followings)\/count$/,
  /^\/games\/v2\/users\/[1-9]\d{0,15}\/games\?accessFilter=2&limit=50&sortOrder=Asc$/,
  /^\/games\/v2\/users\/[1-9]\d{0,15}\/favorite\/games\?limit=50$/,
  /^\/groups\/v2\/users\/[1-9]\d{0,15}\/groups\/roles$/,
  /^\/thumbnails\/v1\/users\/avatar\?userIds=[1-9]\d{0,15}&size=420x420&format=Png$/,
  /^\/thumbnails\/v1\/(games\/icons\?universeIds|groups\/icons\?groupIds)=\d{1,16}(,\d{1,16}){0,99}&size=150x150&format=Png$/,
];

function resolveRoute(path) {
  if (routes.some(rule => rule.test(path))) {
    const end = path.indexOf('/', 1);
    return { url: 'https://' + path.slice(1, end) + '.roblox.com' + path.slice(end) };
  }
  const name = path.match(/^\/users\/v1\/usernames\/users\?name=([a-zA-Z0-9_]{1,50})$/);
  if (name) return {
    url: 'https://users.roblox.com/v1/usernames/users',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usernames: [name[1]], excludeBannedUsers: false })
  };
  const search = path.match(/^\/users\/v1\/users\/search\?keyword=([^&]+)&limit=10$/);
  if (search) {
    const keyword = new URLSearchParams('q=' + search[1]).get('q').trim();
    if (keyword.length >= 3 && keyword.length <= 50) {
      return { url: 'https://users.roblox.com/v1/users/search?keyword=' + encodeURIComponent(keyword) + '&limit=10' };
    }
  }
}

const pending = new Map();
async function read({ url, ...options }) {
  try {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(9000), redirect: 'error' });
    if (!response.ok) return { status: response.status, body: '{"error":"upstream"}' };
    const data = await response.json();
    return { status: 200, body: JSON.stringify(data) };
  } catch {
    return { status: 502, body: '{"error":"unavailable"}' };
  }
}

createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Access-Control-Allow-Origin', 'https://wantedlist.github.io');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end('{}');
  const key = req.url;
  if (key === '/' || key === '/healthz') return res.end('{"ok":true}');
  const route = key.length <= 2000 && resolveRoute(key);
  if (!route) return res.writeHead(404).end('{}');
  if (!pending.has(key)) {
    if (pending.size >= 40) return res.writeHead(503).end('{}');
    pending.set(key, read(route).finally(() => pending.delete(key)));
  }
  const { status, body } = await pending.get(key);
  if (status === 200) res.setHeader('Cache-Control', 'private, max-age=30');
  res.writeHead(status).end(body);
}).listen(Number(process.env.PORT || 10000), '0.0.0.0');
