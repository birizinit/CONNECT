// ══════════════════════════════════════════════════
//  dashboard.js — Dashboard operacional
//  Lê o histórico do localStorage e renderiza
//  métricas, gráfico de execuções e ranking de erros.
// ══════════════════════════════════════════════════

function renderDashboard() {
  const history = loadHistory();

  if (!history.length) {
    document.getElementById('dashContent').innerHTML = `
      <div class="empty-state">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <rect x="3" y="3" width="18" height="18" rx="3"/>
          <path d="M3 9h18M9 21V9"/>
        </svg>
        <p>Nenhuma execução ainda</p>
        <p>Execute uma importação para ver os dados aqui.</p>
      </div>`;
    return;
  }

  // ── Métricas gerais ──
  const totalRuns   = history.length;
  const totalOk     = history.reduce((s, h) => s + (h.ok   || 0), 0);
  const totalDups   = history.reduce((s, h) => s + (h.dups || h.dup || 0), 0);
  const totalErros  = history.reduce((s, h) => s + (h.erros || 0), 0);
  const totalReg    = history.reduce((s, h) => s + (h.total || 0), 0);
  const taxaSucesso = totalReg > 0 ? ((totalOk / totalReg) * 100).toFixed(1) : '—';

  // ── Por tipo ──
  const byType = { import: 0, orders: 0, update: 0, vtex: 0 };
  history.forEach(h => { if (byType[h.type] !== undefined) byType[h.type]++; else byType['import']++; });

  // ── Por loja (baseado nos detalhes — heurística por ausência de campo) ──
  // ── Últimas 12 execuções para gráfico de barras ──
  const recent = history.slice(0, 12).reverse();

  // ── Top erros ──
  const errMap = {};
  history.forEach(h => {
    (h.detail || []).forEach(d => {
      if (d.startsWith('erro:') || d.startsWith('error:')) {
        const msg = d.replace(/^erro[r]?:/, '').split('—').pop().trim().slice(0, 60);
        if (msg) errMap[msg] = (errMap[msg] || 0) + 1;
      }
    });
  });
  const topErros = Object.entries(errMap).sort((a, b) => b[1] - a[1]).slice(0, 6);

  // ── Última execução ──
  const ultima = history[0];
  const ultimaDate = new Date(ultima.date);
  const ultimaFmt = ultimaDate.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
    + ' ' + ultimaDate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  // ── Tendência (comparar últimas 5 com as 5 anteriores) ──
  const metade = Math.floor(history.length / 2);
  const recOk  = history.slice(0, Math.min(5, metade)).reduce((s, h) => s + (h.ok || 0), 0);
  const antOk  = history.slice(Math.min(5, metade), Math.min(10, history.length)).reduce((s, h) => s + (h.ok || 0), 0);
  const tendencia = antOk === 0 ? null : ((recOk - antOk) / antOk * 100).toFixed(0);
  const tendIcon  = tendencia === null ? '—' : tendencia >= 0
    ? `<span style="color:var(--brand)">▲ +${tendencia}%</span>`
    : `<span style="color:var(--danger)">▼ ${tendencia}%</span>`;

  // ── Gráfico de barras (sparkbar) ──
  const maxOk = Math.max(...recent.map(h => h.ok || 0), 1);
  const bars = recent.map(h => {
    const pct   = Math.round(((h.ok || 0) / maxOk) * 100);
    const label = new Date(h.date).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    const tipo  = h.type === 'vtex' ? 'VTEX' : h.type === 'orders' ? 'Pedidos' : h.type === 'update' ? 'Atualiz.' : 'Clientes';
    const tip   = `${label} · ${tipo} · ${h.ok || 0} ok / ${h.erros || 0} erros`;
    return `
      <div class="dash-bar-wrap" title="${esc(tip)}">
        <div class="dash-bar-col">
          <div class="dash-bar-fill" style="height:${Math.max(pct, 4)}%"></div>
        </div>
        <div class="dash-bar-lbl">${label}</div>
      </div>`;
  }).join('');

  // ── Tipo label ──
  const tipoLabel = { import: 'Clientes', orders: 'Pedidos', update: 'Atualização', vtex: 'VTEX' };
  const tipoColor = { import: 'var(--brand)', orders: '#60a5fa', update: 'var(--warn)', vtex: '#f75c0e' };

  // ── Render ──
  document.getElementById('dashContent').innerHTML = `

    <!-- KPIs -->
    <div class="dash-kpis">
      <div class="dash-kpi">
        <div class="dash-kpi-label">Execuções</div>
        <div class="dash-kpi-value">${totalRuns}</div>
        <div class="dash-kpi-sub">total registradas</div>
      </div>
      <div class="dash-kpi green">
        <div class="dash-kpi-label">Criados / Atualizados</div>
        <div class="dash-kpi-value">${totalOk.toLocaleString('pt-BR')}</div>
        <div class="dash-kpi-sub">registros com sucesso</div>
      </div>
      <div class="dash-kpi warn">
        <div class="dash-kpi-label">Duplicatas</div>
        <div class="dash-kpi-value">${totalDups.toLocaleString('pt-BR')}</div>
        <div class="dash-kpi-sub">já existiam no CRM</div>
      </div>
      <div class="dash-kpi ${totalErros > 0 ? 'danger' : ''}">
        <div class="dash-kpi-label">Erros</div>
        <div class="dash-kpi-value">${totalErros.toLocaleString('pt-BR')}</div>
        <div class="dash-kpi-sub">falhas de processamento</div>
      </div>
      <div class="dash-kpi">
        <div class="dash-kpi-label">Taxa de Sucesso</div>
        <div class="dash-kpi-value">${taxaSucesso}${taxaSucesso !== '—' ? '%' : ''}</div>
        <div class="dash-kpi-sub">sobre total processado</div>
      </div>
      <div class="dash-kpi">
        <div class="dash-kpi-label">Tendência (ok)</div>
        <div class="dash-kpi-value" style="font-size:18px;margin-top:6px">${tendIcon}</div>
        <div class="dash-kpi-sub">últimas 5 vs 5 anteriores</div>
      </div>
    </div>

    <!-- Gráfico + Última execução -->
    <div class="dash-row">
      <div class="card dash-chart-card">
        <div class="dash-section-title">Registros criados — últimas execuções</div>
        ${recent.length ? `<div class="dash-bars">${bars}</div>` : '<div style="color:var(--text3);font-size:12px;padding:20px 0">Dados insuficientes</div>'}
      </div>
      <div class="card dash-side-card">
        <div class="dash-section-title">Última execução</div>
        <div class="dash-last">
          <div class="dash-last-row"><span class="dash-last-key">Data</span><span class="dash-last-val">${ultimaFmt}</span></div>
          <div class="dash-last-row"><span class="dash-last-key">Tipo</span><span class="dash-last-val" style="color:${tipoColor[ultima.type] || 'var(--brand)'}">● ${tipoLabel[ultima.type] || ultima.type}</span></div>
          <div class="dash-last-row"><span class="dash-last-key">Total</span><span class="dash-last-val">${ultima.total || 0}</span></div>
          <div class="dash-last-row"><span class="dash-last-key">✓ OK</span><span class="dash-last-val" style="color:var(--brand)">${ultima.ok || 0}</span></div>
          <div class="dash-last-row"><span class="dash-last-key">⚠ Dups</span><span class="dash-last-val" style="color:var(--warn)">${ultima.dups || ultima.dup || 0}</span></div>
          <div class="dash-last-row"><span class="dash-last-key">✗ Erros</span><span class="dash-last-val" style="color:var(--danger)">${ultima.erros || 0}</span></div>
        </div>
        <div class="dash-section-title" style="margin-top:20px">Por tipo</div>
        ${Object.entries(byType).filter(([,v]) => v > 0).map(([k, v]) => `
          <div class="dash-type-row">
            <span class="dash-type-dot" style="background:${tipoColor[k]}"></span>
            <span class="dash-type-label">${tipoLabel[k]}</span>
            <span class="dash-type-count">${v}</span>
          </div>`).join('')}
      </div>
    </div>

    <!-- Top erros -->
    ${topErros.length ? `
    <div class="card">
      <div class="dash-section-title">Erros mais frequentes</div>
      <div class="dash-erros-list">
        ${topErros.map(([msg, count], i) => `
          <div class="dash-erro-item">
            <span class="dash-erro-rank">${i + 1}</span>
            <span class="dash-erro-msg">${esc(msg)}</span>
            <span class="dash-erro-count">${count}×</span>
          </div>`).join('')}
      </div>
    </div>` : ''}

    <!-- Ações rápidas -->
    <div class="card">
      <div class="dash-section-title">Ações rápidas</div>
      <div class="dash-actions">
        <button class="btn btn-ghost btn-sm" onclick="switchTab('import');resetImportHub()">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
          Nova Importação
        </button>
        <button class="btn btn-ghost btn-sm" onclick="switchTab('busca')">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          Buscar Contato
        </button>
        <button class="btn btn-ghost btn-sm" onclick="switchTab('logs')">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          Ver Histórico
        </button>
        <button class="btn btn-ghost btn-sm" onclick="exportDashboard()">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          Exportar Resumo
        </button>
      </div>
    </div>
  `;
}

function exportDashboard() {
  const history = loadHistory();
  if (!history.length) { showToast('Nenhum dado para exportar.', 'error'); return; }
  const rows = history.map(h => ({
    data: new Date(h.date).toLocaleString('pt-BR'),
    tipo: h.type,
    total: h.total || 0,
    ok: h.ok || 0,
    duplicatas: h.dups || h.dup || 0,
    erros: h.erros || 0,
  }));
  const csv = 'Data,Tipo,Total,OK,Duplicatas,Erros\n'
    + rows.map(r => `"${r.data}","${r.tipo}",${r.total},${r.ok},${r.duplicatas},${r.erros}`).join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `lar-dashboard-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast('Resumo exportado!', 'success');
}
