// Teste ponta a ponta: navegador real → Next.js (next start) → Supabase local.
// Pré-requisitos: `npx supabase start`, `node tests/env-local.mjs`, `npm run build`, `npm start` (porta 3000).
// A API da Meta (WhatsApp) e a da Anthropic (IA) são simuladas num servidor local na porta 4010,
// apontado por WHATSAPP_API_BASE e AI_API_BASE no .env.local de teste. Nada sai para a internet.
import { createRequire } from 'node:module'
import { createHmac } from 'node:crypto'
import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import { check, resultado, serviceClient, totp } from './helpers.mjs'
import { ADMIN, CONTAS, setup } from './setup.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const BASE = 'http://localhost:3000'
const APP_SECRET = 'segredo-local-app'
const CRON = 'segredo-local-de-teste-cron-123456'

// ---------- Servidor simulado (Meta Graph API + Anthropic)
const chamadas = { whatsapp: [], ia: [] }
const mock = createServer((req, res) => {
  let corpo = ''
  req.on('data', (c) => (corpo += c))
  req.on('end', () => {
    const json = corpo ? JSON.parse(corpo) : {}
    res.setHeader('Content-Type', 'application/json')
    if (req.url.startsWith('/v1/messages')) {
      chamadas.ia.push(json)
      res.end(JSON.stringify({
        id: 'msg_teste', type: 'message', role: 'assistant', model: json.model,
        content: [{ type: 'text', text: 'Resumo simulado: 1 orçamento aprovado no mês.' }],
        stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 },
      }))
    } else if (/\/v\d+\.\d+\/\d+\/messages$/.test(req.url)) {
      chamadas.whatsapp.push(json)
      res.end(JSON.stringify({ messaging_product: 'whatsapp', messages: [{ id: `wamid.teste${chamadas.whatsapp.length}` }] }))
    } else {
      res.statusCode = 404
      res.end('{}')
    }
  })
})
await new Promise((r) => mock.listen(4010, '127.0.0.1', r))

await setup()
const db = serviceClient()
await db.from('empresas_rfb').insert({
  cnpj: '11222333000181', cnpj_basico: '11222333', matriz: true, razao_social: 'EMPRESA TESTE LTDA', nome_fantasia: 'CLINICA TESTE',
  situacao_codigo: '02', situacao: 'ATIVA', municipio_codigo: '1389', municipio: 'FORTALEZA', uf: 'CE', bairro: 'ALDEOTA',
  cnae_principal: '8630503', fonte: 'teste', referencia_rfb: '2026-11',
})

// O teste começa sem modelo aprovado cadastrado (a configuração não é apagada pelo setup).
const { data: cfgIni } = await db.from('configuracoes').select('valor').eq('chave', 'whatsapp').single()
await db.from('configuracoes').update({ valor: { ...cfgIni.valor, template_orcamento: '' } }).eq('chave', 'whatsapp')

const chrome = ['/opt/pw-browsers/chromium', '/usr/bin/google-chrome'].find((p) => existsSync(p))
const browser = await chromium.launch(chrome && !process.env.CI ? { executablePath: chrome } : {})

async function entrar(page, conta) {
  await page.goto(`${BASE}/login`)
  await page.fill('input[name=email]', conta.email)
  await page.fill('input[name=senha]', conta.password)
  await page.click('button[type=submit]')
  await page.waitForURL('**/login/mfa')
  const el = page.locator('[data-testid=totp-secret]')
  const secret = (await el.count()) ? (await el.textContent())?.trim() : null
  await page.fill('input[name=codigo]', totp(secret))
  await page.click('button:has-text("Confirmar")')
}

const semErro = async (page) => !(await page.content()).includes('Application error')

// ---------- 1. Proteções de acesso
{
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  await page.goto(`${BASE}/admin/clientes`)
  check(page.url().endsWith('/login'), `visitante em /admin/clientes vai para /login (${page.url()})`)
  const h = (await page.request.get(`${BASE}/login`)).headers()
  check(!!h['content-security-policy'] && h['x-frame-options'] === 'DENY', 'cabeçalhos de segurança presentes')

  await page.fill('input[name=email]', ADMIN.email)
  await page.fill('input[name=senha]', 'errada')
  await page.click('button[type=submit]')
  await page.waitForURL('**/login?erro=*')
  check(page.url().includes('erro='), 'senha errada é recusada')

  await page.fill('input[name=email]', ADMIN.email)
  await page.fill('input[name=senha]', ADMIN.password)
  await page.click('button[type=submit]')
  await page.waitForURL('**/login/mfa')
  await page.goto(`${BASE}/admin`)
  check(page.url().includes('/login/mfa'), 'só com senha (sem MFA) não entra no painel')
  await ctx.close()
}
{
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  await entrar(page, CONTAS.estranho)
  await page.waitForURL('**/login?erro=*')
  check(page.url().includes('erro='), 'conta sem cadastro na equipe é recusada mesmo com MFA')
  await ctx.close()
}

// ---------- 2. Administradora: todas as páginas do menu
const ctx = await browser.newContext()
const page = await ctx.newPage()
page.on('dialog', (d) => d.accept())
await entrar(page, ADMIN)
await page.waitForURL(`${BASE}/admin`)
check((await page.textContent('body')).includes('Polar'), 'painel abre com a marca Polar')

const menu = await page.$$eval('nav a', (as) => as.map((a) => a.getAttribute('href')).filter((h) => h?.startsWith('/admin')))
check(menu.length === 13, `menu lateral tem 13 páginas (${menu.length})`)
for (const href of menu) {
  const r = await page.goto(`${BASE}${href}`)
  check(r.status() === 200 && (await semErro(page)) && page.url().endsWith(href), `página ${href} abre sem erro`)
}

// ---------- 3. Prospecção → lead
await page.goto(`${BASE}/admin/prospeccao?q=CLINICA`)
check((await page.textContent('body')).includes('CLINICA TESTE'), 'busca na prospecção encontra a empresa ativa de Fortaleza')
await page.goto(`${BASE}/admin/prospeccao/11222333000181`)
await page.click('button:has-text("Adicionar aos leads")')
await page.waitForLoadState('networkidle')
const { data: leads } = await db.from('leads').select('id, cnpj, prioridade').eq('cnpj', '11222333000181')
check(leads?.length === 1, 'empresa virou lead')
await page.goto(`${BASE}/admin/prospeccao/11222333000181`)
await page.click('button:has-text("Adicionar aos leads")').catch(() => {})
await page.waitForLoadState('networkidle')
check((await db.from('leads').select('id').eq('cnpj', '11222333000181')).data?.length === 1, 'não duplica o lead')

// ---------- 4. Orçamento: criar, PDF, WhatsApp, aprovar
await page.goto(`${BASE}/admin/orcamentos/novo`)
await page.fill('#cliente_nome', 'Clínica Teste')
await page.fill('#cliente_telefone', '(85) 99999-0000')
await page.fill('[name=item_descricao] >> nth=0', 'Split 12.000 BTUs instalado')
await page.fill('[name=item_quantidade] >> nth=0', '2')
await page.fill('[name=item_valor] >> nth=0', '1.500,00')
await page.fill('[name=mao_de_obra]', '300')
await page.fill('[name=desconto]', '100')
await page.click('button:has-text("Salvar orçamento")')
await page.waitForURL(/\/admin\/orcamentos\/[0-9a-f-]{36}/)
const orcId = page.url().split('/').pop().split('?')[0]
const { data: orc } = await db.from('orcamentos').select('numero, total, status').eq('id', orcId).single()
check(/^POLAR-\d{4}-0001$/.test(orc?.numero ?? ''), `número sequencial gerado (${orc?.numero})`)
check(Number(orc?.total) === 3200, `total calculado: 2×1500 + 300 − 100 = 3200 (${orc?.total})`)

const pdf = await page.request.get(`${BASE}/admin/orcamentos/${orcId}/pdf`)
check(pdf.status() === 200 && pdf.headers()['content-type'] === 'application/pdf' && (await pdf.body()).subarray(0, 4).toString() === '%PDF', 'PDF do orçamento gerado')

// Cliente nunca escreveu: fora da janela de 24 h a Meta exige modelo aprovado.
await page.click('button:has-text("Enviar PDF pelo WhatsApp")')
await page.waitForURL(/erro=/)
check(chamadas.whatsapp.length === 0 && (await page.textContent('body')).includes('template_orcamento'), 'fora da janela de 24 h sem modelo aprovado: não envia e explica o motivo')
const { data: cfgWa } = await db.from('configuracoes').select('valor').eq('chave', 'whatsapp').single()
await db.from('configuracoes').update({ valor: { ...cfgWa.valor, template_orcamento: 'orcamento_polar' } }).eq('chave', 'whatsapp')
await page.goto(`${BASE}/admin/orcamentos/${orcId}`)
await page.click('button:has-text("Enviar PDF pelo WhatsApp")')
await page.waitForLoadState('networkidle')
const doc = chamadas.whatsapp.find((c) => c.type === 'template')
check(doc?.to === '5585999990000' && doc.template?.name === 'orcamento_polar' && JSON.stringify(doc).includes('.pdf'), 'PDF enviado pelo modelo aprovado na API oficial do WhatsApp')
check((await db.from('orcamentos').select('status').eq('id', orcId).single()).data?.status === 'enviado', 'orçamento marcado como enviado')

await page.goto(`${BASE}/admin/orcamentos/${orcId}`)
await page.click('button:has-text("Cliente aprovou")')
await page.waitForLoadState('networkidle')
const { data: rec } = await db.from('recebimentos').select('id, valor, status').eq('orcamento_id', orcId)
check(rec?.length === 1 && Number(rec[0].valor) === 3200 && rec[0].status !== 'pago', 'aprovação cria conta a receber de R$ 3.200')

// ---------- 5. Faturamento: dar baixa
await page.goto(`${BASE}/admin/faturamento`)
await page.selectOption('select[name=forma_pagamento] >> nth=0', 'pix')
await page.click('button:has-text("Recebido") >> nth=0')
await page.waitForLoadState('networkidle')
const { data: pago } = await db.from('recebimentos').select('status, forma_pagamento').eq('orcamento_id', orcId).single()
check(pago?.status === 'pago' && pago.forma_pagamento === 'pix', 'baixa do recebimento por PIX')

// ---------- 6. WhatsApp: webhook oficial e resposta
{
  const v = await page.request.get(`${BASE}/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=token-local-verificacao&hub.challenge=42`)
  check(v.status() === 200 && (await v.text()) === '42', 'verificação do webhook da Meta')
  const corpo = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ changes: [{ field: 'messages', value: {
    messaging_product: 'whatsapp', metadata: { phone_number_id: '123456789012345' },
    contacts: [{ profile: { name: 'Cliente Novo' }, wa_id: '5585988887777' }],
    messages: [{ from: '5585988887777', id: 'wamid.entrada1', timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'Quero uma higienização' } }],
  } }] }] })
  const semAss = await page.request.post(`${BASE}/api/whatsapp/webhook`, { data: corpo, headers: { 'content-type': 'application/json' } })
  check(semAss.status() === 401, 'webhook sem assinatura é recusado')
  const ass = 'sha256=' + createHmac('sha256', APP_SECRET).update(corpo).digest('hex')
  const ok = await page.request.post(`${BASE}/api/whatsapp/webhook`, { data: corpo, headers: { 'content-type': 'application/json', 'x-hub-signature-256': ass } })
  check(ok.status() === 200, 'webhook assinado é aceito')
  const { data: rec } = await db.from('wa_mensagens').select('conteudo').eq('telefone', '5585988887777').eq('direcao', 'recebida')
  check(rec?.some((m) => m.conteudo?.includes('higienização')), 'mensagem recebida gravada no histórico')

  await page.goto(`${BASE}/admin/whatsapp`)
  check((await page.textContent('body')).includes('Cliente Novo'), 'nova conversa aparece no WhatsApp')
  await page.goto(`${BASE}/admin/whatsapp/5585988887777`)
  const antes = chamadas.whatsapp.length
  await page.fill('#wa-texto', 'Olá! Podemos agendar para amanhã.')
  await page.click('button:has-text("Enviar") >> nth=-1')
  await page.waitForLoadState('networkidle')
  const resp = chamadas.whatsapp.slice(antes).find((c) => c.to === '5585988887777' && c.type === 'text')
  check(resp?.text?.body === 'Olá! Podemos agendar para amanhã.', 'resposta enviada pela API oficial dentro da janela de 24h')
}

// ---------- 7. Agendador de mensagens
{
  const r1 = await page.request.get(`${BASE}/api/cron/mensagens`)
  check(r1.status() === 401, 'agendador sem segredo é recusado')
  const r2 = await page.request.get(`${BASE}/api/cron/mensagens`, { headers: { authorization: `Bearer ${CRON}` } })
  check(r2.status() === 200, 'agendador com segredo processa a fila')
}

// ---------- 8. Agenda
for (const visao of ['dia', 'semana', 'mes']) {
  const r = await page.goto(`${BASE}/admin/agenda?visao=${visao}`)
  check(r.status() === 200 && (await semErro(page)), `agenda na visão ${visao}`)
}

// ---------- 9. Relatórios exportados
for (const [formato, tipo] of [['pdf', 'application/pdf'], ['xlsx', 'spreadsheetml'], ['csv', 'text/csv']]) {
  const r = await page.request.get(`${BASE}/api/relatorio?formato=${formato}`)
  check(r.status() === 200 && (r.headers()['content-type'] ?? '').includes(tipo), `relatório em ${formato.toUpperCase()}`)
}
{
  const r = await page.request.get(`${BASE}/api/exportar?recurso=orcamentos&formato=csv`)
  check(r.status() === 200 && (await r.text()).includes('POLAR-'), 'exportação de orçamentos')
}

// ---------- 10. IA com dados reais (API simulada)
await page.goto(`${BASE}/admin/ia`)
await page.click('button:has-text("Gerar resumo")')
await page.waitForURL(/[?&]g=/)
check((await page.textContent('body')).includes('Resumo simulado'), 'resumo da IA aparece na tela')
check(JSON.stringify(chamadas.ia.at(-1) ?? {}).includes('dados_crm'), 'IA recebeu os dados reais do CRM')

// ---------- 11. Celular sem rolagem horizontal
{
  await page.setViewportSize({ width: 390, height: 844 })
  for (const href of ['/admin', '/admin/orcamentos', '/admin/agenda', '/admin/whatsapp', '/admin/faturamento']) {
    await page.goto(`${BASE}${href}`)
    const largura = await page.evaluate(() => document.documentElement.scrollWidth)
    check(largura <= 392, `${href} cabe na tela do celular (${largura}px)`)
  }
}
await ctx.close()

// ---------- 12. Permissões por função
{
  const c = await browser.newContext()
  const p = await c.newPage()
  await entrar(p, CONTAS.tecnico)
  await p.waitForURL(`${BASE}/admin`)
  const itens = await p.$$eval('nav a', (as) => as.map((a) => a.getAttribute('href')))
  check(!itens.includes('/admin/faturamento') && !itens.includes('/admin/despesas'), 'técnico não vê Faturamento nem Despesas no menu')
  await p.goto(`${BASE}/admin/faturamento`)
  check(p.url().includes('erro=permissao'), 'técnico é barrado em /admin/faturamento')
  await c.close()
}

await browser.close()
mock.close()
resultado()
