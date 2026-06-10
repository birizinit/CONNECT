// ══════════════════════════════════════════════════
//  api.js — chamadas via /api/ploomes/* (proxy Vercel)
//  + back-off exponencial com jitter no retry
// ══════════════════════════════════════════════════

const sleep = ms => new Promise(r => setTimeout(r, ms));

function hdrs() {
  return { 'Content-Type': 'application/json', 'Accept': 'application/json' };
}

function parseApiError(status, body) {
  if (status === 401 || status === 403) return `Erro de autenticação (${status}) — verifique PLOOMES_API_KEY na Vercel`;
  if (status === 429) return `Rate limit atingido (429) — aguardando retry`;
  if (status === 404) return `Recurso não encontrado (404)`;
  if (status >= 500)  return `Erro no servidor (${status}) — tente novamente em instantes`;
  return `HTTP ${status}: ${body}`;
}

function backoffDelay(attempt, baseMs = 1000, maxMs = 30000) {
  const exp  = Math.min(baseMs * Math.pow(2, attempt), maxMs);
  const jitter = Math.random() * exp * 0.3;
  return Math.floor(exp + jitter);
}

async function apiFetch(url, opts, retries = 3) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const r = await fetch(url, opts);
    if (r.status === 429) {
      const retryAfter = parseInt(r.headers.get('Retry-After') || '0') * 1000;
      const wait = retryAfter > 0 ? retryAfter : backoffDelay(attempt);
      await sleep(wait);
      continue;
    }
    if (!r.ok) {
      const body = await r.text().catch(() => '');
      throw new Error(parseApiError(r.status, body));
    }
    return r;
  }
  throw new Error('Rate limit persistente após retries. Aguarde alguns minutos e tente novamente.');
}

async function apiGet(path, params = {}) {
  const url = new URL(`${window.location.origin}${CONFIG.API_BASE}/${path}`);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  const r = await apiFetch(url, { method: 'GET', headers: hdrs() });
  return r.json();
}

async function apiPost(path, data) {
  const r = await apiFetch(`${window.location.origin}${CONFIG.API_BASE}/${path}`, {
    method: 'POST', headers: hdrs(), body: JSON.stringify(data),
  });
  return r.json();
}

async function apiPatch(path, data) {
  const r = await apiFetch(`${window.location.origin}${CONFIG.API_BASE}/${path}`, {
    method: 'PATCH', headers: hdrs(), body: JSON.stringify(data),
  });
  return r.status === 204 ? {} : r.json();
}

async function ordersApiGet(path, params = {}) {
  const url = new URL(`${window.location.origin}${ORDERS_CONFIG.API_BASE}/${path}`);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  const r = await apiFetch(url, { method: 'GET', headers: hdrs() });
  return r.json();
}

async function ordersApiPost(path, data) {
  const r = await apiFetch(`${window.location.origin}${ORDERS_CONFIG.API_BASE}/${path}`, {
    method: 'POST', headers: hdrs(), body: JSON.stringify(data),
  });
  return r.json();
}

async function ordersApiPatch(path, data) {
  const r = await apiFetch(`${window.location.origin}${ORDERS_CONFIG.API_BASE}/${path}`, {
    method: 'PATCH', headers: hdrs(), body: JSON.stringify(data),
  });
  return r.status === 204 ? {} : r.json();
}

async function checkDuplicateRegister(register) {
  if (!register) return false;
  const d = soDigitos(register);
  if (!d) return false;

  const variants = [d];
  if (d.length === 11) {
    const trimmed = d.replace(/^0+/, '');
    if (trimmed && trimmed !== d) variants.push(trimmed);
  } else if (d.length > 0 && d.length < 11) {
    variants.push(d.padStart(11, '0'));
  }

  for (const reg of [...new Set(variants)]) {
    const esc = reg.replace(/'/g, "''");
    const res = await apiGet('Contacts', {
      '$filter': `Register eq '${esc}'`,
      '$select': 'Id,Register',
      '$top': '1',
    });
    const items = res.value || [];
    // Só duplicata se o Register retornado bater de fato (evita falso positivo sem $filter)
    if (items.some(it => soDigitos(it.Register) === reg || soDigitos(it.Register) === d)) {
      return true;
    }
  }
  return false;
}

async function processParallel(items, fn, concurrency = 3, onProgress = null) {
  const results = [];
  let idx = 0;

  async function worker() {
    while (idx < items.length) {
      const i = idx++;
      results[i] = await fn(items[i], i);
      if (onProgress) onProgress(i + 1, items.length);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, worker);
  await Promise.all(workers);
  return results;
}
