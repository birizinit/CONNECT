// ══════════════════════════════════════════════════
//  vtex-orders.js — Pedidos VTEX → Ploomes
//  Lista pedidos após data de corte, seleção em modal
//  (10 por página) e importação só dos marcados.
// ══════════════════════════════════════════════════

var _vtexOrdersController = null;
var _vtexOrderSummaries   = [];
var _vtexPickerPage       = 0;
var _vtexPickerSelected   = new Set();
const VTEX_PICKER_PAGE_SIZE = 10;

// ── Normaliza o orderId VTEX removendo o prefixo da conta ──
function vtexNormalizeOrderId(orderId) {
  const s = String(orderId || '');
  const idx = s.indexOf('-');
  return idx !== -1 ? s.slice(idx + 1) : s;
}

function vtexFormatOrderDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso).slice(0, 16);
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function vtexOrderListTotalBRL(summary) {
  const v = summary.totalValue ?? summary.value ?? 0;
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
  if (isNaN(n)) return 0;
  return n > 10000 ? n / 100 : n;
}

function vtexOrderItemToInternal(vtexItem, cpf) {
  const sellingPrice = (vtexItem.sellingPrice || 0) / 100;
  const commission   = (vtexItem.commission    || 0) / 100;
  const tax          = (vtexItem.tax           || 0) / 100;
  const quantity     = vtexItem.quantity       || 1;
  const skuPrin = String(vtexItem.refId || vtexItem.ean || vtexItem.id || '');
  const skuRef  = String(vtexItem.id    || '');
  const nome    = vtexItem.name || vtexItem.skuName || '';

  return {
    cpf,
    skuPrin,
    skuRef,
    codVariante: skuPrin,
    nome,
    qtd: quantity,
    valorUnit: sellingPrice,
    comissao: commission,
    servico: tax,
    taxaEnvio: 0,
    subtotalProd: sellingPrice * quantity,
    freteDesc: 0,
    comissaoLiq: commission,
    servicoLiq: tax,
    cupomShopee: 0,
    descLeveShopee: 0,
    descLeveVendedor: 0,
    descVendedor: 0,
    cupomVendedor: 0,
    ajusteComercial: 0,
    moedasShopee: 0,
    freteComprador: (vtexItem.freightPrice || 0) / 100,
    valorTotal: sellingPrice * quantity,
  };
}

// Monta groups só para os orderIds VTEX escolhidos
async function vtexFetchOrderGroupsForIds(orderIds, signal, terminal) {
  const groups = {};
  const total  = orderIds.length;

  for (let i = 0; i < total; i++) {
    if (signal && signal.aborted) break;
    const orderId = orderIds[i];
    if (terminal) {
      addLog(terminal, 'dim', `[${i + 1}/${total}] Carregando ${orderId}…`);
    }

    try {
      const fullOrder = await vtexGetOrder(orderId);
      await sleep(200);

      const client = vtexExtractClient(fullOrder);
      if (!client.doc) {
        if (terminal) addLog(terminal, 'warn', `  ${orderId} → sem CPF/CNPJ, ignorado`);
        continue;
      }

      const items = fullOrder.items || [];
      if (!items.length) {
        if (terminal) addLog(terminal, 'warn', `  ${orderId} → sem itens, ignorado`);
        continue;
      }

      const normalizedId = vtexNormalizeOrderId(orderId);
      groups[normalizedId] = items.map(item => ({
        ...vtexOrderItemToInternal(item, client.doc),
        _originalOrderId: orderId,
        _vtexOrderId: orderId,
      }));

      const shippingValue = (fullOrder.totals || []).find(t => t.id === 'Shipping');
      if (shippingValue && groups[normalizedId].length > 0) {
        groups[normalizedId][0].taxaEnvio      = (shippingValue.value || 0) / 100;
        groups[normalizedId][0].freteComprador = (shippingValue.value || 0) / 100;
      }

      if (terminal) {
        addLog(terminal, 'ok', `  ${orderId} → ${normalizedId} | ${items.length} item(ns)`);
      }
    } catch (e) {
      if (signal && signal.aborted) break;
      if (terminal) addLog(terminal, 'error', `  ${orderId} → ${e.message}`);
    }
  }

  return groups;
}

// ── Modal: UI ──
function openVtexOrdersPickerModal() {
  const modal = document.getElementById('vtexOrdersPickerModal');
  if (!modal) return;
  const sub = document.getElementById('vtexPickerSub');
  if (sub) {
    sub.textContent = `Pedidos após ${VTEX_CONFIG.ORDERS_CUTOFF_DISPLAY || VTEX_CONFIG.CUTOFF_DISPLAY} · Owner 40057493`;
  }
  modal.classList.add('open');
}

function closeVtexOrdersPickerModal() {
  document.getElementById('vtexOrdersPickerModal')?.classList.remove('open');
}

function vtexPickerShowLoading(msg) {
  const load = document.getElementById('vtexPickerLoading');
  const content = document.getElementById('vtexPickerContent');
  const lbl = document.getElementById('vtexPickerLoadingLabel');
  if (load) load.style.display = 'flex';
  if (content) content.style.display = 'none';
  if (lbl && msg) lbl.textContent = msg;
  const btn = document.getElementById('vtexPickerImportBtn');
  if (btn) btn.disabled = true;
}

function vtexPickerShowTable() {
  const load = document.getElementById('vtexPickerLoading');
  const content = document.getElementById('vtexPickerContent');
  if (load) load.style.display = 'none';
  if (content) content.style.display = 'block';
  vtexPickerUpdateSelNote();
}

function vtexPickerUpdateSelNote() {
  const n = _vtexPickerSelected.size;
  const el = document.getElementById('vtexPickerSelCount');
  const btn = document.getElementById('vtexPickerImportBtn');
  if (el) el.textContent = n;
  if (btn) btn.disabled = n === 0;
  const countLbl = document.getElementById('vtexPickerCount');
  if (countLbl) {
    countLbl.textContent = `${_vtexOrderSummaries.length} pedido(s) na VTEX · ${n} selecionado(s)`;
  }
}

function vtexPickerGetPageSummaries() {
  const start = _vtexPickerPage * VTEX_PICKER_PAGE_SIZE;
  return _vtexOrderSummaries.slice(start, start + VTEX_PICKER_PAGE_SIZE);
}

function vtexPickerTotalPages() {
  return Math.max(1, Math.ceil(_vtexOrderSummaries.length / VTEX_PICKER_PAGE_SIZE));
}

function renderVtexOrdersPickerPage() {
  const tbody = document.getElementById('vtexPickerBody');
  if (!tbody) return;

  const pageItems = vtexPickerGetPageSummaries();
  tbody.innerHTML = pageItems.map(s => {
    const oid = s.orderId;
    const checked = _vtexPickerSelected.has(oid);
    const status = s.statusDescription || s.status || '—';
    const total = vtexOrderListTotalBRL(s);
    const safeOid = String(oid).replace(/"/g, '&quot;');
    return `<tr class="vrow ${checked ? 'selected' : ''}" data-oid="${safeOid}">
      <td>
        <span class="vcheck ${checked ? 'checked' : ''}"></span>
      </td>
      <td><span style="font-family:'DM Mono',monospace;font-size:11.5px;font-weight:600;color:var(--text)">${esc(oid)}</span></td>
      <td style="font-size:11.5px;white-space:nowrap">${esc(vtexFormatOrderDate(s.creationDate))}</td>
      <td style="font-size:12px;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(s.clientName || '')}">${esc(s.clientName || '—')}</td>
      <td style="font-size:11px;color:var(--text3);max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(status)}">${esc(status)}</td>
      <td style="font-family:'DM Mono',monospace;font-size:11.5px;text-align:right;color:var(--green-mid)">R$ ${total.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
    </tr>`;
  }).join('');

  if (!pageItems.length) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:32px;color:var(--text3)">Nenhum pedido nesta página.</td></tr>';
  }

  const pag = document.getElementById('vtexPickerPagination');
  const totalPages = vtexPickerTotalPages();
  const pageNum = _vtexPickerPage + 1;
  if (pag) {
    pag.innerHTML = `
      <button type="button" class="btn btn-ghost btn-sm" ${ _vtexPickerPage <= 0 ? 'disabled' : '' } onclick="vtexPickerPrevPage()">← Anterior</button>
      <span style="font-size:12px;color:var(--text2);font-family:'DM Mono',monospace">Página ${pageNum} de ${totalPages}</span>
      <button type="button" class="btn btn-ghost btn-sm" ${ _vtexPickerPage >= totalPages - 1 ? 'disabled' : '' } onclick="vtexPickerNextPage()">Próxima →</button>
    `;
  }

  const selPageBtn = document.getElementById('vtexPickerSelectPage');
  if (selPageBtn) {
    const allOnPage = pageItems.length > 0 && pageItems.every(s => _vtexPickerSelected.has(s.orderId));
    selPageBtn.textContent = allOnPage ? 'Desmarcar página' : 'Selecionar página';
  }

  vtexPickerUpdateSelNote();
}

function vtexPickerToggleRow(orderId) {
  if (_vtexPickerSelected.has(orderId)) _vtexPickerSelected.delete(orderId);
  else _vtexPickerSelected.add(orderId);
  renderVtexOrdersPickerPage();
}

function vtexPickerTogglePageAll() {
  const pageItems = vtexPickerGetPageSummaries();
  const allSelected = pageItems.length > 0 && pageItems.every(s => _vtexPickerSelected.has(s.orderId));
  pageItems.forEach(s => {
    if (allSelected) _vtexPickerSelected.delete(s.orderId);
    else _vtexPickerSelected.add(s.orderId);
  });
  renderVtexOrdersPickerPage();
}

function vtexPickerClearSelection() {
  _vtexPickerSelected.clear();
  renderVtexOrdersPickerPage();
}

function vtexPickerPrevPage() {
  if (_vtexPickerPage > 0) {
    _vtexPickerPage--;
    renderVtexOrdersPickerPage();
  }
}

function vtexPickerNextPage() {
  if (_vtexPickerPage < vtexPickerTotalPages() - 1) {
    _vtexPickerPage++;
    renderVtexOrdersPickerPage();
  }
}

// ── Busca lista e abre o modal ──
async function startVtexOrdersLoad() {
  ordersImportSource = 'vtex';
  updateOrdersPedidosSectionLabel();

  for (const k in _productCache) delete _productCache[k];
  for (const k in _contactCache) delete _contactCache[k];
  for (const k in _ipiCache) delete _ipiCache[k];
  ordersValResults = {};
  ordersSelected   = new Set();
  ordersGroups     = {};
  _vtexOrderSummaries = [];
  _vtexPickerSelected = new Set();
  _vtexPickerPage = 0;

  openVtexOrdersPickerModal();
  vtexPickerShowLoading('Buscando pedidos na VTEX…');

  _vtexOrdersController = new AbortController();
  const signal = _vtexOrdersController.signal;

  try {
    const list = await vtexListOrders(signal, true);
    if (signal.aborted) return;

    _vtexOrderSummaries = list || [];

    if (!_vtexOrderSummaries.length) {
      vtexPickerShowLoading('Nenhum pedido encontrado após a data de corte.');
      showToast('Nenhum pedido VTEX após a data de corte.', 'warn');
      return;
    }

    vtexPickerShowTable();
    renderVtexOrdersPickerPage();
    showToast(`${_vtexOrderSummaries.length} pedido(s) encontrado(s). Selecione e importe.`, 'success');

  } catch (e) {
    if (!signal.aborted) {
      vtexPickerShowLoading('Erro: ' + e.message);
      showToast('Erro ao buscar pedidos VTEX: ' + e.message, 'error');
    }
  }
}

// ── Importar pedidos selecionados no modal ──
async function confirmVtexOrdersPickerImport() {
  const selectedIds = [..._vtexPickerSelected];
  if (!selectedIds.length) {
    showToast('Selecione ao menos um pedido.', 'error');
    return;
  }

  closeVtexOrdersPickerModal();

  for (const k in _productCache) delete _productCache[k];
  for (const k in _contactCache) delete _contactCache[k];
  for (const k in _ipiCache) delete _ipiCache[k];
  ordersValResults = {};
  ordersSelected   = new Set();
  ordersGroups     = {};

  const logCard  = document.getElementById('ordersLogCard');
  const terminal = document.getElementById('ordersLogTerminal');
  if (logCard) logCard.style.display = 'block';
  if (terminal) terminal.innerHTML = '';

  const badge = document.getElementById('ordersImportStatus');
  if (badge) { badge.className = 'badge badge-yellow'; badge.textContent = 'Carregando VTEX…'; }

  document.getElementById('ordersPreviewCard').style.display = 'none';
  document.getElementById('btnImportOrders').disabled = true;

  const fileChosen = document.getElementById('ordersFileChosen');
  const dropzone   = document.getElementById('ordersDropzone');
  const fileNameEl = document.getElementById('ordersFileName');
  const fileSizeEl = document.getElementById('ordersFileSize');
  const summaryEl  = document.getElementById('ordersDropzoneFileSummary');
  const btnSwap    = document.getElementById('ordersBtnSwap');
  const btnBrowse  = document.getElementById('ordersBtnBrowse');

  if (logCard) logCard.scrollIntoView({ behavior: 'smooth', block: 'start' });

  _vtexOrdersController = new AbortController();
  const signal = _vtexOrdersController.signal;

  addLog(terminal, 'info', `━━ VTEX → Pedidos (${selectedIds.length} selecionado(s)) ━━`);
  addLog(terminal, 'dim', `Owner: 40057493 · Tipo neg.: ${getOrdersRuntimeConfig().FIXED_VALUES.TIPO_NEGOCIACAO}`);

  try {
    const groups = await vtexFetchOrderGroupsForIds(selectedIds, signal, terminal);
    if (signal.aborted) {
      addLog(terminal, 'warn', 'Operação cancelada.');
      return;
    }

    const np = Object.keys(groups).length;
    if (!np) {
      addLog(terminal, 'warn', 'Nenhum pedido válido para importar (sem itens ou sem documento).');
      if (badge) { badge.className = 'badge badge-yellow'; badge.textContent = 'Sem pedidos'; }
      showToast('Nenhum pedido válido nos selecionados.', 'error');
      return;
    }

    ordersGroups   = groups;
    ordersSelected = new Set(Object.keys(groups));

    if (fileNameEl) fileNameEl.textContent = `VTEX — ${np} de ${selectedIds.length} pedido(s)`;
    if (fileSizeEl) fileSizeEl.textContent = `Owner 40057493`;
    if (fileChosen) fileChosen.classList.add('show');
    if (dropzone) dropzone.classList.add('has-file');
    if (summaryEl) summaryEl.textContent = `VTEX: ${np} pedido(s) carregado(s)`;
    if (btnBrowse) btnBrowse.style.display = 'none';
    if (btnSwap) btnSwap.style.display = 'inline-block';

    addLog(terminal, 'ok', `${np} pedido(s) prontos — validando…`);
    if (badge) { badge.className = 'badge badge-yellow'; badge.textContent = 'Validando…'; }

    document.getElementById('ordersPreviewCard').style.display = 'block';
    document.getElementById('ordersPreviewCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    document.getElementById('btnImportOrders').disabled = false;

    if (typeof runPreValidation === 'function') {
      runPreValidation(ordersGroups);
    } else {
      showToast(`${np} pedido(s) VTEX prontos para importar.`, 'success');
    }

  } catch (e) {
    if (!signal.aborted) {
      addLog(terminal, 'error', `Erro: ${e.message}`);
      showToast('Erro ao carregar pedidos VTEX: ' + e.message, 'error');
    }
  }
}

function stopVtexOrdersLoad() {
  if (_vtexOrdersController) {
    _vtexOrdersController.abort();
    _vtexOrdersController = null;
  }
  closeVtexOrdersPickerModal();
  showToast('Operação VTEX cancelada.', '');
}

document.addEventListener('DOMContentLoaded', function () {
  const body = document.getElementById('vtexPickerBody');
  if (!body) return;
  body.addEventListener('click', function (e) {
    const tr = e.target.closest('tr[data-oid]');
    if (!tr) return;
    vtexPickerToggleRow(tr.getAttribute('data-oid'));
  });
});
