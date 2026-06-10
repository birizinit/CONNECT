// ══════════════════════════════════════════════════
//  enderecos.js — importEnderecos, address update logic via planilha
// ══════════════════════════════════════════════════

var planilhaUpdateRows = [];

// ── Dropzone setup ──
document.addEventListener('DOMContentLoaded', function(){
  const udz=document.getElementById('updateDropzone');
  if(!udz) return;
  udz.addEventListener('dragover',e=>{e.preventDefault();udz.classList.add('drag-over');});
  udz.addEventListener('dragleave',()=>udz.classList.remove('drag-over'));
  udz.addEventListener('drop',e=>{ e.preventDefault(); udz.classList.remove('drag-over'); const f=e.dataTransfer.files[0]; if(f) processUpdatePlanilha(f); });
});

function handleUpdateFile(e){ const f=e.target.files[0]; if(f) processUpdatePlanilha(f); }

function processUpdatePlanilha(file){
  const udz=document.getElementById('updateDropzone');
  const sizeStr=(file.size/1024).toFixed(1)+' KB';
  document.getElementById('updateDropzoneFileSummary').textContent='Arquivo: '+file.name+' ('+sizeStr+')';
  udz.classList.add('has-file');
  document.getElementById('updateBtnSwap').style.display='inline-block';
  const reader=new FileReader();
  reader.onload=e=>{
    try {
      const wb=XLSX.read(e.target.result,{type:'array'});
      const ws=wb.Sheets[wb.SheetNames[0]];
      const data=XLSX.utils.sheet_to_json(ws,{defval:''});
      const colErr=validateFileColumns(data,['CPF do Comprador','Endereço de entrega']);
      if(colErr){ showToast(colErr,'error'); return; }
      const get=(row,key)=>{ const found=Object.keys(row).find(k=>k.trim()===key.trim()); return found!==undefined?String(row[found]||'').trim().replace(/^(none|nan)$/i,''):''; };
      const seenCpf=new Set();
      planilhaUpdateRows=[];
      for(const row of data){
        const cpfRaw=soDigitos(get(row,'CPF do Comprador')).slice(0,11);
        const rawEnd=get(row,'Endereço de entrega');
        if(!cpfRaw||!rawEnd) continue;
        if(seenCpf.has(cpfRaw)) continue;
        seenCpf.add(cpfRaw);
        const parsed=parsearEndereco(rawEnd);
        planilhaUpdateRows.push({cpf:cpfRaw,rua:parsed.rua,numero:parsed.numero,complemento:parsed.complemento,raw_end:rawEnd});
      }
      if(!planilhaUpdateRows.length){ showToast('Nenhuma linha válida (CPF + Endereço).','error'); return; }
      renderUpdatePlanilhaPreview(planilhaUpdateRows);
      showToast('Planilha: '+planilhaUpdateRows.length+' endereços únicos','success');
    } catch(err){ showToast('Erro: '+err.message,'error'); }
  };
  reader.readAsArrayBuffer(file);
}

function renderUpdatePlanilhaPreview(rows){
  const card=document.getElementById('updatePlanilhaPreviewCard');
  card.style.display='block';
  document.getElementById('updatePlanilhaStats').innerHTML=`
    <div class="stat-card green"><div class="stat-label">CPFs únicos</div><div class="stat-value">${rows.length}</div></div>
    <div class="stat-card"><div class="stat-label">Com número</div><div class="stat-value">${rows.filter(r=>r.numero).length}</div></div>
    <div class="stat-card warn"><div class="stat-label">Sem número</div><div class="stat-value">${rows.filter(r=>!r.numero).length}</div></div>
  `;
  document.getElementById('updatePlanilhaBody').innerHTML=rows.slice(0,50).map((r,i)=>`
    <tr>
      <td style="color:var(--text-muted);font-family:'DM Mono',monospace">${i+1}</td>
      <td><span style="font-family:'DM Mono',monospace;font-size:11.5px;color:var(--text-dim)">${r.cpf}</span></td>
      <td style="color:var(--text-dim)">${esc(r.rua)}</td>
      <td style="font-family:'DM Mono',monospace">${esc(r.numero)||'<span style="color:var(--warn)">—</span>'}</td>
      <td style="font-size:11.5px;color:var(--text-muted)">${esc(r.complemento)||'—'}</td>
      <td style="font-size:10.5px;color:var(--text-muted);max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(r.raw_end)}">${esc(r.raw_end)}</td>
    </tr>
  `).join('')+(rows.length>50?`<tr><td colspan="6" style="text-align:center;color:var(--text-muted);font-size:11.5px;padding:14px">… e mais ${rows.length-50} registros</td></tr>`:'');
  card.scrollIntoView({behavior:'smooth',block:'start'});
}

function clearUpdatePlanilha(){
  planilhaUpdateRows=[];
  document.getElementById('updatePlanilhaPreviewCard').style.display='none';
  document.getElementById('updateFileInput').value='';
  const dz = document.getElementById('updateDropzone');
  if(dz){ dz.classList.remove('has-file'); }
  document.getElementById('updateDropzoneFileSummary').textContent='—';
  document.getElementById('updateBtnSwap').style.display='none';
}

async function runPlanilhaUpdate(){
  if(!planilhaUpdateRows.length) return;
  const logCard=document.getElementById('updateLogCard');
  const terminal=document.getElementById('updateLogTerminal');
  const fill=document.getElementById('updateProgressFill');
  const pct=document.getElementById('updateProgressPct');
  const lbl=document.getElementById('updateProgressLabel');
  logCard.style.display='block'; terminal.innerHTML='';
  document.getElementById('updateResultStats').style.display='none';
  document.getElementById('btnRunPlanilhaUpdate').disabled=true;
  logCard.scrollIntoView({behavior:'smooth',block:'start'});
  let ok=0,erros=0,nf=0;
  const total=planilhaUpdateRows.length;
  addLog(terminal,'info',`Iniciando atualização de endereço: ${total} contato(s)…`);
  addLog(terminal,'dim',`Campos: StreetAddress · StreetAddressNumber · StreetAddressLine2`);
  for(let i=0;i<total;i++){
    const row=planilhaUpdateRows[i];
    const prog=Math.round(((i+1)/total)*100);
    fill.style.width=prog+'%'; pct.textContent=prog+'%'; lbl.textContent=`[${i+1}/${total}] ${row.cpf}`;
    addLog(terminal,'dim',`[${String(i+1).padStart(3,'0')}/${total}] CPF: ${row.cpf}`);
    try {
      const res=await apiGet('Contacts',{'$filter':`Register eq '${row.cpf}'`,'$select':'Id,Name','$top':'1'});
      await sleep(CONFIG.PAUSA);
      const items=res.value||[];
      if(!items.length){ addLog(terminal,'warn',`  ⚠ Não encontrado: ${row.cpf}`); nf++; continue; }
      const contact=items[0];
      await apiPatch(`Contacts(${contact.Id})`,{StreetAddress:row.rua,StreetAddressNumber:row.numero,StreetAddressLine2:row.complemento});
      addLog(terminal,'ok',`  ✓ ${contact.Name} (ID ${contact.Id}) → ${row.rua}, ${row.numero}${row.complemento?' – '+row.complemento:''}`);
      ok++; await sleep(CONFIG.PAUSA);
    } catch(e){ addLog(terminal,'error',`  ✗ ERRO em ${row.cpf}: ${e.message}`); erros++; }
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
  showToast(`Endereços: ${ok} atualizados, ${erros} erros`,erros>0?'error':'success');
  document.getElementById('btnRunPlanilhaUpdate').disabled=false;
}
