// ══════════════════════════════════════════════════
//  busca.js — Busca e edição pontual de contatos no Ploomes
// ══════════════════════════════════════════════════

var _buscaContact   = null;   // contato carregado
var _buscaEditando  = false;

// ── Busca por CPF/CNPJ ou nome ──
async function runBusca() {
  const q = (document.getElementById('buscaInput').value || '').trim();
  if (!q) { showToast('Digite um CPF, CNPJ ou nome para buscar.', 'error'); return; }

  const resultEl  = document.getElementById('buscaResult');
  const loadingEl = document.getElementById('buscaLoading');
  const emptyEl   = document.getElementById('buscaEmpty');

  resultEl.style.display  = 'none';
  emptyEl.style.display   = 'none';
  loadingEl.style.display = 'flex';
  _buscaContact = null;

  try {
    const doc = q.replace(/\D/g, '');
    let filter, isDoc = false;

    if (doc.length === 11 || doc.length === 14) {
      filter = `Register eq '${escapeODataString(doc)}'`;
      isDoc  = true;
    } else {
      filter = `contains(Name,'${escapeODataString(q)}')`;
    }

    const res = await apiGet('Contacts', {
      '$filter':  filter,
      '$top':     '5',
      '$select':  'Id,Name,Register,TypeId,Email,StreetAddress,StreetAddressNumber,StreetAddressLine2,Neighborhood,ZipCode,State,CityId,StatusId,OwnerId,CreatedTime',
      '$expand':  'Phones,City,Owner,OtherProperties',
    });

    loadingEl.style.display = 'none';
    const items = res.value || [];

    if (!items.length) {
      emptyEl.style.display = 'flex';
      return;
    }

    if (items.length === 1) {
      renderBuscaContact(items[0]);
    } else {
      renderBuscaList(items);
    }
  } catch (e) {
    loadingEl.style.display = 'none';
    showToast('Erro na busca: ' + e.message, 'error');
  }
}

function renderBuscaList(items) {
  const resultEl = document.getElementById('buscaResult');
  resultEl.style.display = 'block';
  resultEl.innerHTML = `
    <div class="card busca-list-card">
      <div class="dash-section-title">${items.length} contatos encontrados — clique para ver</div>
      ${items.map(c => `
        <button class="busca-list-item" onclick="loadBuscaContact(${c.Id})">
          <div class="busca-list-avatar">${esc((c.Name || '?')[0].toUpperCase())}</div>
          <div class="busca-list-info">
            <div class="busca-list-name">${esc(c.Name || '—')}</div>
            <div class="busca-list-doc">${esc(c.Register || 'sem documento')} · ID ${c.Id}</div>
          </div>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
        </button>`).join('')}
    </div>`;
}

async function loadBuscaContact(id) {
  document.getElementById('buscaLoading').style.display = 'flex';
  document.getElementById('buscaResult').style.display  = 'none';
  try {
    const res = await apiGet(`Contacts(${id})`, {
      '$expand': 'Phones,City,Owner,OtherProperties',
    });
    document.getElementById('buscaLoading').style.display = 'none';
    renderBuscaContact(res);
  } catch (e) {
    document.getElementById('buscaLoading').style.display = 'none';
    showToast('Erro ao carregar contato: ' + e.message, 'error');
  }
}

function renderBuscaContact(c) {
  _buscaContact = c;
  _buscaEditando = false;

  const resultEl = document.getElementById('buscaResult');
  resultEl.style.display = 'block';

  const docFmt  = c.Register
    ? (c.Register.length === 14
        ? c.Register.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5')
        : c.Register.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4'))
    : '—';

  const phones  = (c.Phones || []).map(p => p.PhoneNumber).join(' · ') || '—';
  const cidade  = (c.City && c.City.Name) ? c.City.Name : '—';
  const owner   = (c.Owner && c.Owner.Name) ? c.Owner.Name : '—';
  const created = c.CreatedTime ? new Date(c.CreatedTime).toLocaleDateString('pt-BR') : '—';
  const cep     = c.ZipCode ? String(c.ZipCode).padStart(8, '0').replace(/(\d{5})(\d{3})/, '$1-$2') : '—';

  const emailNfeProp = (c.OtherProperties || []).find(p => p.FieldKey === 'contact_F6467359-4F52-46F5-A4A2-1061DA69FCE0');
  const emailNfe     = emailNfeProp ? (emailNfeProp.StringValue || '—') : '—';

  const tipoLabel = c.TypeId === 1 ? 'Pessoa Jurídica' : 'Pessoa Física';

  resultEl.innerHTML = `
    <div class="card busca-card" id="buscaCardInner">
      <!-- Header do contato -->
      <div class="busca-contact-header">
        <div class="busca-avatar-big">${esc((c.Name || '?')[0].toUpperCase())}</div>
        <div class="busca-contact-info">
          <div class="busca-contact-name">${esc(c.Name || '—')}</div>
          <div class="busca-contact-meta">
            <span class="badge badge-gray">${tipoLabel}</span>
            <span class="badge badge-gray">ID ${c.Id}</span>
            <span class="badge badge-gray">Criado em ${created}</span>
          </div>
        </div>
        <div class="busca-contact-actions">
          <button class="btn btn-ghost btn-sm" onclick="enterBuscaEdit()">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            Editar
          </button>
          <button class="btn btn-ghost btn-sm" onclick="clearBusca()">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            Nova busca
          </button>
        </div>
      </div>

      <!-- Dados do contato -->
      <div class="busca-fields" id="buscaViewMode">
        <div class="busca-field-group">
          <div class="busca-field-title">Identificação</div>
          <div class="busca-field-row"><span class="busca-field-key">Documento</span><span class="busca-field-val mono">${esc(docFmt)}</span></div>
          <div class="busca-field-row"><span class="busca-field-key">Responsável</span><span class="busca-field-val">${esc(owner)}</span></div>
          <div class="busca-field-row"><span class="busca-field-key">Telefone(s)</span><span class="busca-field-val mono">${esc(phones)}</span></div>
        </div>
        <div class="busca-field-group">
          <div class="busca-field-title">Endereço</div>
          <div class="busca-field-row"><span class="busca-field-key">Logradouro</span><span class="busca-field-val">${esc(c.StreetAddress || '—')}</span></div>
          <div class="busca-field-row"><span class="busca-field-key">Número</span><span class="busca-field-val mono">${esc(c.StreetAddressNumber || '—')}</span></div>
          <div class="busca-field-row"><span class="busca-field-key">Complemento</span><span class="busca-field-val">${esc(c.StreetAddressLine2 || '—')}</span></div>
          <div class="busca-field-row"><span class="busca-field-key">Bairro</span><span class="busca-field-val">${esc(c.Neighborhood || '—')}</span></div>
          <div class="busca-field-row"><span class="busca-field-key">Cidade / UF</span><span class="busca-field-val">${esc(cidade)} · ${esc(c.State || '—')}</span></div>
          <div class="busca-field-row"><span class="busca-field-key">CEP</span><span class="busca-field-val mono">${esc(cep)}</span></div>
        </div>
        <div class="busca-field-group">
          <div class="busca-field-title">CRM</div>
          <div class="busca-field-row"><span class="busca-field-key">E-mail NF-e</span><span class="busca-field-val" style="font-size:11px;word-break:break-all">${esc(emailNfe)}</span></div>
        </div>
      </div>

      <!-- Modo edição (oculto por padrão) -->
      <div id="buscaEditMode" style="display:none">
        <div class="busca-edit-notice">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          Editando contato <strong>${esc(c.Name)}</strong> (ID ${c.Id}). Preencha apenas os campos que deseja alterar.
        </div>
        <div class="busca-fields">
          <div class="busca-field-group">
            <div class="busca-field-title">Endereço</div>
            <div class="busca-edit-row">
              <label>Logradouro</label>
              <input type="text" id="edit-rua" value="${esc(c.StreetAddress || '')}" placeholder="Rua, Av...">
            </div>
            <div class="busca-edit-row">
              <label>Número</label>
              <input type="text" id="edit-numero" value="${esc(c.StreetAddressNumber || '')}" placeholder="123">
            </div>
            <div class="busca-edit-row">
              <label>Complemento</label>
              <input type="text" id="edit-complemento" value="${esc(c.StreetAddressLine2 || '')}" placeholder="Apto, Sala...">
            </div>
            <div class="busca-edit-row">
              <label>Bairro</label>
              <input type="text" id="edit-bairro" value="${esc(c.Neighborhood || '')}" placeholder="Bairro">
            </div>
          </div>
          <div class="busca-field-group">
            <div class="busca-field-title">Contato</div>
            <div class="busca-edit-row">
              <label>Telefone (adicionar)</label>
              <input type="text" id="edit-phone" value="" placeholder="11999999999 (só dígitos)">
            </div>
          </div>
          <div class="busca-field-group">
            <div class="busca-field-title">CRM</div>
            <div class="busca-edit-row">
              <label>E-mail NF-e</label>
              <input type="text" id="edit-emailnfe" value="${esc(emailNfeProp ? (emailNfeProp.StringValue || '') : '')}" placeholder="email1@x.com;email2@x.com">
            </div>
            <div class="busca-edit-row">
              <label>Owner ID (responsável)</label>
              <input type="number" id="edit-owner" value="${esc(c.OwnerId || '')}" placeholder="${esc(String(CONFIG.OWNER_ID))}">
            </div>
          </div>
        </div>
        <div class="busca-edit-actions">
          <button class="btn btn-ghost btn-sm" onclick="cancelBuscaEdit()">Cancelar</button>
          <button class="btn btn-primary" onclick="saveBuscaEdit()">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
            Salvar alterações
          </button>
        </div>
      </div>

    </div>`;
}

function enterBuscaEdit() {
  document.getElementById('buscaViewMode').style.display = 'none';
  document.getElementById('buscaEditMode').style.display = 'block';
  _buscaEditando = true;
}

function cancelBuscaEdit() {
  document.getElementById('buscaViewMode').style.display = 'block';
  document.getElementById('buscaEditMode').style.display = 'none';
  _buscaEditando = false;
}

async function saveBuscaEdit() {
  if (!_buscaContact) return;
  const c = _buscaContact;

  const patch = {};
  const otherProps = [];

  const rua         = document.getElementById('edit-rua').value.trim();
  const numero      = document.getElementById('edit-numero').value.trim();
  const complemento = document.getElementById('edit-complemento').value.trim();
  const bairro      = document.getElementById('edit-bairro').value.trim();
  const phone       = document.getElementById('edit-phone').value.replace(/\D/g, '');
  const emailNfe    = document.getElementById('edit-emailnfe').value.trim();
  const ownerId     = parseInt(document.getElementById('edit-owner').value) || null;

  if (rua)         patch.StreetAddress       = rua;
  if (numero)      patch.StreetAddressNumber  = numero;
  if (complemento) patch.StreetAddressLine2   = complemento;
  if (bairro)      patch.Neighborhood         = bairro;
  if (ownerId)     patch.OwnerId              = ownerId;

  if (phone.length >= 8) {
    patch.Phones = [{ TypeId: 1, PhoneNumber: phone, CountryId: 76 }];
  }

  if (emailNfe !== '') {
    otherProps.push({
      FieldKey:    'contact_F6467359-4F52-46F5-A4A2-1061DA69FCE0',
      StringValue: emailNfe || null,
    });
  }

  if (otherProps.length) patch.OtherProperties = otherProps;

  if (!Object.keys(patch).length) {
    showToast('Nenhuma alteração detectada.', '');
    return;
  }

  const btn = document.querySelector('#buscaEditMode .btn-primary');
  if (btn) { btn.disabled = true; btn.textContent = 'Salvando…'; }

  try {
    await apiPatch(`Contacts(${c.Id})`, patch);
    showToast('Contato atualizado com sucesso!', 'success');
    // Recarrega o contato atualizado
    await loadBuscaContact(c.Id);
  } catch (e) {
    showToast('Erro ao salvar: ' + e.message, 'error');
    if (btn) { btn.disabled = false; btn.textContent = 'Salvar alterações'; }
  }
}

function clearBusca() {
  _buscaContact  = null;
  _buscaEditando = false;
  document.getElementById('buscaInput').value  = '';
  document.getElementById('buscaResult').style.display  = 'none';
  document.getElementById('buscaLoading').style.display = 'none';
  document.getElementById('buscaEmpty').style.display   = 'none';
  document.getElementById('buscaInput').focus();
}

// Enter no input dispara busca
document.addEventListener('DOMContentLoaded', function () {
  const inp = document.getElementById('buscaInput');
  if (inp) inp.addEventListener('keydown', e => { if (e.key === 'Enter') runBusca(); });
});
