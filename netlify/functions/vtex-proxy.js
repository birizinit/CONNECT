// Proxy VTEX — credenciais em hardcode (uso interno / Netlify)

const VTEX_ACCOUNT   = process.env.VTEX_ACCOUNT || 'larplasticos';
const VTEX_APP_KEY   = process.env.VTEX_APP_KEY || 'vtexappkey-larplasticos-XHKWBB';
const VTEX_APP_TOKEN = process.env.VTEX_APP_TOKEN || 'BNLHFLCRCMZPASYBVGQGTPUSERFXUOTBLSEMLYLYSFZTJHUVUDAHUALVXJZSUSNSDZUQFLDQNHHGGBPJQTSYNFZOYSKNJWFAZVTHPUWSVXHAYWGQEQJUUVQGNLATQGAY';

const ALLOWED_VTEX_PATHS = [/^\/api\/oms\/pvt\/orders/];

exports.handler = async function (event) {
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
  };

  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }

  const stripped = (event.path || '').replace(/^\/?(\.netlify\/functions\/vtex-proxy|api\/vtex)/, '') || '/';
  const rawPath  = stripped.startsWith('/api') ? stripped : '/api' + stripped;

  if (!ALLOWED_VTEX_PATHS.some(re => re.test(rawPath))) {
    return { statusCode: 403, headers, body: JSON.stringify({ error: 'Path VTEX não permitido: ' + rawPath }) };
  }

  const vtexUrl = new URL(`https://${VTEX_ACCOUNT}.myvtex.com${rawPath}`);
  const qs = event.rawQuery
    || (event.queryStringParameters
      ? Object.entries(event.queryStringParameters).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')
      : '');
  if (qs) vtexUrl.search = '?' + qs;

  try {
    const response = await fetch(vtexUrl.toString(), {
      method: 'GET',
      headers: {
        'X-VTEX-API-AppKey': VTEX_APP_KEY,
        'X-VTEX-API-AppToken': VTEX_APP_TOKEN,
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      },
    });
    const body = await response.text();
    return { statusCode: response.status, headers, body };
  } catch (err) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: err.message }) };
  }
};
