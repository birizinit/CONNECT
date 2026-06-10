# CONNECT · Lar Plásticos — Documentação

> Sistema interno de integração de **marketplaces → Ploomes CRM** (com campos fiscais do Sankhya).
> Documento gerado em **09/06/2026**, cobrindo as funcionalidades, a composição de cada campo, e as
> atualizações realizadas nesta data.

---

## 1. Visão geral

O CONNECT importa **clientes** e **pedidos** das origens **Shopee**, **Mercado Livre** e **VTEX** para o
**Ploomes CRM**, já formatados com os campos fiscais usados pelo **Sankhya (ERP)**. Opera em três lojas:
**RJ**, **BA** e **SP**.

**Fluxo de uso típico:**
1. Selecionar a loja (RJ/BA/SP).
2. Importar **Clientes** (cria contatos novos, com validação e deduplicação).
3. Importar **Pedidos** (valida, deixa selecionar e envia, calculando IPI, despesas e desconto).

Há um modo **Dry Run** que simula tudo sem criar nada no CRM.

### Arquitetura

| Camada | Tecnologia | Papel |
|---|---|---|
| Frontend | HTML/CSS/JS puro (`index.html`, `css/`, `js/`) | Interface, parsing de planilhas, orquestração |
| Proxy Ploomes | Netlify Function `ploomes-proxy.js` | Injeta a `User-Key` no servidor (chave não fica no browser) |
| Proxy VTEX | Netlify Function `vtex-proxy.js` | Evita CORS, mantém credenciais no servidor |
| Histórico | Netlify Function `history.js` + Netlify Blobs | Persiste execuções por loja |
| Autenticação | Netlify Function `auth.js` *(não usada hoje)* | Senha por loja (atualmente validada no browser) |

### Variáveis de ambiente (Netlify)

| Variável | Para quê |
|---|---|
| `PLOOMES_API_KEY` | Chave da API Ploomes (header `User-Key`) |
| `VTEX_APP_KEY` / `VTEX_APP_TOKEN` | Credenciais VTEX |
| `PASS_RJ` / `PASS_BA` / `PASS_SP` | Senhas por loja (função servidor não chamada hoje) |
| `NETLIFY_BLOBS_CONTEXT` | Injetada automaticamente — histórico na nuvem |

### IDs de negócio por loja

| Loja | Empresa Sankhya | Local de origem |
|---|---|---|
| RJ | 410535473 | 1200121199 |
| BA | 410535474 | 1200121200 |
| SP | 403168692 | 1200233364 |

### Owner / Tipo de negociação por origem

| Origem | Owner (pedidos) | Tipo negociação |
|---|---|---|
| Shopee | 120000664 | 1200092635 |
| Mercado Livre | 120000992 | 1200092510 (384 – Mercado Livre) |
| VTEX | 40057493 | (padrão) |

---

## 2. Regras de negócio por módulo

### 2.1 Autenticação e lojas
- Cada loja tem uma senha (hash SHA-256). **Hoje a validação ocorre no browser** (a função servidor `auth.js` existe mas não é chamada).
- Sessão de 8h em `sessionStorage`.
- **SP** tem regra especial: todo contato recebe o telefone fixo **(11) 4416-6868**.

### 2.2 Importação de Clientes
- Lê planilha (Shopee `.xlsx` / Mercado Livre "Vendas BR") ou busca via API (VTEX).
- **Deduplica** dentro do arquivo por documento.
- Para cada cliente: valida documento, checa duplicata no Ploomes e cria o contato.
- **CPF inválido / CNPJ inválido → pulado.** **Documento já existente → pulado.**

### 2.3 Importação de Pedidos
- Lê a planilha, **agrupa por nº do pedido**, e roda uma **pré-validação** (contato, produtos, duplicata, IPI).
- Pedidos com erro são bloqueados; o usuário **seleciona** quais importar.
- Para cada pedido: localiza o contato pelo documento, monta os itens (com IPI deduzido),
  calcula despesas e desconto, e envia ao Ploomes.

### 2.4 Atualização em massa
- Cola vários CPFs/CNPJs, escolhe campos (telefone, e-mail NF-e, responsável, endereço, IE, status) e atualiza todos.

### 2.5 Busca / Dashboard / Histórico
- **Busca:** consulta e edita contatos por CPF/CNPJ/nome.
- **Dashboard:** métricas das operações.
- **Histórico:** execuções persistidas na nuvem, **separadas por loja**, com detalhe por registro.

### 2.6 Dry Run
- Valida CPF, duplicatas, produtos e contatos **sem criar nada**. O log mostra o que *seria* criado.

---

## 3. Composição dos campos

### 3.1 Cadastro do Cliente

| Campo | De onde vem |
|---|---|
| **Nome** | "Nome do destinatário" (Shopee) · "Comprador" (ML) · perfil do pedido (VTEX) |
| **CPF / CNPJ** (Register) | "CPF do Comprador". 11 díg. = PF (TypeId 2) · 14 díg. = PJ (TypeId 1). Dígitos verificadores validados |
| **Endereço** | "Endereço de entrega" dividido em **rua · número · complemento** |
| **Cidade** (CityId) | Buscada na API Ploomes por **nome + UF**. Sem match de UF → fica em branco (não chuta outro estado) |
| **CEP / UF** | Colunas da planilha |
| **E-mail NF-e** | Fixo **por loja** (preenchido só em SP — 5 destinatários) |
| **Telefone** | SP recebe (11) 4416-6868; via VTEX também adiciona o do comprador |
| **Responsável** (Owner) | Definido pela **origem** |
| **Campos fixos** | 11 propriedades padrão Lar Plásticos |
| **Deduplicação** | Se o documento já existe no Ploomes, o contato é **pulado** |

### 3.2 Pedido

| Campo | De onde vem |
|---|---|
| **Nº do pedido** | "ID do pedido". No ML, > 15 caracteres são cortados p/ Sankhya (original fica nas observações) |
| **Cliente** (ContactId) | Localizado pelo **CPF/CNPJ** do comprador. Sem contato → pedido pulado |
| **Produtos** | Casados por **SKU principal → SKU referência → nome** |
| **Quantidade** | Coluna "Quantidade" (por item) |
| **Preço unitário** | "Preço acordado", **com IPI deduzido** pelo código fiscal do produto |
| **Despesas comerciais** | **Comissão líquida + serviço líquido** (valor único do pedido) + *(DIFAL removido)* |
| **Taxa de envio** | "Taxa de envio pagas pelo comprador" |
| **Desconto** | Cupons (Shopee + vendedor) + Leve Mais por Menos + ajuste PIX + moedas Shopee |
| **Empresa / Local** | Definidos pela **loja** (RJ/BA/SP) |
| **Owner / Tipo neg.** | Definidos pela **origem** |
| **Previsão de entrega** | Data de hoje **+ 3 dias** |
| **Observações** | Nº do pedido original |
| **Deduplicação** | Checa se o nº do pedido já existe **naquele Owner** antes de enviar |

### 3.3 Obs Interna (extrato financeiro do pedido)

Texto de resumo (não é o valor fiscal — é uma reconciliação "visão marketplace"):

```
Subtotal dos Produtos        Σ(subtotal do produto − ajuste PIX)
Subtotal estimado do frete   Σ "Desconto de Frete Aproximado"
Cupons & descontos           cupons + Leve+ + cupom vendedor   (omitido no ML)
Taxas e Encargos             comissão líquida + serviço líquido
Renda estimada do pedido     subtotal − taxas − frete − cupons
```

> No Mercado Livre os rótulos mudam ("Tarifas de envio (ML)", "Total líquido estimado (ML)", etc.).

### 3.4 Cálculos fiscais

- **IPI:** o preço do marketplace é considerado **com IPI embutido**. Deduzimos pela alíquota do código
  do produto: `preço_sem_ipi = preço / (1 + IPI%)`. Produto **sem código IPI** → preço enviado **sem dedução**
  (sinalizado como aviso na pré-validação).
- **DIFAL:** **removido** nesta data (ver §4).

---

## 4. Atualizações de hoje (09/06/2026)

### 4.1 Correções de regra de negócio

| # | Problema | O que foi feito |
|---|---|---|
| **2** | **Duplicata "fail-open":** se a checagem de duplicidade falhasse (rede/429/500), o código tratava como "não duplicado" e **criava o contato** → duplicatas em erro transitório. | Agora a falha **propaga e o contato é pulado** (fail-closed). `isDuplicateCPF` (clientes) e `vtexCheckDuplicate` (VTEX). |
| **3** | **Histórico por loja quebrado:** o `?store=` nunca era enviado, então tudo gravava/lia de `history_rj`. RJ/BA/SP compartilhavam histórico; "limpar" de uma apagava das outras. | `?store=` adicionado nos 3 fetch (load/save/clear). Cada loja tem seu histórico de verdade. |
| **4** | **Pedido criado e não "completado":** o DIFAL era aplicado em PATCHes após criar o pedido; se falhasse, o pedido ficava com imposto a menor (só `warn`). | **Bloco de DIFAL removido** (decisão de negócio). O pedido não depende mais dessa etapa pós-criação. |
| **5** | **IPI silenciosamente zero:** produto sem código IPI → preço cheio enviado, só com `warn` no meio da importação. | A **pré-validação agora avisa** "Sem código IPI (preço sem dedução)" antes de importar. |
| **6** | **Despesas Comerciais usava comissão/serviço BRUTA.** | Trocado para **LÍQUIDA** (o que a Shopee de fato desconta). |
| **7** | **Pedido PJ não achava o contato:** o documento do comprador era cortado em 11 dígitos, então CNPJ (14) nunca casava com o contato cadastrado → "contato não encontrado". | Novo `ordersDoc()` — **CNPJ de 14 dígitos não é mais cortado**. |
| **8** | **Duplicata de pedido colidia entre marketplaces:** o nº do pedido era buscado global; Shopee e ML com o mesmo número colidiam. | Filtro de duplicidade **qualificado por `OwnerId`** (separa Shopee/ML/VTEX). |
| **9** | **Cidade errada em homônimos:** sem match de UF, pegava a primeira cidade com aquele nome em qualquer estado. | Com UF informada e sem match, **fica em branco** (não chuta outro estado). |
| **10** | **Painel de config morto:** `getBusinessConfig()` / `DEFAULT_BUSINESS_CONFIG` nunca eram usados (EMPRESA/LOCAL ficam fixos no código). | Código morto **removido** (virou comentário de referência) para não enganar. |
| **11** | **CNPJ sem validação:** só CPF tinha dígito verificador validado. | Novo `validarCNPJ()` usado no preview e na importação de clientes. |

### 4.2 Bug das taxas multiplicadas (Shopee)

**Problema:** a exportação da Shopee tem **uma linha por item**, e as colunas de **nível-pedido**
(comissão, serviço, taxas, descontos, valor total) vêm **repetidas em todas as linhas**. O código somava
essas colunas item a item, **multiplicando o valor pelo nº de itens**.
Ex.: pedido com 4 itens mostrava "Taxas e Encargos" = R$ 217,36 em vez de **R$ 54,34**.

**O que foi feito:** no parser da Shopee (`parseShopeeOrdersFile`), os campos de **nível-pedido** passam a ser
contabilizados **só na 1ª linha** do pedido (zerados nas demais). Assim todos os `reduce()` downstream dão o
valor certo automaticamente — **sem afetar ML/VTEX** (que têm tarifa por item). Esse fix de raiz corrigiu de
uma vez: **Despesas Comerciais, Obs Interna, preview, modal e desconto**.

### 4.3 Consistência do preview de despesas

**Problema:** após o item 6, a **importação** passou a usar despesa líquida, mas o **preview, o total e o modal
de confirmação** continuavam mostrando a **bruta** — valores diferentes do que era enviado.

**O que foi feito:** os 3 pontos de exibição (`renderValTable`, `updateValStats`, `openOrdersConfirmModal`)
passaram a usar **comissão líquida + serviço líquido** — agora preview, modal e importação batem.

### 4.4 Reformulação completa de UI/UX — "Soft Glass"

Redesign visual total **preservando 100% dos ~180 IDs/handlers** da lógica.

- **Design system novo** (`css/styles.css` reescrito): off-white quente + verde da marca, **cards de vidro**
  (glassmorphism), cantos arredondados, sombras suaves.
- **Fontes novas:** Bricolage Grotesque (títulos) + Plus Jakarta Sans (corpo) + DM Mono (dados).
- **Tema claro como padrão** + variante escura no toggle.
- **Motion design:** aurora animada de fundo, entradas escalonadas, hover dos cards, shimmer na barra de
  progresso, modais com scale-in, toasts deslizantes.
- **Tour reescrito (8 passos)** explicando **de onde sai cada campo** do cliente e do pedido.
- **Botão "Campos" + modal de referência** (abrível a qualquer momento) com a origem de cada campo —
  para responder "de onde vem esse campo?" sem depender de ninguém.
- **CTA de revisão ao final das importações:** card "hora de revisar" com resumo + atalhos
  (Abrir Ploomes CRM · Ver histórico · Conferir campos).
- **Confirmações antes de importar** mantidas e re-estilizadas.

---

## 5. Pendências (não feitas hoje — exigem decisão)

| Prioridade | Item | Observação |
|---|---|---|
| **P0** | **Proxy Ploomes aberto** (`ploomes-proxy.js`) | Sem autenticação no servidor — qualquer um com a URL acessa o CRM com a chave. A senha é validada só no browser. **Maior risco do projeto.** |
| **P0** | **Senha igual nas 3 lojas / validação client-side** | Resolve junto com o proxy. |

> ⚠️ A `PLOOMES_API_KEY` foi exposta em um print durante a manutenção — recomenda-se **revogar e gerar uma nova**.

---

## 6. Arquivos principais

| Arquivo | Conteúdo |
|---|---|
| `js/config.js` | Constantes, mapeamentos de campos, IPI, perfis por origem/loja |
| `js/api.js` | Chamadas à API (proxy) com back-off exponencial |
| `js/clientes.js` | Importação de clientes |
| `js/pedidos.js` | Parsing, IPI, despesas, desconto e runner de pedidos |
| `js/app.js` | Pré-validação de pedidos, painel de config, tabela de validação |
| `js/vtex.js` / `js/vtex-orders.js` | Integração VTEX (clientes e pedidos) |
| `js/atualizacao.js` / `js/enderecos.js` | Atualização em massa e de endereços |
| `js/historico.js` | Histórico (nuvem + localStorage) |
| `js/ui.js` | Navegação, tema, tour, modais, referência de campos |
| `js/utils.js` | Validações (CPF/CNPJ), parsing de endereço, CTA de revisão |
| `css/styles.css` | Design system Soft Glass |
| `netlify/functions/*` | Proxies Ploomes/VTEX, histórico, auth |
