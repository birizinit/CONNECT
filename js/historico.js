// ══════════════════════════════════════════════════
//  historico.js — histórico persistente
//  Tenta /api/history; fallback automático para localStorage
// ══════════════════════════════════════════════════

const HISTORY_VERSION = 4;
const HISTORY_DISPLAY = 30;
const LS_KEY = 'lar_history_v4';

var importHistory = [];

function _historyStore() {
  return (typeof CONFIG !== 'undefined' && CONFIG.STORE) ? CONFIG.STORE : 'rj';
}

function _historyLsKey() {
  return LS_KEY + '_' + _historyStore();
}

async function loadHistory() {
  try {
    const res  = await fetch('/api/history?store=' + _historyStore(), { method: 'GET' });
    const data = await res.json();
    if (data.ok && Array.isArray(data.entries) && data.entries.length) {
      importHistory = data.entries;
      localStorage.setItem(_historyLsKey(), JSON.stringify(data.entries.slice(0, 50)));
      return importHistory;
    }
  } catch {}

  try {
    const raw = localStorage.getItem(_historyLsKey());
    if (raw) { importHistory = JSON.parse(raw); return importHistory; }
  } catch {}

  importHistory = [];
  return importHistory;
}

async function saveHistoryEntry(entry) {
  const tagged = { ...entry, _v: HISTORY_VERSION, _saved: new Date().toISOString() };

  importHistory.unshift(tagged);
  try { localStorage.setItem(_historyLsKey(), JSON.stringify(importHistory.slice(0, 50))); } catch {}

  try {
    await fetch('/api/history?store=' + _historyStore(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tagged),
    });
  } catch {}
}

function saveHistory(arr) {
  if (arr && arr.length) saveHistoryEntry(arr[0]);
}

function getLastRunInfo() {
  if (!importHistory.length) return null;
  const last = importHistory[0];
  const d    = new Date(last.date || last._saved);
  const diff = Date.now() - d.getTime();
  const hrs  = Math.floor(diff / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);

  let label;
  if (diff < 60000)       label = 'há menos de 1 min';
  else if (diff < 3600000) label = `há ${mins} min`;
  else if (hrs < 24)       label = `há ${hrs}h${mins > 0 ? ` ${mins}min` : ''}`;
  else                     label = `há ${Math.floor(hrs / 24)} dia(s)`;

  const typeLabel = { import: 'Clientes', orders: 'Pedidos', vtex: 'VTEX', update: 'Atualização' }[last.type] || 'Importação';
  return { label, type: typeLabel, ok: last.ok || 0, erros: last.erros || 0 };
}

function renderHistory() {
  const el = document.getElementById('historyList');
  if (!el) return;

  if (!importHistory.length) {
    el.innerHTML = '<div class="empty-state"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/></svg><p>Nenhuma execução ainda</p><p>Use as abas de Importação para começar.</p></div>';
    return;
  }

  const list = importHistory.slice(0, HISTORY_DISPLAY);
  el.innerHTML = list.map((h, idx) => {
    const d  = new Date(h.date || h._saved);
    const ds = String(d.getDate()).padStart(2,'0') + '/' + String(d.getMonth()+1).padStart(2,'0') + '/' + d.getFullYear()
             + ', ' + String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
    const isImport  = h.type === 'import';
    const isOrders  = h.type === 'orders';
    const isVtex    = h.type === 'vtex';
    const icon      = isImport
      ? '<path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>'
      : isOrders
      ? '<path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 01-8 0"/>'
      : isVtex
      ? '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v16"/>'
      : '<path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/>';
    const srcMl     = h.source === 'mercadolivre';
    const label     = isImport ? (srcMl ? 'Clientes Mercado Livre' : 'Importação de Clientes')
      : isOrders ? (srcMl ? 'Pedidos Mercado Livre' : 'Importação de Pedidos')
      : isVtex ? 'VTEX → Ploomes'
      : 'Atualização em Massa';
    const storeTag  = h.store ? ` · ${h.store.toUpperCase()}` : '';
    const hasDetail = h.detail && h.detail.length > 0;
    const detailRows = hasDetail
      ? h.detail.slice(0, 50).map(r => {
          const [st, ...rest] = r.split(':');
          const name = rest.join(':');
          const color = st === 'ok' ? 'var(--brand)' : st === 'erro' ? 'var(--danger)' : 'var(--warn)';
          return `<div class="history-detail-row"><span style="color:${color};min-width:70px">${st}</span><span>${esc(name)}</span></div>`;
        }).join('') + (h.detail.length > 50 ? `<div class="history-detail-row"><span style="color:var(--text3)">… e mais ${h.detail.length - 50} registros</span></div>` : '')
      : '';

    return `<div class="history-item">
      <div class="history-header" onclick="toggleHistoryDetail(${idx})">
        <div style="width:34px;height:34px;border-radius:9px;background:rgba(45,155,79,.1);border:1px solid rgba(45,155,79,.18);display:flex;align-items:center;justify-content:center;flex-shrink:0">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--brand)" stroke-width="2">${icon}</svg>
        </div>
        <div style="flex:1">
          <div style="font-weight:600;font-size:13.5px;color:var(--text)">${label}${storeTag}</div>
          <div style="font-size:11px;color:var(--text3);font-family:'DM Mono',monospace;margin-top:2px">${ds}</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          <span class="badge badge-green">✓ ${h.ok || 0}</span>
          ${(h.dups||0) > 0 ? `<span class="badge badge-yellow">⚠ ${h.dups}</span>` : ''}
          ${(h.erros||0) > 0 ? `<span class="badge badge-red">✗ ${h.erros}</span>` : ''}
          <span class="badge badge-gray">${h.total || 0} total</span>
        </div>
        ${hasDetail ? `<svg class="history-chevron" id="hchev-${idx}" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>` : ''}
      </div>
      ${hasDetail ? `<div class="history-detail" id="hdet-${idx}">${detailRows}</div>` : ''}
    </div>`;
  }).join('') + (importHistory.length > HISTORY_DISPLAY ? `<div style="padding:12px 0;text-align:center;font-size:11.5px;color:var(--text3);font-family:DM Mono,monospace">Exibindo as últimas ${HISTORY_DISPLAY} de ${importHistory.length} execuções.</div>` : '');
}

function toggleHistoryDetail(idx) {
  const det  = document.getElementById('hdet-' + idx);
  const chev = document.getElementById('hchev-' + idx);
  if (!det) return;
  det.classList.toggle('open');
  if (chev) chev.classList.toggle('open');
}

async function clearHistory() {
  if (!confirm('Limpar todo o histórico? Esta ação não pode ser desfeita.')) return;
  importHistory = [];
  localStorage.removeItem(_historyLsKey());
  try { await fetch('/api/history?store=' + _historyStore(), { method: 'DELETE' }); } catch {}
  renderHistory();
  showToast('Histórico limpo.', 'success');
}
