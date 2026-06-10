// Histórico — sem storage server-side por padrão (localStorage no browser).
// GET retorna vazio; POST/DELETE retornam ok para o client sincronizar localmente.

const MAX_ENTRIES = 200;

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
}

module.exports = async function handler(req, res) {
  cors(res);

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const store = String(req.query.store || 'rj').toLowerCase().replace(/[^a-z]/g, '');

  if (req.method === 'GET') {
    return res.status(200).json({ ok: true, entries: [], local: true, store });
  }

  if (req.method === 'POST') {
    return res.status(200).json({ ok: true, local: true, store, total: MAX_ENTRIES });
  }

  if (req.method === 'DELETE') {
    return res.status(200).json({ ok: true, local: true, store });
  }

  return res.status(405).json({ error: 'Method Not Allowed' });
};
