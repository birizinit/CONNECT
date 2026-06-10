// ══════════════════════════════════════════════════
//  vtex.js — Integração VTEX → Ploomes CRM
//  Busca pedidos após 31/03/2026, verifica CPF no
//  Ploomes e cria contatos novos automaticamente.
//  Disponível apenas para a loja São Paulo (SP).
// ══════════════════════════════════════════════════

// ── State ──
var vtexRunning      = false;
var vtexController   = null;
var _vtexResultLog   = [];

// ── VTEX API helpers (via proxy /api/vtex) ──

async function vtexGet(path, params={}){
  const url = new URL(`${window.location.origin}/api/vtex${path}`);
  Object.entries(params).forEach(([k,v]) => url.searchParams.set(k,v));
  const r = await fetch(url, { method:'GET' });
  if(!r.ok){
    const body = await r.text().catch(()=>'');
    throw new Error(`VTEX HTTP ${r.status}: ${body.slice(0,200)}`);
  }
  return r.json();
}

// ── Detecta se é CPF ou CNPJ ──
function detectDocType(doc){
  const d = String(doc||'').replace(/\D/g,'');
  if(d.length === 11) return 'cpf';
  if(d.length === 14) return 'cnpj';
  return null;
}

// ── Busca lista de pedidos VTEX paginados após data de corte ──
async function vtexListOrders(signal, useOrdersCutoff){
  // useOrdersCutoff=true → módulo de pedidos usa ORDERS_CUTOFF_DATE
  const cutoff = (useOrdersCutoff && VTEX_CONFIG.ORDERS_CUTOFF_DATE)
    ? VTEX_CONFIG.ORDERS_CUTOFF_DATE
    : VTEX_CONFIG.CUTOFF_DATE;
  const allOrders = [];
  let page = 1;

  while(true){
    if(signal && signal.aborted) break;
    const data = await vtexGet('/oms/pvt/orders', {
      orderBy:        'creationDate,desc',
      page:           String(page),
      per_page:       '100',
      f_creationDate: `creationDate:[${cutoff} TO 2099-12-31T23:59:59.999Z]`
    });

    const list = data.list || [];
    if(!list.length) break;

    allOrders.push(...list);

    const total     = data.paging?.total  || 0;
    const perPage   = data.paging?.perPage || 100;
    const totalPages = Math.ceil(total / perPage);
    if(page >= totalPages) break;
    page++;
    await sleep(300);
  }

  return allOrders;
}

// ── Busca detalhes de um pedido VTEX ──
async function vtexGetOrder(orderId){
  return vtexGet(`/oms/pvt/orders/${orderId}`);
}

// ── Extrai dados do cliente do pedido VTEX ──
function vtexExtractClient(order){
  const p = order.clientProfileData || {};
  const addr = (order.shippingData?.address) || {};

  const docRaw  = String(p.document||p.corporateDocument||'').replace(/\D/g,'');
  const docType = detectDocType(docRaw);
  const isCNPJ  = docType === 'cnpj';

  const nome = isCNPJ
    ? (p.corporateName || p.tradeName || p.firstName || '')
    : `${p.firstName||''} ${p.lastName||''}`.trim();

  return {
    nome,
    doc:          docRaw,
    docType,
    isCNPJ,
    email:        p.email       || null,
    phone:        String(p.phone||'').replace(/\D/g,'') || null,
    rua:          addr.street   || '',
    numero:       addr.number   || '',
    complemento:  addr.complement || '',
    bairro:       addr.neighborhood || '',
    cidade:       addr.city     || '',
    uf:           addr.state    || '',
    cep:          String(addr.postalCode||'').replace(/\D/g,'') || null,
    orderId:      order.orderId
  };
}

// ── Verifica se documento já existe no Ploomes ──
async function vtexCheckDuplicate(doc){
  if(!doc) return false;
  // Fail-closed: erro na checagem propaga para o chamador PULAR o contato,
  // em vez de criá-lo e gerar duplicata em falha transitória.
  const res = await apiPost('Contacts/IsDuplicate', { Register: doc });
  return res.value === true || res.IsDuplicate === true;
}

// ── Cria contato no Ploomes a partir de dados VTEX ──
async function vtexCreateContact(c, terminal){
  const cityId = await getCityId(c.cidade, c.uf, terminal);
  if(terminal){
    if(cityId)        addLog(terminal,'dim',`    cidade: "${c.cidade}" (${c.uf}) → CityId ${cityId}`);
    else if(c.cidade) addLog(terminal,'warn',`    cidade: "${c.cidade}" (${c.uf}) → não encontrada — CityId omitido`);
  }
  await sleep(CONFIG.PAUSA);

  // TypeId: PF → 2 (igual Shopee), PJ/CNPJ → 1
  const typeId = c.isCNPJ ? 1 : CONFIG.TYPE_ID;

  const payload = {
    Name:                    c.nome,
    Register:                c.doc || null,
    TypeId:                  typeId,
    OwnerId:                 CONFIG.OWNER_ID,
    StreetAddress:           c.rua  || null,
    StreetAddressNumber:     c.numero || null,
    StreetAddressLine2:      c.complemento || null,
    Neighborhood:            c.bairro || null,
    ZipCode:                 c.cep ? parseInt(c.cep) : null,
    State:                   c.uf   || null,
    Country:                 'Brasil',
    CityId:                  cityId,
    Companies:               [],
    CollaboratingUsers:      [],
    // SP sempre recebe telefone fixo + telefone do comprador se disponível
    Phones: (() => {
      const phones = [{ TypeId: 1, PhoneNumber: CONFIG.PHONE, CountryId: 76 }];
      if(c.phone && c.phone.length >= 8){
        phones.push({ TypeId: 1, PhoneNumber: c.phone, CountryId: 76 });
      }
      return phones;
    })(),
    OtherProperties: CONFIG.OTHER_PROPERTIES.map(p =>
      p.FieldKey === 'contact_F6467359-4F52-46F5-A4A2-1061DA69FCE0'
        ? { ...p, StringValue: getEmailNfe() || null }
        : p
    ),
  };

  const res = await apiPost('Contacts', payload);
  return (res.value || [{}])[0];
}

// ── Runner principal ──
async function runVtexImport(){
  if(vtexRunning) return;
  vtexRunning    = true;
  vtexController = new AbortController();
  const sig      = vtexController.signal;
  _vtexResultLog = [];

  const terminal = document.getElementById('vtexTerminal');
  const btnStop  = document.getElementById('vtexBtnStop');
  const btnStart = document.getElementById('vtexBtnStart');
  const progress = document.getElementById('vtexProgressWrap');
  const progFill = document.getElementById('vtexProgressFill');
  const progLbl  = document.getElementById('vtexProgressLabel');

  terminal.innerHTML = '';
  if(btnStop)  btnStop.style.display  = 'inline-flex';
  if(btnStart) btnStart.style.display = 'none';
  if(progress) progress.classList.add('show');

  addLog(terminal,'info','━━ VTEX → Ploomes CRM ━━━━━━━━━━━━━━━━━━━━━━━━');
  addLog(terminal,'info',`Conta: ${VTEX_CONFIG.ACCOUNT}`);
  addLog(terminal,'info',`Corte: pedidos após ${VTEX_CONFIG.CUTOFF_DISPLAY}`);
  addLog(terminal,'dim', 'Buscando pedidos na VTEX…');

  let stats = { ok:0, dup:0, erro:0, total:0 };

  try {
    // 1. Lista pedidos
    const orders = await vtexListOrders(sig);
    if(sig.aborted){ addLog(terminal,'warn','Importação cancelada.'); return; }

    if(!orders.length){
      addLog(terminal,'warn','Nenhum pedido encontrado após a data de corte.');
      finishVtex(terminal, btnStop, btnStart, progress, stats);
      return;
    }

    addLog(terminal,'ok',`${orders.length} pedido(s) encontrado(s) na VTEX.`);
    stats.total = orders.length;

    // Deduplica por documento (um cliente pode ter vários pedidos)
    const seenDocs = new Set();
    const clientsToProcess = [];

    for(const orderSummary of orders){
      if(sig.aborted) break;
      try {
        addLog(terminal,'dim',`Buscando detalhes: ${orderSummary.orderId}…`);
        const fullOrder = await vtexGetOrder(orderSummary.orderId);
        await sleep(200);
        const client = vtexExtractClient(fullOrder);

        if(!client.doc){
          addLog(terminal,'warn',`  pedido ${orderSummary.orderId} → sem CPF/CNPJ, ignorado`);
          stats.erro++;
          _vtexResultLog.push(`erro:${orderSummary.orderId} — sem documento`);
          continue;
        }

        if(seenDocs.has(client.doc)){
          addLog(terminal,'dim',`  pedido ${orderSummary.orderId} → doc ${client.doc} já processado nesta rodada`);
          continue;
        }
        seenDocs.add(client.doc);
        clientsToProcess.push(client);
      } catch(e){
        if(sig.aborted) break;
        addLog(terminal,'error',`  pedido ${orderSummary.orderId} → erro ao buscar detalhes: ${e.message}`);
        stats.erro++;
        _vtexResultLog.push(`erro:${orderSummary.orderId} — ${e.message}`);
      }
    }

    addLog(terminal,'info',`${clientsToProcess.length} cliente(s) único(s) para verificar no Ploomes.`);
    addLog(terminal,'dim','━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

    // 2. Para cada cliente único, verifica e cria no Ploomes
    for(let i=0; i<clientsToProcess.length; i++){
      if(sig.aborted) break;
      const c   = clientsToProcess[i];
      const pct = Math.round(((i+1)/clientsToProcess.length)*100);
      if(progFill) progFill.style.width = pct+'%';
      if(progLbl)  progLbl.textContent  = `Processando ${i+1}/${clientsToProcess.length}: ${c.nome||c.doc}…`;

      const docLabel = c.isCNPJ ? `CNPJ ${c.doc}` : `CPF ${c.doc}`;
      addLog(terminal,'info',`[${i+1}/${clientsToProcess.length}] ${c.nome} (${docLabel})`);

      try {
        const isDup = await vtexCheckDuplicate(c.doc);
        await sleep(150);

        if(isDup){
          addLog(terminal,'warn',`  → já existe no Ploomes — ignorado`);
          stats.dup++;
          _vtexResultLog.push(`dup:${c.nome} (${c.doc})`);
          continue;
        }

        if(!c.nome){
          addLog(terminal,'warn',`  → nome vazio — ignorado`);
          stats.erro++;
          _vtexResultLog.push(`erro:${c.doc} — nome vazio`);
          continue;
        }

        addLog(terminal,'dim',`  → novo contato (${c.isCNPJ ? 'PJ · TypeId 1' : 'PF · TypeId 2'}) — criando…`);
        const created = await vtexCreateContact(c, terminal);
        await sleep(CONFIG.PAUSA);

        if(created && created.Id){
          addLog(terminal,'ok',`  → criado! ID Ploomes: ${created.Id}`);
          stats.ok++;
          _vtexResultLog.push(`ok:${c.nome} (${c.doc}) → ID ${created.Id}`);
        } else {
          addLog(terminal,'warn',`  → criado, mas sem ID retornado`);
          stats.ok++;
          _vtexResultLog.push(`ok:${c.nome} (${c.doc})`);
        }
      } catch(e){
        if(sig.aborted) break;
        addLog(terminal,'error',`  → ERRO: ${e.message}`);
        stats.erro++;
        _vtexResultLog.push(`erro:${c.nome} (${c.doc}) — ${e.message}`);
      }
    }

  } catch(e){
    if(!sig.aborted){
      addLog(terminal,'error',`Erro fatal: ${e.message}`);
    }
  }

  finishVtex(terminal, btnStop, btnStart, progress, stats);
}

function finishVtex(terminal, btnStop, btnStart, progress, stats){
  vtexRunning = false;
  if(btnStop)  btnStop.style.display  = 'none';
  if(btnStart) btnStart.style.display = 'inline-flex';
  if(progress) progress.classList.remove('show');

  addLog(terminal,'dim','━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  addLog(terminal,'ok', `Concluído · ✓ ${stats.ok} criado(s)  ⚠ ${stats.dup} duplicado(s)  ✗ ${stats.erro} erro(s)`);

  // Salva no histórico
  saveHistoryEntry({
    date:   new Date().toISOString(),
    type:   'vtex',
    ok:     stats.ok,
    dups:   stats.dup,
    erros:  stats.erro,
    total:  stats.total,
    detail: _vtexResultLog
  });
  saveHistory(importHistory);
  renderHistory();

  showToast(`VTEX concluído · ${stats.ok} criado(s), ${stats.dup} já existiam`, stats.erro ? 'error' : 'success');
}

function stopVtexImport(){
  if(vtexController) vtexController.abort();
  vtexRunning = false;
  showToast('Importação VTEX cancelada.','');
}

// ── Popup de escolha Shopee vs VTEX ──
function openSourceModal(){
  const isSP = CONFIG.STORE === 'sp';
  const vtexOpt = document.getElementById('vtexSourceOption');
  const mlOpt   = document.getElementById('clientsMlSourceOption');
  if (vtexOpt) vtexOpt.style.display = isSP ? '' : 'none';
  if (mlOpt)   mlOpt.style.display   = isSP ? '' : 'none';
  document.getElementById('sourceModal').classList.add('open');
}

function closeSourceModal(){
  document.getElementById('sourceModal').classList.remove('open');
}

function chooseSource(source){
  closeSourceModal();
  if (source === 'shopee') {
    clientsImportSource = 'shopee';
    selectImportType('clientes');
    updateClientsSectionLabel();
  } else if (source === 'mercadolivre') {
    if (CONFIG.STORE !== 'sp') {
      showToast('Mercado Livre disponível apenas para São Paulo (SP).', 'error');
      return;
    }
    clientsImportSource = 'mercadolivre';
    selectImportType('clientes');
    updateClientsSectionLabel();
  } else if (source === 'vtex') {
    selectImportType('vtex');
  }
}

// ══════════════════════════════════════════════════
//  Modal de fonte — Pedidos (Shopee vs VTEX)
// ══════════════════════════════════════════════════
function openOrdersSourceModal() {
  const modal = document.getElementById('ordersSourceModal');
  if (!modal) return;

  const isSP = CONFIG.STORE === 'sp';
  const vtexOpt = document.getElementById('ordersVtexSourceOption');
  const mlOpt   = document.getElementById('ordersMlSourceOption');
  if (vtexOpt) vtexOpt.style.display = isSP ? '' : 'none';
  if (mlOpt)   mlOpt.style.display   = isSP ? '' : 'none';

  // Atualiza label da data de corte dinamicamente
  const label = document.getElementById('ordersVtexCutoffLabel');
  if (label) label.textContent = VTEX_CONFIG.ORDERS_CUTOFF_DISPLAY || VTEX_CONFIG.CUTOFF_DISPLAY;

  modal.classList.add('open');
}

function closeOrdersSourceModal() {
  const modal = document.getElementById('ordersSourceModal');
  if (modal) modal.classList.remove('open');
}

function chooseOrdersSource(source) {
  closeOrdersSourceModal();
  if (source === 'shopee') {
    ordersImportSource = 'shopee';
    selectImportType('pedidos');
    updateOrdersPedidosSectionLabel();
  } else if (source === 'mercadolivre') {
    if (CONFIG.STORE !== 'sp') {
      showToast('Mercado Livre disponível apenas para São Paulo (SP).', 'error');
      return;
    }
    ordersImportSource = 'mercadolivre';
    selectImportType('pedidos');
    updateOrdersPedidosSectionLabel();
  } else if (source === 'vtex') {
    ordersImportSource = 'vtex';
    selectImportType('pedidos');
    updateOrdersPedidosSectionLabel();
    setTimeout(() => startVtexOrdersLoad(), 150);
  }
}
