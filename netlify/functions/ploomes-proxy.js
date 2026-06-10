// Proxy Ploomes — credenciais em hardcode (uso interno / Netlify)

const PLOOMES_API_KEY = process.env.PLOOMES_API_KEY || 'F4D9EB6FB298F96FF55F3AB22714464D547FD47DB5E7B281A186602B96F3ADD6A3F408D24722F6857A0F5B3D3FBCF954FECEEB00D8A3C58AA3B02101CFDCDAF5';

const BASE_CONTACTS_READ  = 'https://api2-s13-app.ploomes.com';
const BASE_CONTACTS_WRITE = 'https://api2.ploomes.com';
const BASE_ORDERS         = 'https://api2.ploomes.com';
const ORDERS_PATHS        = [/^\/Orders/];
const CONTACTS_PATHS      = [/^\/Contacts/];

function pickBase(apiPath, method) {
  if (ORDERS_PATHS.some(re => re.test(apiPath))) return BASE_ORDERS;
  if (CONTACTS_PATHS.some(re => re.test(apiPath))) {
    return ['POST', 'PATCH', 'PUT'].includes(method) ? BASE_CONTACTS_WRITE : BASE_CONTACTS_READ;
  }
  return BASE_CONTACTS_READ;
}

function extractApiPath(event) {
  const raw = event.path || '';
  return raw
    .replace(/^\/+\.netlify\/functions\/ploomes-proxy/, '')
    .replace(/^\/+api\/ploomes-orders/, '')
    .replace(/^\/+api\/ploomes/, '') || '/';
}

function buildQueryString(event) {
  if (event.rawQuery) return event.rawQuery;
  if (!event.queryStringParameters) return '';
  return Object.entries(event.queryStringParameters)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
}

exports.handler = async function (event) {
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }

  const apiPath = extractApiPath(event);
  const base = pickBase(apiPath, event.httpMethod);
  const qs = buildQueryString(event);
  const url = base + apiPath + (qs ? '?' + qs : '');

  try {
    const resp = await fetch(url, {
      method: event.httpMethod,
      headers: {
        'User-Key': PLOOMES_API_KEY,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: ['POST', 'PATCH', 'PUT'].includes(event.httpMethod) ? event.body : undefined,
    });

    const body = await resp.text();
    return { statusCode: resp.status, headers, body };
  } catch (err) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: err.message }) };
  }
};
