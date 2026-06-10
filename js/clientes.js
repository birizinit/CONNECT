// ══════════════════════════════════════════════════
//  clientes.js — v11: dry-run, store tag, histórico assíncrono
// ══════════════════════════════════════════════════

var parsedClients       = [];
var importRunning       = false;
var importController    = null;
var _importResultLog    = [];
var clientsImportSource = 'shopee'; // shopee | mercadolivre
const PAGE_SIZE         = 50;
var _previewPage        = 0;
var _previewClients     = [];
const cityCache         = {};

function getClientsOwnerId() {
  const profile = CLIENTS_SOURCE_PROFILES[clientsImportSource] || CLIENTS_SOURCE_PROFILES.shopee;
  return profile.OWNER_ID != null ? profile.OWNER_ID : CONFIG.OWNER_ID;
}

function getClientsSourceLabel() {
  const p = CLIENTS_SOURCE_PROFILES[clientsImportSource];
  return p ? p.label : 'Shopee';
}

function getContactTypeId(doc) {
  const d = soDigitos(doc);
  if (d.length === 14) return 1;
  if (d.length === 11) return 2;
  return CONFIG.TYPE_ID;
}

function updateClientsSectionLabel() {
  const sub = document.getElementById('clientsSectionSub');
  const hint = document.getElementById('clientsDropzoneHint');
  if (clientsImportSource === 'mercadolivre') {
    if (sub) sub.textContent = 'Mercado Livre → Ploomes CRM · Owner 120000992';
    if (hint) hint.textContent = 'Relatório de vendas Mercado Livre (.xlsx) — exportação “Vendas BR”';
  } else {
    if (sub) sub.textContent = 'Shopee → Ploomes CRM';
    if (hint) hint.textContent = 'Exportação .xlsx da Shopee (pré-visualização das 50 primeiras linhas)';
  }
}

function parseMercadoLivreClientRow(row, keys) {
  const get = (k) => (k ? mlCellClean(row[k]) : '');
  let nome = get(keys.comprador) || get(keys.dados) || '';
  let doc  = soDigitos(get(keys.cpf));
  if (!doc && keys.doc) doc = soDigitos(get(keys.doc));
  const cpf = doc.length >= 11 ? doc.slice(0, 11) : doc;
  const cnpj = doc.length === 14 ? doc : '';
  const register = cnpj || cpf || '';

  const endRaw = get(keys.endereco) || '';
  const end    = parsearEndereco(endRaw);
  const cidade = get(keys.cidade);
  const uf     = get(keys.uf).toUpperCase().slice(0, 2);
  const cepStr = soDigitos(get(keys.cep));

  return {
    nome,
    cpf: register.length === 11 ? register : '',
    cnpj: register.length === 14 ? register : '',
    register,
    rua: end.rua,
    numero: end.numero,
    complemento: end.complemento,
    bairro: '',
    cidade,
    uf,
    cep: cepStr ? parseInt(cepStr, 10) : null,
    raw_end: endRaw,
    typeId: getContactTypeId(register),
  };
}

function parseMercadoLivreClientsFile(buf) {
  const wb   = XLSX.read(buf, { type: 'array' });
  const ws   = wb.Sheets[wb.SheetNames[0]];
  const rows = mercadoLivreSheetToRows(ws);
  if (!rows.length) throw new Error('Nenhuma linha encontrada na planilha Mercado Livre.');

  const sample = rows[0];
  const keys = {
    comprador: mlColKey(sample, n => n === 'comprador'),
    dados:     mlColKey(sample, n => /dados pessoais/.test(n)),
    cpf:       mlColKey(sample, n => n === 'cpf'),
    doc:       mlColKey(sample, n => /tipo e numero do documento/.test(n)),
    endereco:  mlLastColKey(sample, n => n === 'endereco'),
    cidade:    mlColKey(sample, n => n === 'cidade'),
    uf:        mlColKey(sample, n => n === 'estado'),
    cep:       mlColKey(sample, n => n === 'cep'),
  };

  if (!keys.comprador && !keys.dados) {
    throw new Error('Coluna “Comprador” não encontrada no relatório Mercado Livre.');
  }

  return rows.map(r => parseMercadoLivreClientRow(r, keys)).filter(r => r.nome);
}

function dedupeClients(rows) {
  const seen = new Set();
  return rows.filter(r => {
    const key = r.register || r.cpf || r.cnpj || normStr(r.nome);
    if (!key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function getCityId(cidade, uf, terminal) {
  if (!cidade) return null;
  cidade = cidade.trim();
  const key = `${normStr(cidade)}|${normStr(uf || '')}`;
  if (cityCache[key] !== undefined) return cityCache[key];
  const ufNorm = uf ? String(uf).toUpperCase().trim() : '';
  function pickBestMatch(items) {
    if (!items || !items.length) return null;
    if (ufNorm) {
      const exact = items.find(it => {
        const short = ((it.State || {}).Short || '').toUpperCase().trim();
        const name  = normStr((it.State || {}).Name || '');
        return short === ufNorm || name === normStr(ufNorm);
      });
      // Com UF informada, não chuta cidade homônima de outro estado
      return exact ? exact.Id : null;
    }
    return items[0].Id || null;
  }
  try {
    const res1   = await apiGet('Cities', { '$filter': `Name eq '${escapeODataString(cidade)}'`, '$expand': 'State', '$select': 'Id,Name,StateId', '$top': '50' });
    let id = pickBestMatch(res1.value || []);
    if (id === null && cidade.length >= 3) {
      const res2   = await apiGet('Cities', { '$filter': `contains(Name,'${escapeODataString(cidade.slice(0, 8))}')`, '$expand': 'State', '$select': 'Id,Name,StateId', '$top': '50' });
      const items2 = (res2.value || []).filter(it => normStr(it.Name) === normStr(cidade));
      id = pickBestMatch(items2);
      if (id && terminal) addLog(terminal, 'warn', `    cidade: "${cidade}" (${uf}) → encontrada via contains → CityId ${id}`);
    }
    cityCache[key] = id || null;
    return cityCache[key];
  } catch (e) {
    if (terminal) addLog(terminal, 'warn', `    cidade: "${cidade}" → erro: ${e.message}`);
    cityCache[key] = null; return null;
  }
}

async function isDuplicateCPF(cpf) {
  if (!cpf) return false;
  // Fail-closed: se a checagem falhar (rede/429/500), propaga o erro para o chamador
  // PULAR o contato em vez de criá-lo — evita duplicatas em erro transitório.
  const res = await apiPost('Contacts/IsDuplicate', { Register: cpf });
  return res.value === true || res.IsDuplicate === true;
}

async function createContact(c, terminal) {
  const cityId = await getCityId(c.cidade, c.uf, terminal);
  if (terminal) {
    if (cityId)        addLog(terminal, 'dim',  `    cidade: "${c.cidade}" (${c.uf}) → CityId ${cityId}`);
    else if (c.cidade) addLog(terminal, 'warn', `    cidade: "${c.cidade}" (${c.uf}) → não encontrada`);
  }
  await sleep(CONFIG.PAUSA);
  const register = c.register || c.cnpj || c.cpf || null;
  const payload = {
    Name: c.nome, Register: register, TypeId: c.typeId || getContactTypeId(register), OwnerId: getClientsOwnerId(),
    StreetAddress: c.rua || null, StreetAddressNumber: c.numero || null, StreetAddressLine2: c.complemento || null,
    Neighborhood: c.bairro || null, ZipCode: c.cep, State: c.uf || null, Country: 'Brasil', CityId: cityId,
    Companies: [], CollaboratingUsers: [],
    OtherProperties: CONFIG.OTHER_PROPERTIES.map(p =>
      p.FieldKey === 'contact_F6467359-4F52-46F5-A4A2-1061DA69FCE0'
        ? { ...p, StringValue: getEmailNfe() || null } : p),
  };
  if (CONFIG.STORE === 'sp') payload.Phones = [{ TypeId: 1, PhoneNumber: CONFIG.PHONE, CountryId: 76 }];
  const res = await apiPost('Contacts', payload);
  return (res.value || [{}])[0];
}

document.addEventListener('DOMContentLoaded', function () {
  const dz = document.getElementById('dropzone');
  if (!dz) return;
  dz.addEventListener('dragover',  e => { e.preventDefault(); dz.classList.add('drag-over'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('drag-over'));
  dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('drag-over'); const f = e.dataTransfer.files[0]; if (f) processFile(f); });
});

function handleFile(e) { const f = e.target.files[0]; if (f) processFile(f); }

function processFile(file) {
  const sizeStr = (file.size / 1024).toFixed(1) + ' KB';
  document.getElementById('fileName').textContent = file.name;
  document.getElementById('fileSize').textContent  = sizeStr;
  document.getElementById('fileChosen').classList.add('show');
  const dz = document.getElementById('dropzone');
  dz.classList.add('has-file');
  document.getElementById('dropzoneFileSummary').textContent = 'Arquivo: ' + file.name + ' (' + sizeStr + ')';
  document.getElementById('btnBrowse').style.display = 'none';
  document.getElementById('btnSwap').style.display   = 'inline-block';
  const reader = new FileReader();
  reader.onload = e => {
    try {
      let allRows;
      if (clientsImportSource === 'mercadolivre') {
        allRows = parseMercadoLivreClientsFile(e.target.result);
      } else {
        const wb = XLSX.read(e.target.result, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const data = XLSX.utils.sheet_to_json(ws, { defval: '' });
        const colErr = validateFileColumns(data, ['Nome do destinatário', 'CPF do Comprador', 'Endereço de entrega']);
        if (colErr) { showToast(colErr, 'error'); removeFile(); return; }
        allRows = data.map(parseRow).filter(r => r.nome);
      }
      const deduped = dedupeClients(allRows);
      const dupCount = allRows.length - deduped.length;
      parsedClients = deduped;
      renderPreview(parsedClients);
      showToast('Planilha carregada: ' + parsedClients.length + ' clientes' + (dupCount > 0 ? ` (${dupCount} CPF${dupCount !== 1 ? 's' : ''} duplicado${dupCount !== 1 ? 's' : ''} removido${dupCount !== 1 ? 's' : ''})` : ''), 'success');
    } catch (err) { showToast('Erro ao ler planilha: ' + err.message, 'error'); }
  };
  reader.readAsArrayBuffer(file);
}

function removeFile() {
  clientsImportSource = 'shopee';
  updateClientsSectionLabel();
  parsedClients = [];
  document.getElementById('fileChosen').classList.remove('show');
  document.getElementById('previewCard').style.display   = 'none';
  document.getElementById('importLogCard').style.display = 'none';
  document.getElementById('fileInput').value             = '';
  document.getElementById('dropzone').classList.remove('has-file');
  document.getElementById('dropzoneFileSummary').textContent = '—';
  document.getElementById('btnBrowse').style.display = 'inline-block';
  document.getElementById('btnSwap').style.display   = 'none';
}

function renderPreview(clients) {
  _previewClients = clients; _previewPage = 0;
  document.getElementById('previewCard').style.display = 'block';
  const sem_cpf = clients.filter(c => !(c.register || c.cpf || c.cnpj)).length;
  const cpf_inv = clients.filter(c => {
    const d = c.register || c.cpf || '';
    return (d.length === 11 && !validarCPF(d)) || (d.length === 14 && !validarCNPJ(d));
  }).length;
  document.getElementById('previewStats').innerHTML = `
    <div class="stat-card green"><div class="stat-label">Total</div><div class="stat-value">${clients.length}</div></div>
    <div class="stat-card"><div class="stat-label">Com CPF</div><div class="stat-value">${clients.length - sem_cpf}</div></div>
    <div class="stat-card warn"><div class="stat-label">Sem CPF</div><div class="stat-value">${sem_cpf}</div></div>
    <div class="stat-card ${cpf_inv > 0 ? 'danger' : ''}"><div class="stat-label">CPF inválido</div><div class="stat-value">${cpf_inv}</div></div>`;
  document.getElementById('previewHead').innerHTML = `<tr><th>#</th><th>Nome</th><th>CPF</th><th>Cidade</th><th>UF</th><th>Endereço</th></tr>`;
  renderPreviewPage();
}

function renderPreviewPage() {
  const clients = _previewClients, total = clients.length;
  const pages = Math.ceil(total / PAGE_SIZE), start = _previewPage * PAGE_SIZE;
  document.getElementById('previewBody').innerHTML = clients.slice(start, start + PAGE_SIZE).map((c, i) => {
    const doc = c.register || c.cpf || c.cnpj || '';
    const cpfValid = !doc || (doc.length === 11 ? validarCPF(doc) : doc.length === 14 ? validarCNPJ(doc) : true);
    const cpfDisplay = doc
      ? (cpfValid ? `<span style="font-family:'DM Mono',monospace;font-size:11.5px;color:var(--text-dim)">${esc(doc)}</span>`
                  : `<span class="cpf-warn" title="Documento inválido">⚠ ${esc(doc)}</span>`)
      : `<span style="color:var(--warn);font-size:11.5px">N/A</span>`;
    return `<tr class="${doc && !cpfValid ? 'row-err' : !doc ? 'row-warn' : ''}">
      <td style="color:var(--text-muted);font-family:'DM Mono',monospace">${start + i + 1}</td>
      <td style="font-weight:600;color:var(--text)">${esc(c.nome)}</td><td>${cpfDisplay}</td>
      <td style="color:var(--text-dim)">${esc(c.cidade)}</td>
      <td style="color:var(--text-dim);font-family:'DM Mono',monospace">${esc(c.uf)}</td>
      <td style="font-size:11.5px;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text-muted)" title="${esc(c.raw_end)}">${esc(c.rua)} ${esc(c.numero)}</td>
    </tr>`;
  }).join('');
  const pag = document.getElementById('previewPagination');
  if (pages <= 1) { pag.innerHTML = ''; return; }
  let html = `<button class="page-btn" onclick="goPreviewPage(${_previewPage - 1})" ${_previewPage === 0 ? 'disabled' : ''}>← Ant.</button>`;
  let s = Math.max(0, _previewPage - 3), e2 = Math.min(pages - 1, s + 6);
  if (e2 - s < 6) s = Math.max(0, e2 - 6);
  for (let p = s; p <= e2; p++) html += `<button class="page-btn ${p === _previewPage ? 'active' : ''}" onclick="goPreviewPage(${p})">${p + 1}</button>`;
  html += `<button class="page-btn" onclick="goPreviewPage(${_previewPage + 1})" ${_previewPage === pages - 1 ? 'disabled' : ''}>Próx. →</button>`;
  html += `<span class="page-info">Página ${_previewPage + 1} de ${pages} · ${total} registros</span>`;
  pag.innerHTML = html;
}

function goPreviewPage(p) {
  if (p < 0 || p >= Math.ceil(_previewClients.length / PAGE_SIZE)) return;
  _previewPage = p; renderPreviewPage();
  document.getElementById('previewCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function abortImport() {
  if (importController) { importController.abort(); importController = null; }
  document.getElementById('btnAbortImport').style.display = 'none';
}

async function startImport() {
  closeConfirmModal();
  if (importRunning || !parsedClients.length) return;
  importRunning = true; _importResultLog = [];
  importController = new AbortController();
  const signal = importController.signal;
  const isDry  = DRY_RUN;

  const logCard = document.getElementById('importLogCard'), terminal = document.getElementById('logTerminal');
  const fill = document.getElementById('progressFill'), pct = document.getElementById('progressPct');
  const lbl  = document.getElementById('progressLabel'), eta = document.getElementById('progressEta');
  const statusBadge = document.getElementById('importStatus');

  logCard.style.display = 'block'; terminal.innerHTML = '';
  document.getElementById('resultStats').style.display    = 'none';
  document.getElementById('btnImport').disabled            = true;
  document.getElementById('btnAbortImport').style.display  = 'inline-flex';
  document.getElementById('btnExportLog').style.display    = 'none';
  document.getElementById('btnExportCsv').style.display    = 'none';
  statusBadge.className = 'badge badge-yellow';
  statusBadge.textContent = isDry ? 'Dry Run…' : 'Executando…';
  logCard.scrollIntoView({ behavior: 'smooth', block: 'start' });

  let ok = 0, erros = 0, dups = 0, cpfInvalido = 0;
  const total = parsedClients.length, tStart = Date.now();
  addLog(terminal, 'info', `${isDry ? '[DRY RUN] ' : ''}Iniciando importação de ${total} clientes — ${getClientsSourceLabel()}…`);
  addLog(terminal, 'dim',  `Proxy: ${CONFIG.API_BASE} | Owner: ${getClientsOwnerId()} | Dry Run: ${isDry ? 'SIM' : 'não'}`);

  for (let i = 0; i < total; i++) {
    if (signal.aborted) { addLog(terminal, 'warn', '⚠ Cancelado pelo usuário.'); break; }
    const c = parsedClients[i];
    fill.style.width = Math.round(((i + 1) / total) * 100) + '%';
    pct.textContent  = Math.round(((i + 1) / total) * 100) + '%';
    lbl.textContent  = `[${i + 1}/${total}] ${c.nome}`;
    if (i > 0) eta.textContent = fmtEta(((Date.now() - tStart) / i) * (total - i));
    addLog(terminal, 'dim', `[${String(i + 1).padStart(3, '0')}/${total}] ${c.nome} | Doc: ${c.register || c.cpf || c.cnpj || 'N/A'}`);
    try {
      const docCheck = c.register || c.cpf || c.cnpj;
      const docInvalido = docCheck && ((docCheck.length === 11 && !validarCPF(docCheck)) || (docCheck.length === 14 && !validarCNPJ(docCheck)));
      if (docInvalido) {
        const tipoDoc = docCheck.length === 14 ? 'CNPJ' : 'CPF';
        addLog(terminal, 'warn', `  ⚠ ${tipoDoc} inválido (${docCheck}) — pulando`);
        cpfInvalido++; _importResultLog.push({ nome: c.nome, cpf: docCheck, status: 'pulado', msg: `${tipoDoc} inválido` }); continue;
      }
      if (docCheck) {
        const dup = await isDuplicateCPF(docCheck); await sleep(CONFIG.PAUSA);
        if (dup) { addLog(terminal, 'warn', `  ⚠ DUPLICATA — pulando`); dups++; _importResultLog.push({ nome: c.nome, cpf: c.cpf, status: 'duplicata', msg: 'CPF já existe' }); continue; }
      }
      if (isDry) {
        addLog(terminal, 'ok', `  ✓ [DRY RUN] Seria criado: ${c.nome}`);
        ok++; _importResultLog.push({ nome: c.nome, cpf: c.cpf, status: 'dry-run', msg: 'Seria criado' }); await sleep(20);
      } else {
        const contato = await createContact(c, terminal);
        addLog(terminal, 'ok', `  ✓ OK → ID ${contato.Id || '?'} | CityId: ${contato.CityId || 'N/A'}`);
        ok++; _importResultLog.push({ nome: c.nome, cpf: c.cpf, status: 'ok', msg: `ID ${contato.Id || '?'}` }); await sleep(CONFIG.PAUSA);
      }
    } catch (e) {
      if (e.name === 'AbortError' || signal.aborted) break;
      addLog(terminal, 'error', `  ✗ ERRO: ${e.message}`); erros++;
      _importResultLog.push({ nome: c.nome, cpf: c.cpf, status: 'erro', msg: e.message });
    }
  }

  fill.style.width = '100%'; pct.textContent = '100%'; lbl.textContent = signal.aborted ? 'Cancelado' : 'Concluído'; eta.textContent = '';
  statusBadge.className   = erros > 0 ? 'badge badge-red' : 'badge badge-green';
  statusBadge.textContent = signal.aborted ? 'Cancelado' : erros > 0 ? 'Concluído com erros' : isDry ? 'Dry Run OK' : 'Concluído';
  addLog(terminal, 'dim', '─'.repeat(48));
  addLog(terminal, 'info', `RESUMO → Total: ${total} | ${isDry ? 'Simulados' : 'Cadastrados'}: ${ok} | Dups: ${dups} | CPF inválido: ${cpfInvalido} | Erros: ${erros}`);

  document.getElementById('resultStats').style.display = 'grid';
  document.getElementById('resultStats').innerHTML = `
    <div class="stat-card green"><div class="stat-label">${isDry ? 'Simulados' : 'Cadastrados'}</div><div class="stat-value">${ok}</div></div>
    <div class="stat-card warn"><div class="stat-label">Duplicatas</div><div class="stat-value">${dups}</div></div>
    <div class="stat-card danger"><div class="stat-label">Erros</div><div class="stat-value">${erros}</div></div>
    <div class="stat-card"><div class="stat-label">Total</div><div class="stat-value">${total}</div></div>`;
  document.getElementById('btnExportLog').style.display = 'inline-flex';
  document.getElementById('btnExportCsv').style.display = 'inline-flex';

  renderReviewCta('importLogCard', {
    title: signal.aborted ? 'Importação cancelada — revise o que foi criado'
      : erros > 0 ? 'Concluído com erros — revise antes de seguir'
      : isDry ? 'Dry Run concluído — nada foi criado' : 'Clientes importados — hora de revisar',
    text: isDry
      ? `Simulação de ${ok} cliente(s). Nenhum contato foi criado no CRM. Desligue o Dry Run para importar de verdade.`
      : `${ok} contato(s) ${'criado(s)'}, ${dups} duplicata(s) ignorada(s), ${cpfInvalido} documento(s) inválido(s) e ${erros} erro(s). Confira no Ploomes CRM antes de seguir.`,
  });

  const entry = { date: new Date().toISOString(), total, ok, dups, erros, cpfInvalido, type: 'import', store: CONFIG.STORE, source: clientsImportSource, dryRun: isDry, detail: _importResultLog.map(r => r.status + ':' + r.nome).slice(0, 200) };
  await saveHistoryEntry(entry);
  renderHistory();
  showToast(`Importação${isDry ? ' (dry run)' : ''}: ${ok} ${isDry ? 'simulados' : 'cadastrados'}, ${erros} erros`, erros > 0 ? 'error' : 'success');
  importRunning = false; importController = null;
  document.getElementById('btnImport').disabled           = false;
  document.getElementById('btnAbortImport').style.display = 'none';
}
