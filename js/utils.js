// ══════════════════════════════════════════════════
//  utils.js v11 — helpers, validação, formatadores
// ══════════════════════════════════════════════════

function esc(s) { return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

function validarCPF(cpf) {
  const s = String(cpf||'').replace(/\D/g,'');
  if (s.length !== 11 || /^(.)\1+$/.test(s)) return false;
  let soma = 0;
  for (let i = 0; i < 9; i++) soma += parseInt(s[i]) * (10 - i);
  let r = 11 - (soma % 11); if (r > 9) r = 0;
  if (r !== parseInt(s[9])) return false;
  soma = 0;
  for (let i = 0; i < 10; i++) soma += parseInt(s[i]) * (11 - i);
  r = 11 - (soma % 11); if (r > 9) r = 0;
  return r === parseInt(s[10]);
}

function validarCNPJ(cnpj) {
  const s = String(cnpj||'').replace(/\D/g,'');
  if (s.length !== 14 || /^(.)\1+$/.test(s)) return false;
  const calc = (base) => {
    let soma = 0, pos = base.length - 7;
    for (let i = base.length; i >= 1; i--) {
      soma += parseInt(base[base.length - i]) * pos--;
      if (pos < 2) pos = 9;
    }
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  if (calc(s.slice(0, 12)) !== parseInt(s[12])) return false;
  return calc(s.slice(0, 13)) === parseInt(s[13]);
}

function normStr(s) { return String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim(); }
function soDigitos(s) { return String(s||'').replace(/\D/g,''); }

const UF_SIGLAS = new Set(['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO']);
const UF_NOME_PARA_SIGLA = {
  'acre':'AC','alagoas':'AL','amapa':'AP','amazonas':'AM','bahia':'BA','ceara':'CE',
  'distrito federal':'DF','espirito santo':'ES','goias':'GO','maranhao':'MA',
  'mato grosso':'MT','mato grosso do sul':'MS','minas gerais':'MG','para':'PA',
  'paraiba':'PB','parana':'PR','pernambuco':'PE','piaui':'PI','rio de janeiro':'RJ',
  'rio grande do norte':'RN','rio grande do sul':'RS','rondonia':'RO','roraima':'RR',
  'santa catarina':'SC','sao paulo':'SP','sergipe':'SE','tocantins':'TO',
};

function normalizeUfBr(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const up = s.toUpperCase();
  if (/^[A-Z]{2}$/.test(up) && UF_SIGLAS.has(up)) return up;
  const mapped = UF_NOME_PARA_SIGLA[normStr(s)];
  return mapped || '';
}

function parsearEndereco(raw) {
  if (!raw) return { rua:'', numero:'', complemento:'' };
  const partes = raw.split(',').map(p => p.trim()).filter(Boolean);
  if (!partes.length) return { rua:'', numero:'', complemento:'' };
  if (partes.length === 1) return { rua: partes[0], numero:'', complemento:'' };
  let fim = partes.length;
  const soCep = s => /^\d{5,8}$/.test(soDigitos(s));
  const soTxt = s => s.length >= 2 && !/\d/.test(s);
  const ehNum = s => /^(\d+[\w\/]?|[Ss][\/]?[Nn])$/.test(s.trim());
  if (fim > 0 && soCep(partes[fim-1])) fim--;
  if (fim > 0 && soTxt(partes[fim-1])) fim--;
  if (fim > 0 && soTxt(partes[fim-1])) fim--;
  const endPartes = partes.slice(0, fim || partes.length);
  const rua = endPartes[0] || '';
  if (endPartes.length < 2) return { rua, numero:'', complemento:'' };
  let numero = '', comps = [];
  if (ehNum(endPartes[1])) { numero = endPartes[1]; comps = endPartes.slice(2); }
  else { comps = endPartes.slice(1); }
  return { rua, numero, complemento: comps.join(', ') };
}

function parseRow(r) {
  const get = k => { const found = Object.keys(r).find(rk => rk.trim() === k); const v = found !== undefined ? r[found] : ''; return String(v||'').trim().replace(/^(none|nan)$/i,''); };
  const cidadeAliases = ['Cidade','Cidade do destinatário','Cidade do Destinatário','Município','Municipio','Cidade/Município','Cidade/Municipio','city','City'];
  let cidade = '';
  for (const col of cidadeAliases) {
    const keys = Object.keys(r).filter(k => k.trim() === col.trim());
    if (keys.length) { const raw = String(r[keys[0]]||'').trim().replace(/^(none|nan|undefined|null)$/i,''); if (raw) { cidade = raw; break; } }
  }
  if (!cidade) {
    const cidadeKeys = Object.keys(r).filter(k => /cidade|munic[ií]pio/i.test(k.trim()));
    for (const k of cidadeKeys) { const raw = String(r[k]||'').trim().replace(/^(none|nan|undefined|null)$/i,''); if (raw) { cidade = raw; break; } }
  }
  const cepStr = soDigitos(get('CEP'));
  const end    = parsearEndereco(get('Endereço de entrega'));
  return { nome: get('Nome do destinatário'), cpf: soDigitos(get('CPF do Comprador')).slice(0,11), rua: end.rua, numero: end.numero, complemento: end.complemento, bairro: get('Bairro'), cidade, uf: normalizeUfBr(get('UF')), cep: cepStr ? parseInt(cepStr) : null, raw_end: get('Endereço de entrega') };
}

function showToast(msg, type = '') {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = 'toast ' + (type||'');
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 4000);
}

function addLog(el, type, msg) {
  const now = new Date();
  const ts  = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}:${String(now.getSeconds()).padStart(2,'0')}`;
  const div = document.createElement('div');
  div.className = 'log-line';
  div.innerHTML = `<span class="log-time">${ts}</span><span class="log-${type}">${esc(msg)}</span>`;
  el.appendChild(div);
  el.scrollTop = el.scrollHeight;
}

function copyLog(terminalId) {
  const el   = document.getElementById(terminalId);
  const text = Array.from(el.querySelectorAll('.log-line')).map(l => l.textContent).join('\n');
  navigator.clipboard.writeText(text).then(() => showToast('Log copiado!','success')).catch(() => showToast('Erro ao copiar','error'));
}

function fmtEta(ms) {
  if (ms < 60000) return `~${Math.ceil(ms/1000)}s restantes`;
  return `~${Math.ceil(ms/60000)}min restantes`;
}

function validateFileColumns(rows, required) {
  if (!rows.length) return 'Planilha vazia ou sem dados.';
  const cols    = Object.keys(rows[0]).map(k => k.trim());
  const missing = required.filter(r => !cols.includes(r));
  if (missing.length) return `Coluna(s) obrigatória(s) não encontrada(s): ${missing.join(', ')}`;
  return null;
}

// ── Planilha Mercado Livre (relatório “Vendas BR”) ──
function mercadoLivreSheetToRows(ws) {
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
  let headerIdx = -1;
  for (let i = 0; i < aoa.length; i++) {
    const line = (aoa[i] || []).map(c => String(c || '')).join(' ').toLowerCase();
    if (/n\.?\s*º?\s*de\s*venda/.test(line) && /\bcpf\b/.test(line) && /\bsku\b/.test(line)) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx < 0) {
    throw new Error('Cabeçalho do Mercado Livre não encontrado. Use o relatório “Vendas BR” (.xlsx) exportado do ML.');
  }
  const rawHeaders = (aoa[headerIdx] || []).map(h => String(h || '').trim());
  const rows = [];
  for (let i = headerIdx + 1; i < aoa.length; i++) {
    const arr = aoa[i] || [];
    let hasData = false;
    const row = {};
    for (let j = 0; j < rawHeaders.length; j++) {
      let key = rawHeaders[j] || `__col${j}`;
      if (!key) key = `__col${j}`;
      let k = key;
      let n = 2;
      while (row[k] !== undefined && String(row[k]).trim() !== '') {
        k = `${key} (${n})`;
        n++;
      }
      const val = arr[j] !== undefined ? arr[j] : '';
      if (String(val).trim() !== '') hasData = true;
      row[k] = val;
    }
    if (hasData) rows.push(row);
  }
  return rows;
}

function mlColKey(row, matcher) {
  for (const k of Object.keys(row)) {
    const n = normStr(k);
    if (matcher(n, k)) return k;
  }
  return null;
}

function mlFirstColKey(row, matcher) {
  const keys = Object.keys(row);
  const hits = keys.filter(k => matcher(normStr(k), k));
  if (!hits.length) return null;
  hits.sort((a, b) => keys.indexOf(a) - keys.indexOf(b));
  return hits[0];
}

function mlLastColKey(row, matcher) {
  const keys = Object.keys(row);
  let last = null;
  for (const k of keys) {
    if (matcher(normStr(k), k)) last = k;
  }
  return last;
}

function mlCellClean(v) {
  const s = String(v || '').trim();
  return /^(nan|none|undefined|null)$/i.test(s) ? '' : s;
}

function exportLog(terminalId, prefix) {
  const el   = document.getElementById(terminalId);
  const text = Array.from(el.querySelectorAll('.log-line')).map(l => l.textContent).join('\n');
  const ts   = new Date().toISOString().replace(/[:.]/g,'-').slice(0,19);
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const a    = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = `lar-${prefix}-${ts}.txt`; a.click(); URL.revokeObjectURL(a.href);
}

function exportResultCsv(type) {
  const log = type === 'orders' ? _ordersResultLog : _importResultLog;
  if (!log || !log.length) { showToast('Nenhum resultado para exportar.','error'); return; }
  const ts = new Date().toISOString().replace(/[:.]/g,'-').slice(0,19);
  let csv, filename;
  if (type === 'orders') {
    csv      = 'ID Pedido,Status,Mensagem\n' + log.map(r => `"${r.pid}","${r.status}","${(r.msg||'').replace(/"/g,'""')}"`).join('\n');
    filename = `lar-pedidos-resultado-${ts}.csv`;
  } else {
    csv      = 'Nome,CPF,Status,Mensagem\n' + log.map(r => `"${(r.nome||'').replace(/"/g,'""')}","${r.cpf||''}","${r.status}","${(r.msg||'').replace(/"/g,'""')}"`).join('\n');
    filename = `lar-clientes-resultado-${ts}.csv`;
  }
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
  const a    = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = filename; a.click(); URL.revokeObjectURL(a.href);
  showToast('CSV exportado!', 'success');
}

function checkConfirmText(input, btnId) {
  document.getElementById(btnId).disabled = input.value.trim() !== 'CONFIRMAR';
}

function clearRuntimeCache() {
  for (const k in _productCache) delete _productCache[k];
  for (const k in _contactCache) delete _contactCache[k];
  for (const k in _ipiCache)     delete _ipiCache[k];
  Object.keys(cityCache).forEach(k => delete cityCache[k]);
  showToast('Cache in-memory limpo.', 'success');
}

// ── CTA de revisão pós-importação ──
function renderReviewCta(parentId, opts) {
  opts = opts || {};
  const parent = document.getElementById(parentId);
  if (!parent) return;
  const old = parent.querySelector('.cta-review');
  if (old) old.remove();
  const div = document.createElement('div');
  div.className = 'cta-review';
  div.style.marginTop = '16px';
  div.innerHTML =
    '<div class="cta-review-ico"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/></svg></div>' +
    '<div class="cta-review-body">' +
      '<div class="cta-review-title">' + (opts.title || 'Importação concluída — hora de revisar') + '</div>' +
      '<div class="cta-review-text">' + (opts.text ||
        'Confira no Ploomes CRM se os registros foram criados como esperado: contatos, vínculos e campos fiscais. Em caso de aviso ou erro no log acima, revise antes de seguir.') + '</div>' +
      '<div class="cta-review-actions">' +
        '<a class="btn btn-primary btn-sm" href="https://app2.ploomes.com" target="_blank" rel="noopener"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>Abrir Ploomes CRM</a>' +
        '<button class="btn btn-ghost btn-sm" onclick="switchTab(\'logs\')">Ver histórico</button>' +
        '<button class="btn btn-ghost btn-sm" onclick="openFieldRef()">Conferir campos</button>' +
      '</div>' +
    '</div>';
  parent.appendChild(div);
}

function getEmailNfe() { return EMAIL_NFE[CONFIG.STORE] || ''; }
function escapeODataString(s) { return String(s).replace(/'/g,"''"); }
