// ══════════════════════════════════════════════════
//  atualizacao.js — bulk update / CNPJ tag logic, field toggles, manual update runner
// ══════════════════════════════════════════════════

var cnpjTags       = [];
var selectedFields = new Set();
var updateMode     = 'manual';

// ── CNPJ tags ──
function addTag(val){ const clean=val.trim(); if(!clean||cnpjTags.includes(clean)) return; cnpjTags.push(clean); renderTags(); }
function removeTag(i){ cnpjTags.splice(i,1); renderTags(); }

function renderTags(){
  const wrap=document.getElementById('tagWrap');
  wrap.querySelectorAll('.cnpj-tag').forEach(el=>el.remove());
  cnpjTags.forEach((t,i)=>{ const span=document.createElement('span'); span.className='cnpj-tag'; span.innerHTML=`${esc(t)} <button onclick="removeTag(${i})" title="Remover">×</button>`; wrap.insertBefore(span,document.getElementById('tagInput')); });
  document.getElementById('cnpjCount').textContent=`${cnpjTags.length} documento${cnpjTags.length!==1?'s':''} adicionado${cnpjTags.length!==1?'s':''}`;
  checkUpdateBtn();
}

function handleTagInput(e){
  if(e.key==='Enter'||e.key===','||e.key===';'){ e.preventDefault(); const val=e.target.value.trim(); if(val){ addTag(val); e.target.value=''; } }
}

function handleTagPaste(e){
  e.preventDefault();
  e.clipboardData.getData('text').split(/[\n,;]+/).forEach(t=>{ if(t.trim()) addTag(t.trim()); });
  e.target.value='';
}

// ── Fields ──
const FIELD_LABELS={phone:'Telefone',email_nfe:'E-mails NF-e',owner:'Responsável',address:'Endereço',ie:'Insc. Estadual',status:'Status'};

function toggleField(el, key){
  el.classList.toggle('selected');
  if(el.classList.contains('selected')) selectedFields.add(key); else selectedFields.delete(key);
  const row=document.getElementById('input-'+key);
  if(row) row.classList.toggle('show',selectedFields.has(key));
  checkUpdateBtn();
}

function checkUpdateBtn(){
  const ok=cnpjTags.length>0&&selectedFields.size>0;
  document.getElementById('btnUpdate').disabled=!ok;
  const countEl=document.getElementById('updateSelCount');
  const bar=document.getElementById('updateSummaryBar');
  const summaryText=document.getElementById('updateSummaryText');
  if(ok){
    const fieldsList=[...selectedFields].map(k=>FIELD_LABELS[k]||k).join(', ');
    countEl.textContent=cnpjTags.length+' doc(s) · '+selectedFields.size+' campo(s)';
    bar.classList.add('show');
    summaryText.textContent='Você vai atualizar '+cnpjTags.length+' contato(s) nos campos: '+fieldsList+'.';
  } else {
    countEl.textContent='Selecione ao menos 1 campo e adicione documentos';
    bar.classList.remove('show');
  }
}

// ── Update mode switch (compat stub) ──
function setUpdateMode(mode){
  updateMode=mode;
}

// ── Manual update runner ──
async function runUpdate(){
  if(!cnpjTags.length||!selectedFields.size) return;
  const logCard=document.getElementById('updateLogCard');
  const terminal=document.getElementById('updateLogTerminal');
  const fill=document.getElementById('updateProgressFill');
  const pct=document.getElementById('updateProgressPct');
  const lbl=document.getElementById('updateProgressLabel');
  logCard.style.display='block'; terminal.innerHTML='';
  document.getElementById('updateResultStats').style.display='none';
  document.getElementById('btnUpdate').disabled=true;
  logCard.scrollIntoView({behavior:'smooth',block:'start'});
  let ok=0,erros=0,nf=0;
  const total=cnpjTags.length;
  addLog(terminal,'info',`Atualizando ${total} contato(s)…`);
  addLog(terminal,'info',`Campos: ${[...selectedFields].join(', ')}`);

  function buildPatch(phones){
    const p={},otherProps=[];
    if(selectedFields.has('phone')&&CONFIG.STORE==='sp'){ const phoneNum=document.getElementById('val-phone').value||CONFIG.PHONE; if(phones&&phones.length) p.Phones=[{Id:phones[0].Id,ContactId:phones[0].ContactId,PhoneNumber:phoneNum}]; }
    if(selectedFields.has('email_nfe')){ const ev=getEmailNfe(); otherProps.push({FieldKey:'contact_F6467359-4F52-46F5-A4A2-1061DA69FCE0',StringValue:ev||null}); }
    if(selectedFields.has('owner')){ const oid=parseInt(document.getElementById('val-owner').value); if(oid) p.OwnerId=oid; }
    if(selectedFields.has('address')){ const addr=document.getElementById('val-address').value; if(addr){ const parsed=parsearEndereco(addr); p.StreetAddress=parsed.rua; p.StreetAddressNumber=parsed.numero; p.StreetAddressLine2=parsed.complemento; } }
    if(selectedFields.has('ie')) otherProps.push({FieldKey:'contact_D9B23B40-218A-4125-AE8F-DACE9929FCC9',StringValue:document.getElementById('val-ie').value});
    if(selectedFields.has('status')){ const sid=parseInt(document.getElementById('val-status').value); if(sid) p.StatusId=sid; }
    if(otherProps.length) p.OtherProperties=otherProps;
    return p;
  }

  for(let i=0;i<total;i++){
    const doc=cnpjTags[i];
    const prog=Math.round(((i+1)/total)*100);
    fill.style.width=prog+'%'; pct.textContent=prog+'%'; lbl.textContent=`[${i+1}/${total}] ${doc}`;
    addLog(terminal,'dim',`[${String(i+1).padStart(3,'0')}/${total}] Buscando: ${doc}`);
    try {
      const queryParams={'$filter':`Register eq '${doc}'`,'$select':'Id,Name','$top':'1'};
      if(CONFIG.STORE==='sp') queryParams['$expand']='Phones';
      const res=await apiGet('Contacts',queryParams);
      await sleep(CONFIG.PAUSA);
      const items=res.value||[];
      if(!items.length){ addLog(terminal,'warn',`  ⚠ Não encontrado: ${doc}`); nf++; continue; }
      const contact=items[0];
      await apiPatch(`Contacts(${contact.Id})`,buildPatch(contact.Phones));
      addLog(terminal,'ok',`  ✓ ${contact.Name} (ID ${contact.Id})`);
      ok++; await sleep(CONFIG.PAUSA);
    } catch(e){ addLog(terminal,'error',`  ✗ ERRO em ${doc}: ${e.message}`); erros++; }
  }

  fill.style.width='100%'; pct.textContent='100%'; lbl.textContent='Concluído';
  addLog(terminal,'dim','─'.repeat(48));
  addLog(terminal,'info',`RESUMO → Total: ${total} | Atualizados: ${ok} | Não encontrados: ${nf} | Erros: ${erros}`);
  document.getElementById('updateResultStats').style.display='grid';
  document.getElementById('updateResultStats').innerHTML=`
    <div class="stat-card green"><div class="stat-label">Atualizados</div><div class="stat-value">${ok}</div></div>
    <div class="stat-card warn"><div class="stat-label">Não encontrados</div><div class="stat-value">${nf}</div></div>
    <div class="stat-card danger"><div class="stat-label">Erros</div><div class="stat-value">${erros}</div></div>
    <div class="stat-card"><div class="stat-label">Total</div><div class="stat-value">${total}</div></div>
  `;
  importHistory.unshift({date:new Date().toISOString(),total,ok,nf,erros,type:'update'});
  saveHistory(importHistory);
  showToast(`Atualização: ${ok} atualizados, ${erros} erros`,erros>0?'error':'success');
  document.getElementById('btnUpdate').disabled=false;
}
