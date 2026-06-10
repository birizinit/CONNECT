// ══════════════════════════════════════════════════
//  ui.js — theme toggle, tour, sidebar nav, tab switching, modal helpers
// ══════════════════════════════════════════════════

// ── Theme ──
function toggleTheme(){
  const html = document.documentElement;
  const dark  = html.getAttribute('data-theme') === 'dark';
  html.setAttribute('data-theme', dark ? 'light' : 'dark');
  document.getElementById('ico-dark').style.display  = dark ? 'none' : '';
  document.getElementById('ico-light').style.display = dark ? '' : 'none';
  localStorage.setItem('connect_theme', dark ? 'light' : 'dark');
}

(function(){
  const saved = localStorage.getItem('connect_theme');
  if(saved) document.documentElement.setAttribute('data-theme', saved);
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const d = document.getElementById('ico-dark');
  const l = document.getElementById('ico-light');
  if(d) d.style.display = dark ? '' : 'none';
  if(l) l.style.display = dark ? 'none' : '';
})();

// ── Tab switch ──
const TAB_TITLES = { import:'Importações', update:'Atualização em Massa', logs:'Histórico', dashboard:'Dashboard', busca:'Buscar Contato' };
const TAB_SUBS   = { import:'Shopee → Ploomes CRM', update:'Editar campos de vários contatos de uma vez', logs:'Últimas execuções', dashboard:'Métricas e visão geral das operações', busca:'Consulte e edite contatos no Ploomes CRM' };

function switchTab(t){
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
  document.getElementById('tab-' + t).classList.add('active');
  document.getElementById('nav-' + t).classList.add('active');
  const storeTag = {rj:' · RJ', ba:' · BA', sp:' · SP'}[CONFIG.STORE] || '';
  document.getElementById('topbar-title').textContent = TAB_TITLES[t] + (t === 'import' ? storeTag : '');
  document.getElementById('topbar-sub').textContent   = TAB_SUBS[t];
  if(t === 'logs')       renderHistory();
  if(t === 'dashboard')  renderDashboard();
  if(t === 'busca')      setTimeout(() => { const i = document.getElementById('buscaInput'); if(i) i.focus(); }, 100);
}

// ── Import hub ──
let _currentSection = null;

function selectImportType(type){
  document.querySelectorAll('.itype-card').forEach(c => c.classList.remove('sel'));
  const secs = ['clientes','pedidos','enderecos','vtex'];
  secs.forEach(s => { const el = document.getElementById('section-' + s); if(el) el.style.display = 'none'; });
  document.getElementById('importHub').style.display = 'none';

  // Para vtex, destaca o card de clientes como ativo
  const cardKey = type === 'vtex' ? 'clientes' : type;
  const card = document.getElementById('itype-' + cardKey);
  if(card) card.classList.add('sel');
  const sec = document.getElementById('section-' + type);
  if(sec) sec.style.display = 'block';
  _currentSection = type;
}

function resetImportHub(){
  if (typeof ordersImportSource !== 'undefined') ordersImportSource = 'shopee';
  if (typeof clientsImportSource !== 'undefined') clientsImportSource = 'shopee';
  document.getElementById('importHub').style.display = 'block';
  ['clientes','pedidos','enderecos','vtex'].forEach(s => {
    const el = document.getElementById('section-' + s);
    if(el) el.style.display = 'none';
  });
  document.querySelectorAll('.itype-card').forEach(c => c.classList.remove('sel'));
  _currentSection = null;
}

// ── Modal: Clientes ──
function openConfirmModal(){
  const sem_cpf=parsedClients.filter(c=>!(c.register||c.cpf||c.cnpj)).length;
  const cpf_inv=parsedClients.filter(c=>{ const d=c.register||c.cpf||''; return d.length===11&&!validarCPF(d); }).length;
  const total=parsedClients.length;
  document.getElementById('modalSummary').textContent=total+' cliente(s) serão importados. '+(total-sem_cpf)+' com CPF, '+sem_cpf+' sem CPF'+(cpf_inv>0?', '+cpf_inv+' CPF inválido':'')+'. Revise e confirme.';
  document.getElementById('modalStats').innerHTML=`
    <div class="modal-stat green"><div class="modal-stat-label">Registros</div><div class="modal-stat-value">${total}</div></div>
    <div class="modal-stat green"><div class="modal-stat-label">Com CPF</div><div class="modal-stat-value">${total-sem_cpf}</div></div>
    <div class="modal-stat warn"><div class="modal-stat-label">Sem CPF</div><div class="modal-stat-value">${sem_cpf}</div></div>
    <div class="modal-stat ${cpf_inv>0?'warn':''}"><div class="modal-stat-label">CPF inválido</div><div class="modal-stat-value">${cpf_inv}</div></div>
  `;
  const isLarge = total > 100;
  const wrap=document.getElementById('confirmInputWrap');
  const btnStart=document.getElementById('modalBtnStart');
  if(isLarge){ wrap.style.display='block'; btnStart.disabled=true; document.getElementById('confirmTextInput').value=''; }
  else { wrap.style.display='none'; btnStart.disabled=false; }
  document.getElementById('confirmModal').classList.add('open');
  document.body.addEventListener('keydown',modalKeydown);
  setTimeout(()=>{ if(!isLarge) document.getElementById('modalBtnStart').focus(); },100);
}

function closeConfirmModal(){
  document.getElementById('confirmModal').classList.remove('open');
  document.body.removeEventListener('keydown',modalKeydown);
}

function modalKeydown(e){
  if(e.key==='Escape') closeConfirmModal();
  if(e.key!=='Tab') return;
  const modal=document.getElementById('confirmModal');
  if(!modal.classList.contains('open')) return;
  const focusable=modal.querySelectorAll('button:not([disabled])');
  const first=focusable[0],last=focusable[focusable.length-1];
  if(e.shiftKey){ if(document.activeElement===first){ e.preventDefault(); last.focus(); } }
  else          { if(document.activeElement===last){  e.preventDefault(); first.focus(); } }
}

// ── Modal: Pedidos ──
function openOrdersConfirmModal(){
  if(!ordersSelected.size) return;
  const pids  = [...ordersSelected];
  let totalItens=0, totalVal=0, totalDesp=0, warns=0;
  pids.forEach(pid=>{
    const itens = ordersGroups[pid]||[];
    itens.forEach(it=>{ totalItens++; totalVal+=it.qtd*it.valorUnit; totalDesp+=orderItemDespesaComercial(it); });
    const r = ordersValResults[pid];
    if(r && r.status==='warn') warns++;
  });
  document.getElementById('ordersModalSummary').textContent=
    `${pids.length} pedido(s) selecionado(s) com ${totalItens} item(ns) serão enviados ao Ploomes.`+(warns>0?` ${warns} pedido(s) com avisos.`:'');
  document.getElementById('ordersModalStats').innerHTML=`
    <div class="modal-stat green"><div class="modal-stat-label">Pedidos</div><div class="modal-stat-value">${pids.length}</div></div>
    <div class="modal-stat green"><div class="modal-stat-label">Itens</div><div class="modal-stat-value">${totalItens}</div></div>
    <div class="modal-stat green"><div class="modal-stat-label">Total</div><div class="modal-stat-value">R$ ${totalVal.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}</div></div>
    <div class="modal-stat warn"><div class="modal-stat-label">Despesas</div><div class="modal-stat-value">R$ ${totalDesp.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})}</div></div>
  `;
  const isLarge = pids.length > 100;
  const wrap=document.getElementById('ordersConfirmInputWrap');
  const btnStart=document.getElementById('ordersModalBtnStart');
  if(isLarge){ wrap.style.display='block'; btnStart.disabled=true; document.getElementById('ordersConfirmTextInput').value=''; }
  else { wrap.style.display='none'; btnStart.disabled=false; }
  document.getElementById('ordersConfirmModal').classList.add('open');
  setTimeout(()=>{ if(!isLarge) document.getElementById('ordersModalBtnStart').focus(); },100);
}

function closeOrdersConfirmModal(){
  document.getElementById('ordersConfirmModal').classList.remove('open');
}

// ── Modal: Novidades / o que mudou ──
function openUpdateNews(){ document.getElementById('updateNewsModal').classList.add('open'); }
function closeUpdateNews(){ document.getElementById('updateNewsModal').classList.remove('open'); }

// ── Modal: Referência de campos ──
function openFieldRef(){ document.getElementById('fieldRefModal').classList.add('open'); }
function closeFieldRef(){ document.getElementById('fieldRefModal').classList.remove('open'); }
function frefTab(which){
  const isCli = which === 'cliente';
  document.getElementById('frefTabCliente').classList.toggle('active', isCli);
  document.getElementById('frefTabPedido').classList.toggle('active', !isCli);
  document.getElementById('frefPanelCliente').classList.toggle('active', isCli);
  document.getElementById('frefPanelPedido').classList.toggle('active', !isCli);
}

// ── Tour ──
var currentTourStep = 0, tourActive = false;
var TOUR_STEPS = [
  { tab:'import', target:'nav-import', title:'Bem-vindo ao CONNECT',
    body:'Este é o painel de integração com o Ploomes CRM. Use o <b>menu lateral</b> para alternar entre Importações, Atualização, Busca, Dashboard e Histórico. Vou te mostrar <b>de onde sai cada campo</b> que enviamos ao CRM.' },

  { tab:'import', target:'itype-clientes', title:'Cadastro do Cliente — de onde vem cada campo',
    body:'Ao importar <b>Clientes</b>, cada contato é montado assim:<br>'+
         '<span class="tour-f">Nome</span> coluna “Nome do destinatário”.<br>'+
         '<span class="tour-f">CPF/CNPJ</span> coluna “CPF do Comprador” (11 díg. = PF · 14 = PJ).<br>'+
         '<span class="tour-f">Endereço</span> “Endereço de entrega” dividido em rua · número · complemento.<br>'+
         '<span class="tour-f">Cidade</span> buscada na API Ploomes pelo nome + UF.<br>'+
         '<span class="tour-f">E-mail NF-e</span> definido por loja (preenchido só em SP).<br>'+
         '<span class="tour-f">Telefone</span> SP recebe o fixo (11) 4416-6868.' },

  { tab:'import', target:'itype-pedidos', title:'Pedido — de onde vem cada campo',
    body:'Ao importar <b>Pedidos</b>, cada pedido é montado assim:<br>'+
         '<span class="tour-f">Nº do pedido</span> coluna “ID do pedido”.<br>'+
         '<span class="tour-f">Cliente</span> localizado pelo CPF/CNPJ do comprador.<br>'+
         '<span class="tour-f">Produtos</span> casados por SKU principal → SKU ref → nome.<br>'+
         '<span class="tour-f">Preço unit.</span> já com o <b>IPI deduzido</b> pelo código do produto.<br>'+
         '<span class="tour-f">Despesas comerciais</span> comissão líquida + serviço líquido.<br>'+
         '<span class="tour-f">Desconto</span> cupons + descontos + ajuste PIX + moedas.<br>'+
         '<span class="tour-f">Empresa / Local</span> definidos pela loja (RJ/BA/SP); <span class="tour-f">Owner / Tipo neg.</span> pela origem (Shopee/ML/VTEX).' },

  { tab:'import', target:'dryRunToggle', title:'Dry Run — simule sem risco',
    body:'Ligue o <b>Dry Run</b> para validar CPF, duplicatas, produtos e contatos <b>sem criar nada</b> no CRM. O log mostra exatamente o que <i>seria</i> criado. Ideal para conferir antes de valer.' },

  { tab:'update', target:'tagWrap', title:'Atualização em Massa',
    body:'Cole vários CPFs/CNPJs, escolha os campos (telefone, e-mail NF-e, responsável, endereço, IE, status) e atualize todos de uma vez.' },

  { tab:'busca', target:'nav-busca', title:'Buscar Contato',
    body:'Consulte um contato por CPF, CNPJ ou nome e edite direto no Ploomes, sem sair daqui.' },

  { tab:'logs', target:'nav-logs', title:'Histórico por loja',
    body:'Toda execução fica registrada (na nuvem, separada por loja) com totais e detalhes — clique para expandir e ver erro a erro.' },

  { tab:'import', target:'btnFieldRef', title:'Dúvida sobre um campo?',
    body:'Sempre que alguém perguntar “de onde sai esse campo?”, abra <b>Campos</b> no topo: tem a lista completa de cada campo do cliente e do pedido com sua origem. Bom tour! 🎉' }
];

function startTour(){
  tourActive=true; currentTourStep=0;
  const ov=document.getElementById('tourOverlay');
  ov.style.display=''; ov.classList.add('active');
  showTourStep(0);
}

function showTourStep(i){
  if(i<0||i>=TOUR_STEPS.length){ skipTour(); return; }
  currentTourStep=i;
  var step=TOUR_STEPS[i];
  switchTab(step.tab);
  if(step.tab==='import') resetImportHub();
  var targetEl=document.getElementById(step.target);
  if(!targetEl){ tourNext(); return; }
  requestAnimationFrame(function(){
    document.getElementById('tourTooltipTitle').innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--brand)"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg> '+step.title;
    document.getElementById('tourTooltipBody').innerHTML=step.body;
    document.getElementById('tourProgress').textContent=(i+1)+' / '+TOUR_STEPS.length;
    document.getElementById('tourPrev').style.display=i>0?'inline-flex':'none';
    var nb=document.getElementById('tourNext'); nb.textContent=i===TOUR_STEPS.length-1?'Concluir':'Próximo'; nb.onclick=i===TOUR_STEPS.length-1?skipTour:tourNext;
    requestAnimationFrame(function(){ positionTourSpotlight(targetEl); positionTourTooltip(targetEl); });
  });
}

function positionTourSpotlight(el){
  var r=el.getBoundingClientRect(),p=7,s=document.getElementById('tourSpotlight');
  s.style.left=(r.left-p)+'px';s.style.top=(r.top-p)+'px';s.style.width=(r.width+p*2)+'px';s.style.height=(r.height+p*2)+'px';
}

function positionTourTooltip(el){
  var r=el.getBoundingClientRect(),t=document.getElementById('tourTooltip'),g=16,tr=t.getBoundingClientRect(),sb=window.innerHeight-r.bottom,sa=r.top,left=Math.max(12,Math.min(r.left,window.innerWidth-tr.width-12)),top=sb>=tr.height+g||sb>=sa?r.bottom+g:r.top-tr.height-g;
  t.style.left=left+'px';t.style.top=top+'px';
}

function tourNext(){ showTourStep(currentTourStep+1); }
function tourPrev(){ showTourStep(currentTourStep-1); }
function tourOverlayClick(e){ if(e.target.id==='tourOverlay') tourNext(); }

function skipTour(){
  tourActive=false;
  const overlay = document.getElementById('tourOverlay');
  overlay.classList.remove('active');
  overlay.style.display = 'none';
  switchTab('import');
  resetImportHub();
}
