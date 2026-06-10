// ══════════════════════════════════════════════════
//  config.js — credenciais ficam no servidor (Vercel)
//  O front-end fala com /api/ploomes/* e /api/vtex/*
// ══════════════════════════════════════════════════

const CONFIG = {
  API_BASE: '/api/ploomes',
  OWNER_ID: 120000664,
  TYPE_ID:  2,
  PAUSA:    350,
  STORE:    'rj',
  PHONE:    '1144166868',
  OTHER_PROPERTIES: [
    {FieldKey:'contact_DC95CF2A-1BF6-4229-B9C0-7D2FD2C3EFC4', IntegerValue:409024300},
    {FieldKey:'contact_B7185AFC-B961-4129-AF9B-25EABCB3A6EF', IntegerValue:null},
    {FieldKey:'contact_7B327F98-39D2-4E7E-9575-2B49540FBBC9', IntegerValue:null},
    {FieldKey:'contact_C65F2E95-FB4F-4B12-8A60-36727A3974BB', IntegerValue:null},
    {FieldKey:'contact_6B91A960-27A3-4A3F-BFB4-9C46040A63CF', IntegerValue:409023770},
    {FieldKey:'contact_D9B23B40-218A-4125-AE8F-DACE9929FCC9', StringValue:'ISENTO'},
    {FieldKey:'contact_F6467359-4F52-46F5-A4A2-1061DA69FCE0', StringValue:'__EMAIL_NFE__'},
    {FieldKey:'contact_6EB87505-DB36-4537-8DE1-174B4EA68EBF', IntegerValue:1000036},
    {FieldKey:'contact_5782C334-EF2A-4D3F-A67F-D07964295281', IntegerValue:1200228514},
    {FieldKey:'contact_D7BC1941-2E28-4703-BB45-C48F03D5F70B', DecimalValue:null},
    {FieldKey:'contact_DB5E61C8-5097-4355-A015-7A1D754527BB', DateTimeValue:null},
  ],
};

// ── Valores fiscais por loja (EMPRESA_SANKHYA / LOCAL_ORIGEM) ──
// Aplicados diretamente em buildOrderPayload() (pedidos.js), por loja.
// Mantidos aqui só como referência (não há painel que os edite):
//   rj → EMPRESA 410535473 · LOCAL 1200121199
//   ba → EMPRESA 410535474 · LOCAL 1200121200
//   sp → EMPRESA 403168692 · LOCAL 1200233364

const EMAIL_NFE = {
  rj: '',
  ba: '',
  sp: 'raissa.pinheiro@larplasticos.com.br;representacao5@larplasticos.com.br;monique.rodrigues@larplasticos.com.br;danfe@larplasticos.com.br;luiza.machado@larplasticos.com.br',
};

const ORDERS_CONFIG = {
  API_BASE:    '/api/ploomes',
  OWNER_ID:    120000664,
  TEMPLATE_ID: 40123749,
  CURRENCY_ID: 1,
  PAUSA:       250,
  FIELD_KEYS: {
    EMPRESA_SANKHYA:  'order_F8245D62-B54F-43C7-886C-7D7948E81E2D',
    TOP_PEDIDO:       'order_EED95916-19D7-40F7-A605-2602D4A05C7C',
    TIPO_NEGOCIACAO:  'order_87E22609-6518-4E3B-AAF8-E0A76094F4AA',
    CENTRO_RESULTADO: 'order_A91F8798-9D9A-40E5-9397-6B15405B79AA',
    NATUREZA:         'order_F8E1E00C-1529-4260-9939-A985E63BC5FC',
    NUMERO_PEDIDO:    'order_EF615ABE-883E-4FED-9823-BD795BFDED82',
    DESPESAS_COMER:   'order_9D031762-7D5A-4268-8B98-74F2F7FE62F8',
    FRETE_COMERCIAL:  'order_99B853B4-57BF-463C-8EFA-8D6883621BC0',
    ACEITA_PEDIDO:    'order_CA287899-F09A-42B1-9FB0-70DC34672BFC',
    CIF_FOB:          'order_025336C2-876C-4266-8D12-B1A84A06960A',
    TRANSPORTADORA:   'order_216E20D5-4403-485B-B112-BE15F854C9CB',
    ADESIVO_ESPECIAL: 'order_C4660917-7AF8-4FD8-81B4-EC18D4A2B66B',
    FURACAO:          'order_E3B9FABE-A1E2-4C2D-8175-7EABC70FD75D',
    HOT_STAMP:        'order_A7DC8768-BA04-4243-914C-8C3FF256C29E',
    OBSERVACOES:      'order_3F57F7F2-FE64-4BDE-A030-527E3F7B046C',
    TAXA_ENVIO:       'order_FC8A1C5F-0FE2-42C6-9F2A-29100ADE4148',
    OBS_INTERNAS:     'order_E8F7C2E6-4A42-4F9C-ABF6-AD1D1CAE7974',
    PREVISAO_ENTREGA: 'order_CFDB5326-F2D0-45B1-91F4-B2D9AA3E50EE',
    LOCAL_ORIGEM:     'order_table_product_F55E9F16-E569-4972-ABAB-B16B35F07A56',
    UNIDADE:          'order_table_product_D58B4674-A5F8-44C5-A020-5FF8697932F1',
  },
  FIXED_VALUES: {
    TOP_PEDIDO:1200233400, TIPO_NEGOCIACAO:1200092635,
    CENTRO_RESULTADO:409024361, NATUREZA:409157712, ACEITA_PEDIDO:410535471,
    CIF_FOB:410886543, TRANSPORTADORA:421756608, ADESIVO_ESPECIAL:1200121257,
    FURACAO:1200121263, HOT_STAMP:1200121255, UNIDADE:403173072,
  },
  CAMPOS_CABECALHO:['EMPRESA_SANKHYA','TOP_PEDIDO','TIPO_NEGOCIACAO','CENTRO_RESULTADO','NATUREZA','ACEITA_PEDIDO','CIF_FOB','TRANSPORTADORA','ADESIVO_ESPECIAL','FURACAO','HOT_STAMP','OBSERVACOES'],
  CAMPOS_ITEM:['LOCAL_ORIGEM','UNIDADE'],
  COL_PEDIDO:'ID do pedido', COL_CPF:'CPF do Comprador',
  COL_SKU_PRIN:'Nº de referência do SKU principal', COL_SKU_REF:'Número de referência SKU',
  COL_NOME:'Nome do Produto', COL_QTD:'Quantidade', COL_VALOR_UNIT:'Preço acordado',
  COL_COMISSAO:'Taxa de comissão bruta', COL_SERVICO:'Taxa de serviço bruta',
  COL_TAXA_ENVIO:'Taxa de envio pagas pelo comprador',
  COL_SUBTOTAL_PROD:'Subtotal do produto',
  COL_FRETE_DESC:'Desconto de Frete Aproximado',
  COL_COMISSAO_LIQ:'Taxa de comissão líquida',
  COL_SERVICO_LIQ:'Taxa de serviço líquida',
  COL_CUPOM_SHOPEE:'Cupom Shopee',
  COL_DESC_LEVE_SHOPEE:'Desconto Shopee da Leve Mais por Menos',
  COL_DESC_LEVE_VENDEDOR:'Desconto da Leve Mais por Menos do vendedor',
  COL_DESC_VENDEDOR:'Desconto do vendedor',
  COL_CUPOM_VENDEDOR:'Cupom do vendedor',
  COL_AJUSTE_COMERCIAL:'Ajuste por participação em ação comercial',
  COL_MOEDAS_SHOPEE:'Compensar Moedas Shopee',
  COL_FRETE_COMPRADOR:'Frete Pago pelo Comprador',
  COL_VALOR_TOTAL:'Valor total',
  FIELD_KEY_DESCONTO:'order_1C9E1D9D-4DFC-4F93-9FD4-E0A1E1F8E3E2',
};

// Perfis por marketplace (pedidos) — Shopee padrão; Mercado Livre só SP
const ORDERS_SOURCE_PROFILES = {
  shopee: {
    label: 'Shopee',
    OWNER_ID: 120000664,
    FIXED_OVERRIDE: { TIPO_NEGOCIACAO: 1200092635 },
  },
  mercadolivre: {
    label: 'Mercado Livre',
    OWNER_ID: 120000992,
    FIXED_OVERRIDE: { TIPO_NEGOCIACAO: 1200092510 }, // 384- MERCADO LIVRE
  },
  vtex: {
    label: 'VTEX',
    OWNER_ID: 40057493,
    FIXED_OVERRIDE: {},
  },
};

// Perfis de Owner para importação de clientes
const CLIENTS_SOURCE_PROFILES = {
  shopee:       { label: 'Shopee',       OWNER_ID: null },
  mercadolivre: { label: 'Mercado Livre', OWNER_ID: 120000992 },
};

const IPI_TABLE = {'0':0.0,'46':0.0,'44':0.0,'4':0.65,'5':1.3,'6':1.95,'7':2.0,'8':2.6,'2':3.0,'9':3.0,'45':3.25,'10':3.75,'11':3.9,'12':4.55,'1':5.0,'13':5.2,'14':5.27,'15':6.5,'16':7.5,'17':7.8,'18':8.0,'19':9.0,'20':9.75,'21':9.78,'3':10.0,'22':10.4,'23':11.25,'24':11.7,'25':12.0,'26':13.0,'27':14.3,'28':15.0,'29':15.6,'30':16.25,'31':18.81,'32':19.5,'33':20.0,'34':25.0,'35':26.0,'36':27.3,'37':29.25,'38':30.0,'39':33.86,'40':35.0,'41':39.0,'42':40.0,'43':300.0};
const IPI_FIELD_KEY = 'product_3FB50D1D-B553-4AD6-85DC-8C13F38B7100';

const VTEX_CONFIG = {
  ACCOUNT:               'larplasticos',
  CUTOFF_DATE:           '2026-04-01T00:00:00.000Z',
  CUTOFF_DISPLAY:        '31/03/2026',
  ORDERS_CUTOFF_DATE:    '2026-04-01T00:00:00.000Z',
  ORDERS_CUTOFF_DISPLAY: '31/03/2026',
};

// ══════════════════════════════════════════════════
//  Senhas por loja — hash SHA-256 (nunca texto claro)
//
//  Como gerar o hash da sua senha:
//    1. Abra o sistema no navegador
//    2. Abra o console (F12 → Console)
//    3. Digite: connectHashSenha('suaSenhaAqui')
//    4. Copie o hash e cole abaixo
//    5. Faça deploy
// ══════════════════════════════════════════════════
const AUTH_HASHES = {
  rj: '024ab2f9bbe331e45bb6d095d72153198c5c994276f41666adf4ca62263dd95d',
  ba: '024ab2f9bbe331e45bb6d095d72153198c5c994276f41666adf4ca62263dd95d',
  sp: '024ab2f9bbe331e45bb6d095d72153198c5c994276f41666adf4ca62263dd95d',
};

// Helper: rode no console para gerar um hash
// Exemplo: connectHashSenha('minhasenha123')
window.connectHashSenha = async function(senha) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(senha));
  const hex = Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2,'0')).join('');
  console.log(`%cHash SHA-256 de "${senha}":`, 'color:green;font-weight:bold');
  console.log(hex);
  console.log('%cCopie o hash acima e cole no AUTH_HASHES do config.js', 'color:gray');
  return hex;
};
