// ══════════════════════════════════════════════════
//  auth.js v11 — autenticação SHA-256 no browser
//  Sessão salva em sessionStorage por 8 horas
// ══════════════════════════════════════════════════

const AUTH_SESSION_KEY = 'connect_auth_v1';
const AUTH_SESSION_TTL = 8 * 60 * 60 * 1000; // 8h

async function hashPassword(senha) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(senha));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function authCheck(store) {
  try {
    const raw = sessionStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return false;
    const { store: s, exp } = JSON.parse(raw);
    if (s !== store) return false;
    if (Date.now() > exp) { sessionStorage.removeItem(AUTH_SESSION_KEY); return false; }
    return true;
  } catch { return false; }
}

function setAuthSession(store) {
  sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify({
    store, exp: Date.now() + AUTH_SESSION_TTL,
  }));
}

function clearAuthSession() {
  sessionStorage.removeItem(AUTH_SESSION_KEY);
}

// ── Modal de senha (injetado dinamicamente) ──
function showPasswordModal(store) {
  document.getElementById('authPromptOverlay')?.remove();

  const names = { rj: 'Rio de Janeiro', ba: 'Bahia', sp: 'São Paulo' };
  const overlay = document.createElement('div');
  overlay.id = 'authPromptOverlay';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:800;display:flex;align-items:center;justify-content:center;background:var(--bg);animation:wl-in .35s cubic-bezier(.16,1,.3,1) both';
  overlay.innerHTML = `
    <div style="width:100%;max-width:400px;padding:20px">
      <div style="text-align:center;margin-bottom:32px">
        <img src="/img/logo.png" style="height:60px;object-fit:contain;margin-bottom:16px">
        <div style="font-size:12px;letter-spacing:.18em;color:var(--text3);font-family:'DM Mono',monospace;text-transform:uppercase">CONNECT · ${names[store] || store}</div>
      </div>
      <div style="background:var(--surface);border:1px solid var(--border2);border-radius:16px;padding:28px 24px">
        <div style="font-family:'Syne',sans-serif;font-size:18px;font-weight:700;color:var(--text);margin-bottom:6px">Acesso restrito</div>
        <div style="font-size:13px;color:var(--text2);margin-bottom:24px">Digite a senha da unidade ${names[store] || store}</div>
        <input type="password" id="authPassInput" placeholder="••••••••"
          style="width:100%;padding:12px 14px;border-radius:10px;border:1px solid var(--border2);background:var(--bg);color:var(--text);font-size:15px;outline:none;margin-bottom:8px;box-sizing:border-box"
          autofocus>
        <div id="authPassError" style="display:none;font-size:12px;color:var(--danger);margin-bottom:8px;padding:8px 10px;background:rgba(255,79,79,.08);border-radius:8px;border:1px solid rgba(255,79,79,.2)">
          Senha incorreta. Tente novamente.
        </div>
        <button id="authPassBtn" onclick="confirmAuthPassword('${store}')"
          style="width:100%;padding:12px;border-radius:10px;background:var(--brand);color:#000;font-weight:700;font-size:14px;border:none;cursor:pointer;margin-top:8px;display:flex;align-items:center;justify-content:center;gap:8px">
          Entrar
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
        </button>
        <button onclick="cancelAuthPassword()"
          style="width:100%;padding:10px;border-radius:10px;background:transparent;color:var(--text3);font-size:13px;border:none;cursor:pointer;margin-top:8px">
          ← Voltar à seleção de loja
        </button>
      </div>
    </div>`;

  document.body.appendChild(overlay);

  const input = document.getElementById('authPassInput');
  if (input) {
    input.focus();
    input.addEventListener('keydown', e => { if (e.key === 'Enter') confirmAuthPassword(store); });
  }
}

async function confirmAuthPassword(store) {
  const input  = document.getElementById('authPassInput');
  const btn    = document.getElementById('authPassBtn');
  const errEl  = document.getElementById('authPassError');
  if (!input) return;

  const senha = input.value;
  if (!senha) return;

  btn.disabled    = true;
  btn.textContent = 'Verificando…';
  errEl.style.display = 'none';

  const expectedHash = (typeof AUTH_HASHES !== 'undefined' ? AUTH_HASHES[store] : '') || '';
  const inputHash    = await hashPassword(senha);

  if (!expectedHash || inputHash === expectedHash) {
    setAuthSession(store);
    document.getElementById('authPromptOverlay')?.remove();
    enterApp(store); // vai direto para enterApp (que abre o vídeo)
  } else {
    errEl.style.display = 'block';
    btn.disabled        = false;
    btn.innerHTML       = 'Entrar <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12h14M12 5l7 7-7 7"/></svg>';
    input.value = '';
    input.focus();
  }
}

function cancelAuthPassword() {
  document.getElementById('authPromptOverlay')?.remove();
}
