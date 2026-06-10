const VTEX_ACCOUNT   = process.env.VTEX_ACCOUNT || 'larplasticos';
const VTEX_APP_KEY   = process.env.VTEX_APP_KEY || '';
const VTEX_APP_TOKEN = process.env.VTEX_APP_TOKEN || '';

const ALLOWED_VTEX_PATHS = [/^\/api\/oms\/pvt\/orders/];

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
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

module.exports = async function handler(req, res) {
  cors(res);

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  if (!VTEX_APP_KEY || !VTEX_APP_TOKEN) {
    return res.status(500).json({ error: 'VTEX_APP_KEY / VTEX_APP_TOKEN não configurados na Vercel.' });
  }

  const segments = req.query.path;
  const subPath  = Array.isArray(segments) ? segments.join('/') : (segments || '');
  const rawPath  = '/api/' + subPath;

  if (!ALLOWED_VTEX_PATHS.some(re => re.test(rawPath))) {
    return res.status(403).json({ error: 'Path VTEX não permitido: ' + rawPath });
  }

  const vtexUrl = `https://${VTEX_ACCOUNT}.myvtex.com${rawPath}`;
  const qs = forwardQueryString(req);
  const upstreamUrl = qs ? `${vtexUrl}?${qs}` : vtexUrl;

  try {
    const response = await fetch(upstreamUrl, {
      method: 'GET',
      headers: {
        'X-VTEX-API-AppKey': VTEX_APP_KEY,
        'X-VTEX-API-AppToken': VTEX_APP_TOKEN,
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      },
    });
    const body = await response.text();
    res.status(response.status).setHeader('Content-Type', 'application/json');
    return res.send(body);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
