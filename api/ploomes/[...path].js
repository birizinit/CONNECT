const PLOOMES_API_KEY = process.env.PLOOMES_API_KEY || '';
const BASE_CONTACTS = 'https://api2-s13-app.ploomes.com';
const BASE_ORDERS   = 'https://api2.ploomes.com';
const ORDERS_PATHS  = [/^\/Orders/];

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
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

  const isOrders = ORDERS_PATHS.some(re => re.test(apiPath));
  const url = new URL((isOrders ? BASE_ORDERS : BASE_CONTACTS) + apiPath);

  Object.entries(req.query).forEach(([k, v]) => {
    if (k === 'path') return;
    url.searchParams.set(k, Array.isArray(v) ? v[0] : v);
  });

  try {
    const resp = await fetch(url.toString(), {
      method: req.method,
      headers: {
        'User-Key': PLOOMES_API_KEY,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: ['POST', 'PATCH', 'PUT'].includes(req.method) ? JSON.stringify(req.body) : undefined,
    });

    const body = await resp.text();
    res.status(resp.status).setHeader('Content-Type', 'application/json');
    return res.send(body);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
};
