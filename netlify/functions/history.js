// Histórico — localStorage no browser; API retorna ok sem storage server-side

exports.handler = async function (event) {
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }

  const store = String((event.queryStringParameters || {}).store || 'rj').toLowerCase().replace(/[^a-z]/g, '');

  if (event.httpMethod === 'GET') {
    return { statusCode: 200, headers, body: JSON.stringify({ ok: true, entries: [], local: true, store }) };
  }
  if (event.httpMethod === 'POST') {
    return { statusCode: 200, headers, body: JSON.stringify({ ok: true, local: true, store }) };
  }
  if (event.httpMethod === 'DELETE') {
    return { statusCode: 200, headers, body: JSON.stringify({ ok: true, local: true, store }) };
  }

  return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method Not Allowed' }) };
};
