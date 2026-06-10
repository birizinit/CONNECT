// ══════════════════════════════════════════════════
//  app.js v11
// ══════════════════════════════════════════════════

// ── requestStore — chamada pelos botões da welcome screen ──
function requestStore(store) {
  const hash = (typeof AUTH_HASHES !== 'undefined' ? AUTH_HASHES[store] : '') || '';
  if (!hash) { enterApp(store); return; }
  if (typeof authCheck === 'function' && authCheck(store)) { enterApp(store); return; }
  if (typeof showPasswordModal === 'function') showPasswordModal(store);
  else enterApp(store);
}

// ── selectStore — chamada pelo auth.js após senha ok ──
function selectStore(store) { enterApp(store); }

// ── enterApp ──
function enterApp(store) {
  CONFIG.STORE = store;
  document.getElementById('welcomeScreen').classList.add('hidden');

  const names = { rj: 'Rio de Janeiro', ba: 'Bahia', sp: 'São Paulo' };
  const tags  = { rj: ' · RJ', ba: ' · BA', sp: ' · SP' };
  document.getElementById('sbStoreName').textContent    = names[store];
  document.getElementById('sbStore').classList.add('visible');
  document.getElementById('topbar-title').textContent   = 'Importações' + tags[store];
  document.getElementById('topbar-sub').textContent     = 'Shopee → Ploomes CRM — ' + names[store];

  const isSP = store === 'sp';
  document.querySelectorAll('.sp-only').forEach(el => {
    if (el.id === 'input-phone') { el.style.removeProperty('display'); return; }
    el.style.display = isSP ? '' : 'none';
  });
  if (!isSP) document.getElementById('input-phone').style.display = 'none';

  const emailNfe = getEmailNfe();
  const valEmailInput = document.getElementById('val-email_nfe');
  if (valEmailInput) valEmailInput.value = emailNfe;
  const nfeProp = CONFIG.OTHER_PROPERTIES.find(p => p.FieldKey === 'contact_F6467359-4F52-46F5-A4A2-1061DA69FCE0');
  if (nfeProp) nfeProp.StringValue = emailNfe || null;

  const pev = document.getElementById('pipeline-email-val');
  if (pev) {
    pev.textContent     = isSP ? 'via OtherProperties · 5 destinatários NF-e' : 'email_nfe não enviado nesta loja';
    pev.style.color     = isSP ? '' : 'var(--text3)';
    pev.style.fontStyle = isSP ? '' : 'italic';
  }

  loadHistory().then(h => { importHistory = h || []; renderHistory(); });

  // Abre vídeo de boas-vindas
  showWelcomeVideo();
}

function changeStore() {
  if (typeof clearAuthSession === 'function') clearAuthSession();
  document.getElementById('welcomeScreen').classList.remove('hidden');
}

// ══════════════════════════════════════════════════
//  Vídeo de boas-vindas
// ══════════════════════════════════════════════════
function showWelcomeVideo() {
  const overlay = document.getElementById('welcomeVideoOverlay');
  const video   = document.getElementById('welcomeVideo');
  if (!overlay || !video) { setTimeout(() => startTour(), 400); return; }

  // Usa display direto — não depende de CSS class
  overlay.style.display = 'flex';
  video.currentTime = 0;
  video.play().catch(() => {});
  video.onended = closeWelcomeVideo;
}

function closeWelcomeVideo() {
  const overlay = document.getElementById('welcomeVideoOverlay');
  const video   = document.getElementById('welcomeVideo');
  if (overlay) overlay.style.display = 'none';
  if (video)   { video.pause(); video.currentTime = 0; }
  setTimeout(() => startTour(), 400);
}

// ── Dry Run ──
var DRY_RUN = false;
function toggleDryRun(checkbox) {
  DRY_RUN = checkbox.checked;
  const badge = document.getElementById('dryRunBadge');
  if (badge) badge.style.display = DRY_RUN ? 'inline-flex' : 'none';
  showToast(DRY_RUN
    ? 'Dry Run ativado — nada será criado no CRM, só simulação.'
    : 'Dry Run desativado — importação real.', DRY_RUN ? 'warn' : 'success');
}

// ── Painel de configuração de IDs ──
function openConfigPanel() {
  const panel = document.getElementById('configPanel');
  const bg    = document.getElementById('configPanelBg');
  if (!panel) return;
  // Preenche campos com valores atuais
  document.getElementById('cfgOwner').value          = CONFIG.OWNER_ID || '';
  document.getElementById('cfgTemplate').value       = ORDERS_CONFIG.TEMPLATE_ID || '';
  document.getElementById('cfgTransportadora').value = ORDERS_CONFIG.FIXED_VALUES.TRANSPORTADORA || '';
  document.getElementById('cfgCentroRes').value      = ORDERS_CONFIG.FIXED_VALUES.CENTRO_RESULTADO || '';
  document.getElementById('cfgNatureza').value       = ORDERS_CONFIG.FIXED_VALUES.NATUREZA || '';
  document.getElementById('cfgTopPedido').value      = ORDERS_CONFIG.FIXED_VALUES.TOP_PEDIDO || '';
  // Abre via style direto
  panel.style.transform = 'translateX(0)';
  if (bg) bg.style.display = 'block';
}

function closeConfigPanel() {
  const panel = document.getElementById('configPanel');
  const bg    = document.getElementById('configPanelBg');
  if (panel) panel.style.transform = 'translateX(100%)';
  if (bg)    bg.style.display = 'none';
}

function saveConfigPanel() {
  const int = (id, fallback) => parseInt(document.getElementById(id)?.value) || fallback;
  CONFIG.OWNER_ID                             = int('cfgOwner',          CONFIG.OWNER_ID);
  ORDERS_CONFIG.TEMPLATE_ID                   = int('cfgTemplate',       ORDERS_CONFIG.TEMPLATE_ID);
  ORDERS_CONFIG.FIXED_VALUES.TRANSPORTADORA   = int('cfgTransportadora', ORDERS_CONFIG.FIXED_VALUES.TRANSPORTADORA);
  ORDERS_CONFIG.FIXED_VALUES.CENTRO_RESULTADO = int('cfgCentroRes',      ORDERS_CONFIG.FIXED_VALUES.CENTRO_RESULTADO);
  ORDERS_CONFIG.FIXED_VALUES.NATUREZA         = int('cfgNatureza',       ORDERS_CONFIG.FIXED_VALUES.NATUREZA);
  ORDERS_CONFIG.FIXED_VALUES.TOP_PEDIDO       = int('cfgTopPedido',      ORDERS_CONFIG.FIXED_VALUES.TOP_PEDIDO);
  try {
    sessionStorage.setItem('connect_runtime_config', JSON.stringify({
      OWNER_ID: CONFIG.OWNER_ID,
      TEMPLATE_ID: ORDERS_CONFIG.TEMPLATE_ID,
      FIXED_VALUES: ORDERS_CONFIG.FIXED_VALUES,
    }));
  } catch {}
  closeConfigPanel();
  showToast('Configurações salvas para esta sessão.', 'success');
}

// ── DOMContentLoaded ──
document.addEventListener('DOMContentLoaded', function () {
  importHistory = [];
  renderHistory();

  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const vid = document.getElementById('welcomeVideoOverlay');
    if (vid && vid.style.display === 'flex') { closeWelcomeVideo(); return; }
    if (document.getElementById('ordersConfirmModal')?.classList.contains('open')) closeOrdersConfirmModal();
    if (document.getElementById('confirmModal')?.classList.contains('open'))       closeConfirmModal();
    if (document.getElementById('authPromptOverlay'))                              cancelAuthPassword();
    const panel = document.getElementById('configPanel');
    if (panel && panel.style.transform === 'translateX(0px)' || panel?.style.transform === 'translateX(0)') closeConfigPanel();
  });
});
// ── Pre-validation (orders) ──
async function runPreValidation(groups){
  if(valRunning) return;
  valRunning = true;
  valController = new AbortController();
  const sig = valController.signal;

  const pids = Object.keys(groups);
  ordersValResults = {};
  ordersSelected   = new Set(pids);

  const progressWrap = document.getElementById('valProgressWrap');
  const progressFill = document.getElementById('valProgressFill');
  const progressLbl  = document.getElementById('valProgressLabel');
  progressWrap.classList.add('show');

  renderValTable(groups);
  updateValStats(groups);
  updateValSelInfo();

  for(let i=0; i<pids.length; i++){
    if(sig.aborted) break;
    const pid   = pids[i];
    const itens = groups[pid];
    const pct   = Math.round(((i+1)/pids.length)*100);
    progressFill.style.width = pct+'%';
    progressLbl.textContent  = `Validando ${i+1}/${pids.length}: pedido ${pid}…`;

    const result = { status:'ok', issues:[], warns:[], contactId:null, productIds:{} };

    const cpf = itens[0].cpf;
    if(!cpf){
      result.issues.push('CPF ausente');
    } else {
      try {
        let cached = _contactCache[cpf];
        if(cached === undefined){
          const res = await ordersApiGet('Contacts',{'$filter':`Register eq '${cpf}'`,'$top':'1','$select':'Id,Name','$expand':'OtherProperties'});
          await sleep(60);
          const items = res.value||[];
          if(items.length){
            const contact = items[0];
            const alqProp = (contact.OtherProperties||[]).find(p=>p.FieldKey===ALIQUOTA_DEST_KEY);
            cached = {id: contact.Id, aliquotaDest: alqProp ? (alqProp.DecimalValue||0) : 0};
          } else {
            cached = {id:null, aliquotaDest:0};
          }
          _contactCache[cpf] = cached;
        }
        if(cached.id) result.contactId = cached.id;
        else          result.issues.push(`Contato não encontrado (CPF ${cpf})`);
      } catch(e){
        if(sig.aborted) break;
        result.issues.push(`Erro ao buscar contato: ${e.message}`);
      }
    }

    if(!sig.aborted){
      try {
        const _ocfg = typeof getOrdersRuntimeConfig === 'function' ? getOrdersRuntimeConfig() : ORDERS_CONFIG;
        const pidDup = typeof normalizeNumPedido === 'function' ? normalizeNumPedido(pid) : pid;
        // Qualifica por Owner para o mesmo nº de pedido em marketplaces diferentes
        // (Shopee/ML/VTEX têm Owners distintos) não colidir como falsa duplicata.
        const dupOwner = _ocfg.OWNER_ID;
        const dupFilter = "OtherProperties/any(p: p/FieldKey eq '" + _ocfg.FIELD_KEYS.NUMERO_PEDIDO + "' and p/StringValue eq '" + String(pidDup).replace(/'/g,"''") + "')" + (dupOwner ? " and OwnerId eq " + dupOwner : "");
        const dupRes = await ordersApiGet("Orders",{"$filter":dupFilter,"$select":"Id","$top":"1"});
        await sleep(60);
        if((dupRes.value||[]).length > 0){
          result.isDuplicate = true;
          result.issues.push("Pedido já existe no Ploomes (Order ID: " + dupRes.value[0].Id + ")");
        }
      } catch(e){
        if(!sig.aborted) result.warns.push("Não foi possível checar duplicata: " + e.message);
      }
    }

    const qtdZero    = itens.filter(it=>it.qtd<=0);
    const precoZero  = itens.filter(it=>it.valorUnit<=0);
    if(qtdZero.length)   result.warns.push(`${qtdZero.length} item(ns) com quantidade zero`);
    if(precoZero.length) result.warns.push(`${precoZero.length} item(ns) com preço zero`);

    for(const item of itens){
      if(sig.aborted) break;
      const key = item.skuPrin||item.skuRef||item.nome||'?';
      if(result.productIds[key] !== undefined) continue;
      try {
        const pid2 = await getProductId(item, null);
        await sleep(60);
        result.productIds[key] = pid2;
        if(!pid2) result.issues.push(`Produto não encontrado: ${key.slice(0,40)}`);
        else {
          // Item 5: alerta (não bloqueia) quando o produto não tem código IPI válido —
          // nesse caso o preço vai ao ERP sem dedução de IPI.
          try {
            await getProductIpiPct(pid2, null);
            await sleep(40);
            if(_ipiHasCode[pid2] === false) result.warns.push(`Sem código IPI (preço sem dedução): ${key.slice(0,32)}`);
          } catch(_){}
        }
      } catch(e){
        if(sig.aborted) break;
        result.issues.push(`Erro produto "${key.slice(0,30)}": ${e.message}`);
      }
    }

    if(result.issues.length > 0)       result.status = 'err';
    else if(result.warns.length > 0)   result.status = 'warn';
    else                               result.status = 'ok';

    if(result.status === 'err') ordersSelected.delete(pid);

    ordersValResults[pid] = result;
    updateValRow(pid, itens, result);
    updateValStats(groups);
    updateValSelInfo();
  }

  progressWrap.classList.remove('show');
  valRunning = false;
  valController = null;

  updateValStats(groups);
  applyValFilters();
  updateValSelInfo();
  updateImportBtn();

  const nOk   = Object.values(ordersValResults).filter(r=>r.status==='ok').length;
  const nWarn = Object.values(ordersValResults).filter(r=>r.status==='warn').length;
  const nErr  = Object.values(ordersValResults).filter(r=>r.status==='err').length;
  showToast(`Validação: ${nOk} ok · ${nWarn} avisos · ${nErr} erros`, nErr>0?'error':'success');
}

// ── Val table rendering ──
function renderValTable(groups){
  const tbody = document.getElementById('ordersValBody');
  const pids  = Object.keys(groups);
  tbody.innerHTML = pids.map(pid => {
    const itens = groups[pid];
    const total = itens.reduce((s,it)=>s+it.qtd*it.valorUnit,0);
    const desp  = itens.reduce((s,it)=>s+orderItemDespesaComercial(it),0);
    const cpf   = itens[0].cpf || '';
    return `<tr class="vrow selected" data-pid="${esc(pid)}" data-cpf="${esc(cpf)}" data-status="pend" onclick="toggleRowSelect(this)">
      <td><span class="vcheck checked" id="vchk-${esc(pid)}"></span></td>
      <td><span style="font-family:'DM Mono',monospace;font-size:11.5px;font-weight:600;color:var(--text)">${esc(pid)}</span></td>
      <td><span style="font-family:'DM Mono',monospace;font-size:11px;color:var(--text-muted)">${cpf||'—'}</span></td>
      <td id="vstatus-${esc(pid)}"><span class="vstatus vstatus-pend">⏳ validando</span></td>
      <td style="font-family:'DM Mono',monospace;text-align:center">${itens.length}</td>
      <td style="font-family:'DM Mono',monospace;font-size:11.5px;color:var(--green-mid)">R$ ${total.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}</td>
      <td style="font-family:'DM Mono',monospace;font-size:11.5px;color:var(--warn)">R$ ${desp.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}</td>
      <td id="vdetails-${esc(pid)}"><span style="color:var(--text-muted);font-size:11px;font-family:'DM Mono',monospace">—</span></td>
    </tr>`;
  }).join('');
}

function updateValRow(pid, itens, result){
  const tr      = document.querySelector(`tr.vrow[data-pid="${CSS.escape(pid)}"]`);
  const statusEl= document.getElementById('vstatus-'+pid);
  const detailEl= document.getElementById('vdetails-'+pid);
  if(!tr||!statusEl) return;
  tr.dataset.status = result.status;
  const statusMap = {
    ok:   '<span class="vstatus vstatus-ok">✓ OK</span>',
    warn: '<span class="vstatus vstatus-warn">⚠ Aviso</span>',
    err:  '<span class="vstatus vstatus-err">✗ Erro</span>',
  };
  statusEl.innerHTML = statusMap[result.status] || '';
  let detailHtml = '';
  if(result.issues.length){ detailHtml += result.issues.map(i=>`<div class="val-issues">✗ ${esc(i)}</div>`).join(''); }
  if(result.warns.length){ detailHtml += result.warns.map(w=>`<div class="val-warn-txt">⚠ ${esc(w)}</div>`).join(''); }
  if(result.contactId && !result.issues.some(i=>i.includes('Contato'))){
    detailHtml += `<div style="font-size:10.5px;color:var(--text-muted);font-family:'DM Mono',monospace">ContactId: ${result.contactId}</div>`;
  }
  detailEl.innerHTML = detailHtml || '<span style="color:var(--text-muted);font-size:10.5px;font-family:DM Mono,monospace">Tudo certo</span>';
  if(result.status === 'err'){
    tr.classList.remove('selected');
    tr.classList.add('row-blocked');
    const chk = document.getElementById('vchk-'+pid);
    if(chk){ chk.classList.remove('checked'); chk.classList.add('blocked'); }
    ordersSelected.delete(pid);
  }
  applyValFilters();
}

function toggleRowSelect(tr){
  const pid    = tr.dataset.pid;
  const result = ordersValResults[pid];
  if(result && result.status === 'err') return;
  if(tr.classList.contains('selected')){
    tr.classList.remove('selected');
    ordersSelected.delete(pid);
    const chk = document.getElementById('vchk-'+pid);
    if(chk) chk.classList.remove('checked');
  } else {
    tr.classList.add('selected');
    ordersSelected.add(pid);
    const chk = document.getElementById('vchk-'+pid);
    if(chk) chk.classList.add('checked');
  }
  updateValSelInfo();
  updateImportBtn();
  updateSelectAllIndicator();
}

function toggleSelectAll(){
  const allSelectable = [...document.querySelectorAll('tr.vrow:not(.row-blocked)')];
  const allSelected   = allSelectable.every(tr=>tr.classList.contains('selected'));
  allSelectable.forEach(tr=>{
    const pid = tr.dataset.pid;
    if(allSelected){
      tr.classList.remove('selected');
      ordersSelected.delete(pid);
      const chk = document.getElementById('vchk-'+pid);
      if(chk) chk.classList.remove('checked');
    } else {
      tr.classList.add('selected');
      ordersSelected.add(pid);
      const chk = document.getElementById('vchk-'+pid);
      if(chk) chk.classList.add('checked');
    }
  });
  updateValSelInfo();
  updateImportBtn();
  updateSelectAllIndicator();
}

function updateSelectAllIndicator(){
  const allSelectable = [...document.querySelectorAll('tr.vrow:not(.row-blocked)')];
  const allSelected   = allSelectable.length > 0 && allSelectable.every(tr=>tr.classList.contains('selected'));
  const checkEl = document.getElementById('selectAllCheck');
  const labelEl = document.getElementById('selectAllLabel');
  if(checkEl){ if(allSelected) checkEl.classList.add('checked'); else checkEl.classList.remove('checked'); }
  if(labelEl) labelEl.textContent = allSelected ? 'Desmarcar todos' : 'Selecionar todos';
}

function setValFilter(f){
  valFilter = f;
  ['All','Ok','Warn','Err'].forEach(x=>{
    const btn = document.getElementById('vf'+x);
    if(!btn) return;
    btn.className = 'val-filter-btn';
    if(x.toLowerCase()===f||(f==='all'&&x==='All')) btn.classList.add('active-'+f);
  });
  applyValFilters();
}

function applyValFilters(){
  const search  = (document.getElementById('valSearch')||{value:''}).value.toLowerCase();
  const rows    = document.querySelectorAll('tr.vrow');
  rows.forEach(tr=>{
    const pid    = tr.dataset.pid.toLowerCase();
    const cpf    = (tr.dataset.cpf||'').toLowerCase();
    const status = tr.dataset.status || 'pend';
    const matchSearch = !search || pid.includes(search) || cpf.includes(search);
    const matchFilter = valFilter==='all' || status===valFilter || (valFilter==='ok'&&status==='pend');
    tr.classList.toggle('hidden-row', !(matchSearch && matchFilter));
  });
}

function updateValStats(groups){
  const pids  = Object.keys(groups);
  const total = pids.length;
  let totalItens=0, totalVal=0, totalDesp=0;
  pids.forEach(pid=>{ const itens=groups[pid]; itens.forEach(it=>{ totalItens++; totalVal+=it.qtd*it.valorUnit; totalDesp+=orderItemDespesaComercial(it); }); });

  const nOk   = Object.values(ordersValResults).filter(r=>r.status==='ok').length;
  const nWarn = Object.values(ordersValResults).filter(r=>r.status==='warn').length;
  const nErr  = Object.values(ordersValResults).filter(r=>r.status==='err').length;
  const nPend = total - Object.keys(ordersValResults).length;

  const codEntries = Object.entries(ordersCodVarSummary).sort((a,b)=>b[1]-a[1]);
  const codTop = codEntries.slice(0,12);
  const codResumo = codTop.length
    ? `<div class="stat-card" style="grid-column:1 / -1">
         <div class="stat-label">Resumo codvariante (${codEntries.length} código(s) único(s))</div>
         <div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px;">
           ${codTop.map(([cod,qtd])=>`<span style="padding:4px 8px;border:1px solid var(--line);border-radius:999px;background:var(--bg-soft);font-size:11px;color:var(--text);font-family:'DM Mono',monospace">${esc(cod)}: ${qtd}</span>`).join('')}
         </div>
         ${codEntries.length>codTop.length?`<div style="margin-top:6px;font-size:11px;color:var(--text-muted)">… e mais ${codEntries.length-codTop.length} codvariante(s)</div>`:''}
       </div>`
    : `<div class="stat-card" style="grid-column:1 / -1">
         <div class="stat-label">Resumo codvariante</div>
         <div style="margin-top:6px;font-size:11.5px;color:var(--text-muted)">Nenhum codvariante encontrado na planilha.</div>
       </div>`;

  document.getElementById('ordersPreviewStats').innerHTML=`
    <div class="stat-card"><div class="stat-label">Total</div><div class="stat-value">${total}</div></div>
    <div class="stat-card green"><div class="stat-label">OK</div><div class="stat-value">${nOk}</div></div>
    <div class="stat-card warn"><div class="stat-label">Aviso</div><div class="stat-value">${nWarn}</div></div>
    <div class="stat-card danger"><div class="stat-label">Erro</div><div class="stat-value">${nErr}</div></div>
    ${codResumo}
  `;

  const setCount = (id, n) => { const el=document.getElementById(id); if(el) el.textContent=n; };
  setCount('vfOkCount',   nOk+nWarn+nPend);
  setCount('vfWarnCount', nWarn);
  setCount('vfErrCount',  nErr);
}

function updateValSelInfo(){
  const selCount = document.getElementById('valSelCount');
  const selInfo  = document.getElementById('valSelInfo');
  const n = ordersSelected.size;
  if(selCount) selCount.textContent = n;
  let selVal=0, selItens=0;
  ordersSelected.forEach(pid=>{
    const itens = ordersGroups[pid]||[];
    itens.forEach(it=>{ selVal+=it.qtd*it.valorUnit; selItens++; });
  });
  if(selInfo) selInfo.innerHTML = `<strong>${n}</strong> pedido(s) selecionado(s) · ${selItens} item(ns) · R$ ${selVal.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
  updateSelectAllIndicator();
}

function updateImportBtn(){
  const btn = document.getElementById('btnImportOrders');
  if(btn) btn.disabled = ordersSelected.size === 0;
}