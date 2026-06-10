// ══════════════════════════════════════════════════
//  pedidos.js — parseOrdersFile, pre-validation, import runner for orders
// ══════════════════════════════════════════════════

// ── State ──
var ordersRunning    = false;
var ordersGroups     = {};     // { pid: [items...] }
var ordersController = null;
var ordersValResults = {};     // { pid: { status:'ok'|'warn'|'err', issues:[], warns:[], contactId, productIds } }
var ordersSelected   = new Set();
var ordersCodVarSummary = {};  // { codvariante: quantidade }
var valFilter        = 'all';
var valRunning       = false;
var valController    = null;
var _ordersResultLog = [];     // [{pid,status,msg}]
var ordersImportSource = 'shopee'; // shopee | mercadolivre | vtex (vtex usa API)

// Sankhya / Ploomes — nº pedido aceita no máximo 15 caracteres (ML vem com 16)
const SANKHYA_NUM_PEDIDO_MAX = 15;

function normalizeNumPedido(id) {
  const s = String(id || '').trim();
  if (ordersImportSource === 'mercadolivre' && s.length > SANKHYA_NUM_PEDIDO_MAX) {
    return s.slice(1, 1 + SANKHYA_NUM_PEDIDO_MAX);
  }
  return s;
}

function orderItemDespesaComercial(it) {
  if (ordersImportSource === 'mercadolivre') return it.comissaoLiq || 0;
  return (it.comissaoLiq || 0) + (it.servicoLiq || 0);
}

function orderFreteComercialTotal(itens) {
  if (ordersImportSource !== 'mercadolivre') return 0;
  return Math.round(itens.reduce((s, it) => s + (it.servicoLiq || 0), 0) * 100) / 100;
}

const _productCache  = {};
const _contactCache  = {};
const _ipiCache      = {}; // productId → pct (já dividido por 100, ex: 0.05 para 5%)
const _ipiHasCode    = {}; // productId → bool: produto tinha código IPI válido na tabela?

const ALIQUOTA_DEST_KEY = 'contact_D7BC1941-2E28-4703-BB45-C48F03D5F70B';

// ── Helpers ──
function ordersClean(v){ const s=String(v||'').trim(); return /^(nan|none|undefined|null)$/i.test(s)?'':s; }
function ordersSoDigitos(s){ return String(s||'').replace(/\D/g,''); }
// Documento do comprador: mantém CNPJ (14) inteiro; senão trata como CPF (11).
// Cortar sempre em 11 fazia o pedido PJ nunca casar com o contato cadastrado por CNPJ.
function ordersDoc(s){ const d=ordersSoDigitos(s); return d.length >= 14 ? d.slice(0,14) : d.slice(0,11); }

function getOrdersRuntimeConfig(){
  const profile = ORDERS_SOURCE_PROFILES[ordersImportSource] || ORDERS_SOURCE_PROFILES.shopee;
  return {
    ...ORDERS_CONFIG,
    OWNER_ID: profile.OWNER_ID,
    FIXED_VALUES: {
      ...ORDERS_CONFIG.FIXED_VALUES,
      ...(profile.FIXED_OVERRIDE || {}),
    },
  };
}

function getOrdersSourceLabel(){
  const p = ORDERS_SOURCE_PROFILES[ordersImportSource];
  return p ? p.label : 'Shopee';
}

function updateOrdersPedidosSectionLabel(){
  const sub = document.getElementById('ordersSectionSub');
  if (!sub) return;
  if (ordersImportSource === 'mercadolivre') {
    sub.textContent = 'Mercado Livre → Ploomes CRM · Owner 120000992 · Tipo neg. 384- MERCADO LIVRE';
  } else if (ordersImportSource === 'vtex') {
    sub.textContent = 'VTEX → Ploomes CRM · Owner 40057493 · selecione pedidos na lista';
  } else {
    sub.textContent = 'Shopee → Ploomes CRM';
  }
  const hint = document.getElementById('ordersDropzoneHint');
  if (hint) {
    hint.textContent = ordersImportSource === 'mercadolivre'
      ? 'Relatório de vendas Mercado Livre (.xlsx) — exportação “Vendas BR”'
      : 'Exportação padrão Shopee (.xlsx)';
  }
}

function parseMercadoLivreOrdersFile(buf){
  const wb = XLSX.read(buf, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = mercadoLivreSheetToRows(ws);
  if (!rows.length) throw new Error('Nenhuma linha de venda encontrada na planilha Mercado Livre.');

  const kPedido = mlFirstColKey(rows[0], n => /n\.?\s*º?\s*de\s*venda/.test(n));
  const kCpf    = mlColKey(rows[0], n => n === 'cpf');
  const kSku    = mlColKey(rows[0], n => n === 'sku');
  const kNome   = mlColKey(rows[0], n => /titulo do anuncio/.test(n));
  const kQtd    = mlFirstColKey(rows[0], n => n === 'unidades');
  const kPreco  = mlColKey(rows[0], n => /preco unitario de venda do anuncio/.test(n));
  const kReceita = mlColKey(rows[0], n => /receita por produtos/.test(n));
  const kTarVenda = mlColKey(rows[0], n => /tarifa de venda e impostos/.test(n));
  const kTarEnvio = mlColKey(rows[0], n => /tarifas de envio/.test(n));
  const kRecEnvio = mlColKey(rows[0], n => /^receita por envio/.test(n));

  if (!kPedido || !kCpf || !kNome) {
    throw new Error('Colunas obrigatórias do Mercado Livre não encontradas (N.º de venda, CPF, Título do anúncio).');
  }

  const get = (row, key) => key ? ordersClean(row[key]) : '';
  const getNum = (row, key) => {
    if (!key) return 0;
    const v = parseFloat(String(row[key] || '').replace(',', '.'));
    return isNaN(v) ? 0 : v;
  };
  const absNum = (row, key) => Math.abs(getNum(row, key));

  const groups = {};
  const codVarCount = {};

  for (const row of rows) {
    const pidRaw = get(row, kPedido);
    if (!pidRaw) continue;
    const pid = normalizeNumPedido(pidRaw);
    const sku = get(row, kSku);
    const nome = get(row, kNome);
    if (!sku && !nome) continue;

    let qtd = getNum(row, kQtd);
    if (qtd <= 0) qtd = 1;
    const receita = getNum(row, kReceita);
    let valorUnit = getNum(row, kPreco);
    if (valorUnit <= 0 && receita > 0 && qtd > 0) valorUnit = Math.round((receita / qtd) * 10000) / 10000;
    if (valorUnit <= 0 && receita <= 0) continue;

    const comissao = absNum(row, kTarVenda);
    const servico  = absNum(row, kTarEnvio);
    const taxaEnvio = absNum(row, kRecEnvio);

    const cpf = ordersDoc(get(row, kCpf));
    const codVariante = sku;

    if (!groups[pid]) groups[pid] = [];
    if (codVariante) codVarCount[codVariante] = (codVarCount[codVariante] || 0) + 1;

    groups[pid].push({
      cpf,
      skuPrin: sku,
      skuRef: sku,
      codVariante,
      nome,
      qtd,
      valorUnit,
      comissao,
      servico,
      taxaEnvio,
      subtotalProd: receita > 0 ? receita : Math.round(qtd * valorUnit * 100) / 100,
      freteDesc: servico,
      comissaoLiq: comissao,
      servicoLiq: servico,
      cupomShopee: 0,
      descLeveShopee: 0,
      descLeveVendedor: 0,
      descVendedor: 0,
      cupomVendedor: 0,
      ajusteComercial: 0,
      moedasShopee: 0,
      freteComprador: taxaEnvio,
      valorTotal: receita + taxaEnvio,
      _originalOrderId: pidRaw !== pid ? pidRaw : undefined,
    });
  }

  ordersCodVarSummary = codVarCount;
  return groups;
}

// ── Parse file (Shopee) ──
function parseShopeeOrdersFile(buf){
  const wb=XLSX.read(buf,{type:'array'});
  const ws=wb.Sheets[wb.SheetNames[0]];
  const rows=XLSX.utils.sheet_to_json(ws,{defval:''});
  const C=ORDERS_CONFIG;
  const colErr=validateFileColumns(rows,[C.COL_PEDIDO,C.COL_CPF,C.COL_NOME,C.COL_QTD]);
  if(colErr) throw new Error(colErr);
  const get=(row,col)=>{ const k=Object.keys(row).find(rk=>rk.trim()===col.trim()); return k!==undefined?ordersClean(row[k]):''; };
  const getNum=(row,col)=>{ const v=parseFloat(String(row[Object.keys(row).find(rk=>rk.trim()===col.trim())||'']||'').replace(',','.')); return isNaN(v)?0:v; };
  const groups={};
  const codVarCount={};
  const getCodVariante=(row)=>{
    const key=Object.keys(row).find(k=>/cod\s*variante|codvariante|c[oó]digo\s*da\s*varia[cç][aã]o/i.test(String(k||'').trim()));
    return key!==undefined?ordersClean(row[key]):'';
  };
  for(const row of rows){
    const pid=get(row,C.COL_PEDIDO); if(!pid) continue;
    if(!groups[pid]) groups[pid]=[];
    const codVariante = getCodVariante(row) || get(row,C.COL_SKU_REF);
    if(codVariante) codVarCount[codVariante]=(codVarCount[codVariante]||0)+1;
    // A Shopee repete os valores de NÍVEL-PEDIDO (comissão, serviço, taxas, descontos,
    // valor total) em TODAS as linhas/itens do mesmo pedido. Somar essas colunas item a
    // item multiplica o valor pelo nº de itens. Por isso só contabilizamos esses campos
    // na 1ª linha do pedido (zerados nas demais); os campos por item (qtd, preço,
    // subtotal do SKU) continuam normais. ML/VTEX têm tarifa por item e não passam aqui.
    const primeiraLinhaDoPedido = groups[pid].length === 0;
    const nivelPedido = v => primeiraLinhaDoPedido ? v : 0;
    groups[pid].push({ cpf:ordersDoc(get(row,C.COL_CPF)), skuPrin:get(row,C.COL_SKU_PRIN), skuRef:get(row,C.COL_SKU_REF), codVariante, nome:get(row,C.COL_NOME), qtd:getNum(row,C.COL_QTD), valorUnit:getNum(row,C.COL_VALOR_UNIT), comissao:nivelPedido(getNum(row,C.COL_COMISSAO)), servico:nivelPedido(getNum(row,C.COL_SERVICO)), taxaEnvio:nivelPedido(getNum(row,C.COL_TAXA_ENVIO)), subtotalProd:getNum(row,C.COL_SUBTOTAL_PROD), freteDesc:nivelPedido(getNum(row,C.COL_FRETE_DESC)), comissaoLiq:nivelPedido(getNum(row,C.COL_COMISSAO_LIQ)), servicoLiq:nivelPedido(getNum(row,C.COL_SERVICO_LIQ)), cupomShopee:nivelPedido(getNum(row,C.COL_CUPOM_SHOPEE)), descLeveShopee:nivelPedido(getNum(row,C.COL_DESC_LEVE_SHOPEE)), descLeveVendedor:nivelPedido(getNum(row,C.COL_DESC_LEVE_VENDEDOR)), descVendedor:nivelPedido(getNum(row,C.COL_DESC_VENDEDOR)), cupomVendedor:nivelPedido(getNum(row,C.COL_CUPOM_VENDEDOR)), ajusteComercial:nivelPedido(getNum(row,C.COL_AJUSTE_COMERCIAL)), moedasShopee:nivelPedido(getNum(row,C.COL_MOEDAS_SHOPEE)), freteComprador:nivelPedido(getNum(row,C.COL_FRETE_COMPRADOR)), valorTotal:nivelPedido(getNum(row,C.COL_VALOR_TOTAL)) });
  }
  ordersCodVarSummary = codVarCount;
  return groups;
}

function parseOrdersFile(buf){
  if (ordersImportSource === 'mercadolivre') return parseMercadoLivreOrdersFile(buf);
  return parseShopeeOrdersFile(buf);
}

// ── Product lookup (with cache) ──
async function getProductId(item, terminal){
  const trySearch=async(filter,label)=>{
    const res=await ordersApiGet('Products',{'$filter':filter,'$top':'1','$select':'Id,Name,Code'});
    const items=(res.value||[]);
    if(items.length){ if(terminal) addLog(terminal,'dim',`    produto (${label}): ${items[0].Name} → ID ${items[0].Id}`); return items[0].Id; }
    return null;
  };
  if(item.skuPrin){ const k='sku:'+item.skuPrin; if(k in _productCache){ if(_productCache[k]&&terminal) addLog(terminal,'dim',`    produto (cache SKU): ID ${_productCache[k]}`); return _productCache[k]; } const id=await trySearch(`contains(Code,'${item.skuPrin.replace(/'/g,"''")}')`, 'SKU principal'); _productCache[k]=id; if(id) return id; }
  if(item.skuRef){ const k='ref:'+item.skuRef; if(k in _productCache){ if(_productCache[k]&&terminal) addLog(terminal,'dim',`    produto (cache ref): ID ${_productCache[k]}`); return _productCache[k]; } const id=await trySearch(`contains(Code,'${item.skuRef.replace(/'/g,"''")}')`, 'SKU ref'); _productCache[k]=id; if(id) return id; }
  if(item.nome){ const trecho=item.nome.slice(0,40); const k='nome:'+trecho; if(k in _productCache){ if(_productCache[k]&&terminal) addLog(terminal,'dim',`    produto (cache nome): ID ${_productCache[k]}`); return _productCache[k]; } const id=await trySearch(`contains(Name,'${trecho.replace(/'/g,"''")}')`, 'Nome'); _productCache[k]=id; return id; }
  return null;
}

// ── IPI lookup ──
async function getProductIpiPct(productId, terminal){
  if(productId in _ipiCache) return _ipiCache[productId];
  try {
    const res = await ordersApiGet('Products',{'$filter':`Id eq ${productId}`,'$expand':'OtherProperties','$top':'1'});
    const product = (res.value||[])[0] || res;
    const props = product.OtherProperties||[];
    const ipiProp = props.find(p=>p.FieldKey===IPI_FIELD_KEY);
    const codIpi  = ipiProp ? String(ipiProp.IntegerValue??ipiProp.StringValue??'').trim() : '';
    const hasCode = codIpi !== '' && codIpi in IPI_TABLE;
    const pct     = hasCode ? IPI_TABLE[codIpi] : 0;
    _ipiHasCode[productId] = hasCode;
    if(terminal){
      if(codIpi) addLog(terminal,'dim',`    IPI produto ${productId}: código ${codIpi} → ${pct}%`);
      else       addLog(terminal,'warn',`    IPI produto ${productId}: campo vazio ou não encontrado → 0% (sem ajuste)`);
    }
    _ipiCache[productId] = pct;
    return pct;
  } catch(e){
    if(terminal) addLog(terminal,'warn',`    IPI produto ${productId}: erro ao buscar → ${e.message} → 0%`);
    _ipiHasCode[productId] = true; // erro de busca não é "sem código" — não alarmar à toa
    _ipiCache[productId] = 0;
    return 0;
  }
}

// ── Contact lookup (with cache) ──
async function getContactIdByCpf(cpf, terminal){
  if(!cpf){ if(terminal) addLog(terminal,'warn','    CPF vazio'); return {id:null, aliquotaDest:0}; }
  if(cpf in _contactCache){
    const c = _contactCache[cpf];
    if(terminal) addLog(terminal,'dim', c.id ? `    contato (cache): ID ${c.id} | alíquota dest ${c.aliquotaDest}%` : '    contato (cache): não encontrado');
    return c;
  }
  const res = await ordersApiGet('Contacts',{'$filter':`Register eq '${cpf}'`,'$top':'1','$select':'Id,Name','$expand':'OtherProperties'});
  const items = res.value||[];
  if(!items.length){
    if(terminal) addLog(terminal,'warn',`    nenhum contato para CPF ${cpf}`);
    _contactCache[cpf] = {id:null, aliquotaDest:0};
    return _contactCache[cpf];
  }
  const contact = items[0];
  const alqProp = (contact.OtherProperties||[]).find(p=>p.FieldKey===ALIQUOTA_DEST_KEY);
  const aliquotaDest = alqProp ? (alqProp.DecimalValue||0) : 0;
  const result = {id: contact.Id, aliquotaDest};
  if(terminal) addLog(terminal,'dim',`    contato: ${contact.Name} → ID ${contact.Id} | alíquota dest ${aliquotaDest}%`);
  _contactCache[cpf] = result;
  return result;
}

// ── Build order payload ──
async function buildOrderPayload(idPedido, itens, terminal){
  const C=getOrdersRuntimeConfig();
  const hoje=new Date().toISOString().replace('Z','').slice(0,19);
  let totalPedido=0,totalDesp=0;
  const products=[];
  const fixedValues=Object.assign({},C.FIXED_VALUES);
  if(CONFIG.STORE==='rj') fixedValues['EMPRESA_SANKHYA']=410535473;
  if(CONFIG.STORE==='ba') fixedValues['EMPRESA_SANKHYA']=410535474;
  if(CONFIG.STORE==='sp') fixedValues['EMPRESA_SANKHYA']=403168692;
  if(CONFIG.STORE==='rj') fixedValues['LOCAL_ORIGEM']=1200121199;
  if(CONFIG.STORE==='ba') fixedValues['LOCAL_ORIGEM']=1200121200;
  if(CONFIG.STORE==='sp') fixedValues['LOCAL_ORIGEM']=1200233364;
  const itemProps=C.CAMPOS_ITEM.map(campo=>({FieldKey:C.FIELD_KEYS[campo],IntegerValue:fixedValues[campo]})).filter(p=>p.IntegerValue);
  for(const item of itens){
    const productId=await getProductId(item,terminal);
    await sleep(80);
    if(!productId){ if(terminal) addLog(terminal,'error',`    produto não encontrado: ${item.nome||item.skuPrin||item.skuRef||'?'}`); return null; }
    const ipiPct = await getProductIpiPct(productId, terminal);
    await sleep(80);
    const fatorIpi   = 1 + ipiPct / 100;
    const valorSemIpi = ipiPct > 0
      ? Math.round((item.valorUnit / fatorIpi) * 10000) / 10000
      : item.valorUnit;
    if(ipiPct > 0 && terminal)
      addLog(terminal,'dim',`    preço c/ IPI: R$${item.valorUnit.toFixed(4)} ÷ ${fatorIpi.toFixed(6)} = R$${valorSemIpi.toFixed(4)} (sem IPI)`);
    const subtotal=Math.round(item.qtd*valorSemIpi*100)/100;
    products.push({ProductId:productId,CurrencyId:C.CURRENCY_ID,Quantity:item.qtd,UnitPrice:valorSemIpi,Total:subtotal,OtherProperties:itemProps});
    totalPedido+=subtotal; totalDesp+=orderItemDespesaComercial(item);
  }
  totalPedido=Math.round(totalPedido*100)/100; totalDesp=Math.round(totalDesp*100)/100;
  if(terminal) addLog(terminal,'dim',`    total: R$ ${totalPedido.toFixed(2)} | despesas: R$ ${totalDesp.toFixed(2)} | itens: ${products.length}`);
  const props=[];
  for(const campo of C.CAMPOS_CABECALHO){ const val=fixedValues[campo]; if(!val) continue; props.push({FieldKey:C.FIELD_KEYS[campo],IntegerValue:val}); }
  const numPedido = normalizeNumPedido(idPedido);
  if (terminal && ordersImportSource === 'mercadolivre' && String(idPedido).trim() !== numPedido) {
    addLog(terminal, 'dim', `    nº pedido Sankhya: ${numPedido} (ML ${idPedido} → 1º caractere removido)`);
  }
  props.push({FieldKey:C.FIELD_KEYS['NUMERO_PEDIDO'],StringValue:numPedido});
  const obsId = (itens[0] && itens[0]._originalOrderId) ? itens[0]._originalOrderId : idPedido;
  props.push({FieldKey:C.FIELD_KEYS['OBSERVACOES'],  BigStringValue:String(obsId)});
  props.push({FieldKey:C.FIELD_KEYS['DESPESAS_COMER'],DecimalValue:totalDesp});
  const freteComercial = orderFreteComercialTotal(itens);
  if (freteComercial) props.push({FieldKey:C.FIELD_KEYS['FRETE_COMERCIAL'], DecimalValue: freteComercial});
  const taxaEnvio=Math.round((itens[0].taxaEnvio||0)*100)/100;
  if(taxaEnvio) props.push({FieldKey:C.FIELD_KEYS['TAXA_ENVIO'],DecimalValue:taxaEnvio});

  const subtotalProd  = Math.round(itens.reduce((s,it)=>s+(it.subtotalProd||0)-(it.ajusteComercial||0),0)*100)/100;
  const freteDesc     = Math.round(itens.reduce((s,it)=>s+(it.freteDesc||0),0)*100)/100;
  const taxasEncargos = Math.round(itens.reduce((s,it)=>s+(it.comissaoLiq||0)+(it.servicoLiq||0),0)*100)/100;
  const cuponsDescontos = Math.round(itens.reduce((s,it)=>s+(it.cupomShopee||0)+(it.descLeveShopee||0)+(it.descLeveVendedor||0)+(it.cupomVendedor||0),0)*100)/100;
  const rendaEstimada = Math.round((subtotalProd - Math.abs(taxasEncargos) - Math.abs(freteDesc) - Math.abs(cuponsDescontos))*100)/100;
  const fmtBRL = v => 'R$'+Math.abs(v).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
  const isML = ordersImportSource === 'mercadolivre';
  const obsLinhas = [
    'Subtotal dos Produtos',      fmtBRL(subtotalProd),
    isML ? 'Tarifas de envio (ML)' : 'Subtotal estimado do frete', fmtBRL(freteDesc),
  ];
  if(cuponsDescontos && !isML) obsLinhas.push('Cupons & descontos.', '-'+fmtBRL(cuponsDescontos));
  obsLinhas.push(
    isML ? 'Tarifas de venda e impostos (ML)' : 'Taxas e Encargos', '-' + fmtBRL(taxasEncargos),
    isML ? 'Total líquido estimado (ML)' : 'Renda estimada do pedido', fmtBRL(rendaEstimada),
  );
  const obsInternas = obsLinhas.join('\n');
  props.push({FieldKey:C.FIELD_KEYS['OBS_INTERNAS'], BigStringValue:obsInternas});
  const dtEntrega = new Date(); dtEntrega.setDate(dtEntrega.getDate()+3);
  props.push({FieldKey:C.FIELD_KEYS['PREVISAO_ENTREGA'], DateTimeValue:dtEntrega.toISOString().slice(0,19)});
  return {ContactId:null,OwnerId:C.OWNER_ID,TemplateId:C.TEMPLATE_ID,Date:hoje,CurrencyId:C.CURRENCY_ID,Amount:totalPedido,Products:products,OtherProperties:props};
}

function extractOrderId(data){
  if(!data) return '?';
  if(data.Id) return String(data.Id);
  const val=data.value;
  if(Array.isArray(val)&&val.length) return String(val[0].Id||'?');
  if(val&&typeof val==='object') return String(val.Id||'?');
  return '?';
}

// ── Abort orders ──
function abortOrders(){
  if(ordersController){ ordersController.abort(); ordersController=null; }
  document.getElementById('btnAbortOrders').style.display='none';
}

// ── Import runner (only selected orders) ──
async function startOrdersImport(){
  closeOrdersConfirmModal();
  if(ordersRunning) return;
  const pedidos=[...ordersSelected];
  if(!pedidos.length) return;
  ordersRunning=true;
  _ordersResultLog=[];
  ordersController=new AbortController();
  const signal=ordersController.signal;

  const logCard=document.getElementById('ordersLogCard');
  const terminal=document.getElementById('ordersLogTerminal');
  const fill=document.getElementById('ordersProgressFill');
  const pct=document.getElementById('ordersProgressPct');
  const lbl=document.getElementById('ordersProgressLabel');
  const eta=document.getElementById('ordersProgressEta');
  const badge=document.getElementById('ordersImportStatus');

  logCard.style.display='block'; terminal.innerHTML='';
  document.getElementById('ordersResultStats').style.display='none';
  document.getElementById('btnImportOrders').disabled=true;
  document.getElementById('btnAbortOrders').style.display='inline-flex';
  document.getElementById('btnExportOrdersLog').style.display='none';
  document.getElementById('btnExportOrdersCsv').style.display='none';
  badge.className='badge badge-yellow'; badge.textContent='Executando…';
  logCard.scrollIntoView({behavior:'smooth',block:'start'});

  let enviados=0,pulados=0,erros=0;
  const total=pedidos.length;
  const tStart=Date.now();
  const runCfg = getOrdersRuntimeConfig();
  addLog(terminal,'info',`Importando ${total} pedido(s) selecionado(s) — ${getOrdersSourceLabel()}…`);
  addLog(terminal,'dim',`API: ${runCfg.API_BASE} | Owner: ${runCfg.OWNER_ID} | Tipo neg.: ${runCfg.FIXED_VALUES.TIPO_NEGOCIACAO}`);

  for(let i=0;i<total;i++){
    if(signal.aborted){ addLog(terminal,'warn','⚠ Importação cancelada pelo usuário.'); break; }
    const pid=pedidos[i];
    const itens=ordersGroups[pid];
    const prog=Math.round(((i+1)/total)*100);
    fill.style.width=prog+'%'; pct.textContent=prog+'%'; lbl.textContent=`[${i+1}/${total}] Pedido ${pid}`;
    if(i>0){ const elapsed=Date.now()-tStart; const perItem=elapsed/i; eta.textContent=fmtEta(perItem*(total-i)); }
    addLog(terminal,'dim',`[${String(i+1).padStart(3,'0')}/${total}] Pedido: ${pid} (${itens.length} item${itens.length!==1?'ns':''})`);

    try {
      const valRes  = ordersValResults[pid];
      if(valRes && valRes.isDuplicate){ addLog(terminal,"warn","  ⚠ Pedido " + pid + " pulado — duplicado no Ploomes (detectado na validação)"); pulados++;
        _ordersResultLog.push({pid,status:'pulado',msg:'Duplicado'}); continue; }
      const cpf     = itens[0].cpf;
      const contactData = (valRes && valRes.contactId)
        ? {id: valRes.contactId, aliquotaDest: (_contactCache[cpf]||{}).aliquotaDest||0}
        : await getContactIdByCpf(cpf,terminal);
      await sleep(runCfg.PAUSA);
      const contactId = contactData.id;
      const aliquotaDest = contactData.aliquotaDest||0;
      if(!contactId){ addLog(terminal,'warn',`  ⚠ Pedido ${pid} pulado — contato não encontrado`); pulados++;
        _ordersResultLog.push({pid,status:'pulado',msg:'Contato não encontrado'}); continue; }
      const payload=await buildOrderPayload(pid,itens,terminal);
      if(!payload){ addLog(terminal,'warn',`  ⚠ Pedido ${pid} pulado — produto não encontrado`); pulados++;
        _ordersResultLog.push({pid,status:'pulado',msg:'Produto não encontrado'}); continue; }
      payload.ContactId=contactId;
      await sleep(runCfg.PAUSA);
      if(DRY_RUN){
        addLog(terminal,'ok',`  ✓ [DRY RUN] Pedido ${pid} seria criado — ${itens.length} item(ns), R$ ${(payload.Amount||0).toFixed(2)}`);
        enviados++; _ordersResultLog.push({pid,status:'dry-run',msg:'Seria criado (dry run)'}); continue;
      }
      const res=await ordersApiPost('Orders',payload);
      const orderId=extractOrderId(res);
      addLog(terminal,'ok',`  ✓ Pedido ${pid} → Order ID: ${orderId}`);

      // ── DESCONTO ──
      if(orderId && orderId!=='?'){
        try {
          let _moedasDesc=0, _cupomVend=0, _cupomShop=0, _descVend=0, _descLeveS=0, _descLeveV=0, _ajuste=0;
          for(const it of itens){
            _moedasDesc  += Math.round((it.moedasShopee||0) * 0.01 * 100) / 100;
            _cupomVend   += Math.abs(it.cupomVendedor||0);
            _cupomShop   += Math.abs(it.cupomShopee||0);
            _descVend    += Math.abs(it.descVendedor||0);
            _descLeveS   += Math.abs(it.descLeveShopee||0);
            _descLeveV   += Math.abs(it.descLeveVendedor||0);
            _ajuste      += Math.abs(it.ajusteComercial||0);
          }
          _moedasDesc = Math.round(_moedasDesc*100)/100;
          _cupomVend  = Math.round(_cupomVend*100)/100;
          _cupomShop  = Math.round(_cupomShop*100)/100;
          _descVend   = Math.round(_descVend*100)/100;
          _descLeveS  = Math.round(_descLeveS*100)/100;
          _descLeveV  = Math.round(_descLeveV*100)/100;
          _ajuste     = Math.round(_ajuste*100)/100;
          const totalDesconto = Math.round((_moedasDesc + _cupomVend + _cupomShop + _descVend + _descLeveS + _descLeveV + _ajuste)*100)/100;
          if(totalDesconto > 0){
            addLog(terminal,'dim',`  · Desconto — moedas: R$${_moedasDesc.toFixed(2)} | cupom vendedor: R$${_cupomVend.toFixed(2)} | cupom Shopee: R$${_cupomShop.toFixed(2)} | desc vendedor: R$${_descVend.toFixed(2)} | leve+ Shopee: R$${_descLeveS.toFixed(2)} | leve+ vendedor: R$${_descLeveV.toFixed(2)} | ajuste comercial (PIX): R$${_ajuste.toFixed(2)} | total: R$${totalDesconto.toFixed(2)}`);
            await ordersApiPatch(`Orders(${orderId})`, {
              OtherProperties:[{FieldKey:runCfg.FIELD_KEY_DESCONTO, DecimalValue:totalDesconto}]
            });
            addLog(terminal,'ok',`  ✓ Desconto R$${totalDesconto.toFixed(2)} aplicado ao pedido`);
          } else {
            addLog(terminal,'dim',`  · Desconto = R$0,00 — sem cupons, descontos ou ajustes, campo não alterado`);
          }
          await sleep(runCfg.PAUSA);
        } catch(eDesc){
          addLog(terminal,'warn',`  ⚠ Erro ao aplicar desconto no pedido ${orderId}: ${eDesc.message}`);
        }
      }

      addLog(terminal,'dim',`  · IPI — preços unitários enviados já deduzidos por código IPI de cada produto`);

      enviados++; _ordersResultLog.push({pid,status:'ok',msg:`Order ID: ${orderId}`});
      await sleep(runCfg.PAUSA);
    } catch(e){
      if(e.name==='AbortError'||signal.aborted) break;
      addLog(terminal,'error',`  ✗ ERRO no pedido ${pid}: ${e.message}`); erros++;
      _ordersResultLog.push({pid,status:'erro',msg:e.message});
    }
  }

  fill.style.width='100%'; pct.textContent='100%'; lbl.textContent=signal.aborted?'Cancelado':'Concluído'; eta.textContent='';
  badge.className=erros>0?'badge badge-red':'badge badge-green';
  badge.textContent=signal.aborted?'Cancelado':erros>0?'Concluído com erros':'Concluído';
  addLog(terminal,'dim','─'.repeat(48));
  addLog(terminal,'info',`RESUMO → Selecionados: ${total} | Enviados: ${enviados} | Pulados: ${pulados} | Erros: ${erros}`);

  document.getElementById('ordersResultStats').style.display='grid';
  document.getElementById('ordersResultStats').innerHTML=`
    <div class="stat-card green"><div class="stat-label">Enviados</div><div class="stat-value">${enviados}</div></div>
    <div class="stat-card warn"><div class="stat-label">Pulados</div><div class="stat-value">${pulados}</div></div>
    <div class="stat-card danger"><div class="stat-label">Erros</div><div class="stat-value">${erros}</div></div>
    <div class="stat-card"><div class="stat-label">Total</div><div class="stat-value">${total}</div></div>
  `;
  document.getElementById('btnExportOrdersLog').style.display='inline-flex';
  document.getElementById('btnExportOrdersCsv').style.display='inline-flex';

  renderReviewCta('ordersLogCard', {
    title: signal.aborted ? 'Importação cancelada — revise o que foi enviado'
      : erros > 0 ? 'Concluído com erros — revise antes de seguir'
      : DRY_RUN ? 'Dry Run concluído — nada foi criado' : 'Pedidos enviados — hora de revisar',
    text: DRY_RUN
      ? `Simulação de ${enviados} pedido(s). Nenhum pedido foi criado no CRM. Desligue o Dry Run para importar de verdade.`
      : `${enviados} pedido(s) enviado(s), ${pulados} pulado(s) e ${erros} erro(s). Confira no Ploomes CRM os itens, preços (com IPI) e despesas comerciais antes de seguir.`,
  });

  const ordersEntry = {date:new Date().toISOString(),total,ok:enviados,dups:pulados,erros,type:'orders',store:CONFIG.STORE,source:ordersImportSource,dryRun:DRY_RUN,
    detail:_ordersResultLog.map(r=>r.status+':'+r.pid+' — '+r.msg).slice(0,200)};
  await saveHistoryEntry(ordersEntry);
  renderHistory();
  showToast(`Pedidos: ${enviados} enviados, ${pulados} pulados, ${erros} erros`,erros>0?'error':'success');
  ordersRunning=false; ordersController=null;
  document.getElementById('btnImportOrders').disabled=false;
  document.getElementById('btnAbortOrders').style.display='none';
}

// ── File handling for orders ──
document.addEventListener('DOMContentLoaded', function(){
  const odz=document.getElementById('ordersDropzone');
  if(!odz) return;
  odz.addEventListener('dragover',e=>{e.preventDefault();odz.classList.add('drag-over');});
  odz.addEventListener('dragleave',()=>odz.classList.remove('drag-over'));
  odz.addEventListener('drop',e=>{ e.preventDefault(); odz.classList.remove('drag-over'); const f=e.dataTransfer.files[0]; if(f) processOrdersFile(f); });
});

function handleOrdersFile(e){ const f=e.target.files[0]; if(f) processOrdersFile(f); }

function processOrdersFile(file){
  for(const k in _productCache) delete _productCache[k];
  for(const k in _contactCache) delete _contactCache[k];
  for(const k in _ipiCache) delete _ipiCache[k];
  ordersValResults = {}; ordersSelected = new Set();

  const sizeStr=(file.size/1024).toFixed(1)+' KB';
  document.getElementById('ordersFileName').textContent=file.name;
  document.getElementById('ordersFileSize').textContent=sizeStr;
  document.getElementById('ordersFileChosen').classList.add('show');
  const odz=document.getElementById('ordersDropzone');
  odz.classList.add('has-file');
  document.getElementById('ordersDropzoneFileSummary').textContent='Arquivo: '+file.name+' ('+sizeStr+')';
  document.getElementById('ordersBtnBrowse').style.display='none';
  document.getElementById('ordersBtnSwap').style.display='inline-block';

  const reader=new FileReader();
  reader.onload=e=>{
    try {
      ordersGroups=parseOrdersFile(e.target.result);
      const np=Object.keys(ordersGroups).length;
      if(!np){ showToast('Nenhum pedido válido encontrado.','error'); return; }
      document.getElementById('ordersPreviewCard').style.display='block';
      document.getElementById('ordersPreviewCard').scrollIntoView({behavior:'smooth',block:'start'});
      showToast(`${np} pedido(s) carregado(s) — validando…`,'success');
      runPreValidation(ordersGroups);
    } catch(err){ showToast('Erro: '+err.message,'error'); }
  };
  reader.readAsArrayBuffer(file);
}

function removeOrdersFile(){
  if(valController){ valController.abort(); valController=null; valRunning=false; }
  ordersImportSource = 'shopee';
  updateOrdersPedidosSectionLabel();
  ordersGroups={}; ordersValResults={}; ordersSelected=new Set();
  ordersCodVarSummary={};
  for(const k in _productCache) delete _productCache[k];
  for(const k in _contactCache) delete _contactCache[k];
  for(const k in _ipiCache) delete _ipiCache[k];
  document.getElementById('ordersFileChosen').classList.remove('show');
  document.getElementById('ordersPreviewCard').style.display='none';
  document.getElementById('ordersLogCard').style.display='none';
  document.getElementById('ordersFileInput').value='';
  const odz=document.getElementById('ordersDropzone');
  odz.classList.remove('has-file');
  document.getElementById('ordersDropzoneFileSummary').textContent='—';
  document.getElementById('ordersBtnBrowse').style.display='inline-block';
  document.getElementById('ordersBtnSwap').style.display='none';
  document.getElementById('valProgressWrap').classList.remove('show');
}