const PLOOMES_API_KEY = process.env.PLOOMES_API_KEY || '';
const BASE_CONTACTS_READ  = 'https://api2-s13-app.ploomes.com';
const BASE_CONTACTS_WRITE = 'https://api2.ploomes.com';
const BASE_ORDERS         = 'https://api2.ploomes.com';
const ORDERS_PATHS        = [/^\/Orders/];
const CONTACTS_PATHS      = [/^\/Contacts/];

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
}

function forwardQueryString(req) {
  const reqUrl = req.url || '';
  const qIdx = reqUrl.indexOf('?');
  if (qIdx < 0) return '';
  return reqUrl.slice(qIdx + 1)
    .split('&')
    .filter(p => p && !/^path(?:=|%5B)/i.test(p))
    .join('&');
}

function pickBase(apiPath, method) {
  if (ORDERS_PATHS.some(re => re.test(apiPath))) return BASE_ORDERS;
  if (CONTACTS_PATHS.some(re => re.test(apiPath))) {
    return ['POST', 'PATCH', 'PUT'].includes(method) ? BASE_CONTACTS_WRITE : BASE_CONTACTS_READ;
  }
  return BASE_CONTACTS_READ;
}

function readBody(req) {
  if (!['POST', 'PATCH', 'PUT'].includes(req.method)) return undefined;
  if (typeof req.body === 'string') return req.body;
  if (req.body && typeof req.body === 'object') return JSON.stringify(req.body);
  return undefined;
}

module.exports = async function handler(req, res) {
  cors(res);

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (!PLOOMES_API_KEY) {
    return res.status(500).json({ error: 'PLOOMES_API_KEY não configurada. Adicione nas variáveis de ambiente da Vercel.' });
  }

  const segments = req.query.path;
  const apiPath = '/' + (Array.isArray(segments) ? segments.join('/') : segments || '');

  const base = pickBase(apiPath, req.method);

  let upstreamUrl = base + apiPath;
  const qs = forwardQueryString(req);
  if (qs) {
    upstreamUrl += '?' + qs;
  } else {
    const url = new URL(upstreamUrl);
    Object.entries(req.query).forEach(([k, v]) => => {
      if (k === 'path') return;
      url.searchParams.set(k, Array.isArray(v) ? v[0] : v);
    });
    upstreamUrl = url.toString();
  }

  try {
    const resp = await fetch(upstreamUrl, {
      method: req.method,
      headers: {
        'User-Key': PLOOMES_API_KEY,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: readBody(req),
    });

    const body = await resp.text();
    res.status(resp.status).setHeader('Content-Type', 'application/json');
    return res.send(body);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
