# CONNECT v11 — Guia de Setup

## 1. Variáveis de Ambiente no Netlify

Acesse **Site Settings → Environment Variables** e adicione:

| Variável | Valor |
|----------|-------|
| `PLOOMES_API_KEY` | Sua API Key da Ploomes (antes estava em config.js) |
| `VTEX_APP_KEY` | vtexappkey-larplasticos-IFCNAP |
| `VTEX_APP_TOKEN` | Token VTEX completo |

> ⚠️ Após configurar, **revogue a API Key Ploomes antiga** e gere uma nova no painel da Ploomes.

---

## 2. Configurar Senhas por Loja

Abra o console do navegador e rode:

```js
connectHashSenha('suaSenhaRJ')  // copia o hash gerado
connectHashSenha('suaSenhaBA')
connectHashSenha('suaSenhaSP')
```

Cole os hashes em `js/config.js`, no objeto `AUTH_HASHES`:

```js
const AUTH_HASHES = {
  rj: 'hash_gerado_para_rj',
  ba: 'hash_gerado_para_ba',
  sp: 'hash_gerado_para_sp',
};
```

Depois faça deploy. As senhas **nunca ficam em texto claro** — apenas o hash SHA-256.

---

## 3. Deploy no Netlify

```bash
# Via Netlify CLI
netlify deploy --prod

# Ou arraste a pasta connect_v11/ para app.netlify.com
```

---

## 4. Novidades da v11

| Feature | Descrição |
|---------|-----------|
| **Proxy Ploomes** | API Key sai do frontend, fica só no servidor |
| **Autenticação** | Senha por loja, sessão de 8h, SHA-256 |
| **Histórico nuvem** | Netlify Blobs — persiste entre dispositivos |
| **Dry Run** | Toggle no topbar — valida sem criar nada |
| **Back-off exponencial** | Rate limit com jitter, mais eficiente |
| **Painel de config** | Edita IDs de negócio sem precisar de deploy |
| **Tag de loja** | Histórico separado por RJ/BA/SP |

---

## 5. Usar o Dry Run

Ative o toggle **Dry Run** no topo antes de importar.
No modo Dry Run:
- CPF inválidos e duplicatas são detectados normalmente
- Nenhum contato ou pedido é criado na API
- O log mostra exatamente o que *seria* criado
- O histórico registra a execução com badge "DRY RUN"

