// Testes de segurança e regras de negócio direto na API do Supabase local (sem o Next.js).
import { createClient } from '@supabase/supabase-js'
import { anonClient, check, localEnv, resultado, serviceClient, totp } from './helpers.mjs'
import { CONTAS, setup } from './setup.mjs'

const { url, anon } = localEnv()
await setup()
const svc = serviceClient()

async function entrar(conta, mfa = true) {
  const c = createClient(url, anon, { auth: { persistSession: false } })
  const { error } = await c.auth.signInWithPassword({ email: conta.email, password: conta.password })
  if (error) throw error
  if (mfa) {
    const { data: enr, error: e1 } = await c.auth.mfa.enroll({ factorType: 'totp' })
    if (e1) throw e1
    const { error: e2 } = await c.auth.mfa.challengeAndVerify({ factorId: enr.id, code: totp(enr.totp.secret) })
    if (e2) throw e2
  }
  return c
}
const vazio = (r) => (r.data ?? []).length === 0

// Dados de base (service_role)
const { data: cli, error: eCli } = await svc.from('clientes').insert({ nome: 'Clínica Teste', documento: '11.222.333/0001-81', whatsapp: '(85) 98888-7777', consentimento_whatsapp: true }).select().single()
if (eCli) throw eCli
const { error: eEmp } = await svc.from('empresas_rfb').insert({
  cnpj: '11222333000181', cnpj_basico: '11222333', matriz: true, razao_social: 'EMPRESA TESTE LTDA', nome_fantasia: 'CLINICA TESTE',
  situacao_codigo: '02', situacao: 'ATIVA', municipio_codigo: '1389', municipio: 'FORTALEZA', uf: 'CE', cnae_principal: '8630503', fonte: 'teste', referencia_rfb: '2026-11',
})
if (eEmp) throw eEmp
await svc.from('recebimentos').insert({ descricao: 'Serviço', valor: 100, vencimento: '2026-12-10' })

// 1. Anônimo não vê nada
const a = anonClient()
for (const t of ['clientes', 'leads', 'orcamentos', 'recebimentos', 'despesas', 'empresas_rfb', 'wa_mensagens', 'configuracoes', 'equipe', 'registro_atividades', 'geracoes_ia']) {
  check(vazio(await a.from(t).select('*')), `anônimo lê 0 linhas de ${t}`)
}
check(!!(await a.rpc('painel')).error, 'anônimo não executa painel()')
check(!!(await a.from('leads').insert({ nome: 'hack' })).error, 'anônimo não cria leads')

// 2. Mesma mensagem para e-mail inexistente e senha errada
const c1 = createClient(url, anon, { auth: { persistSession: false } })
const e1 = await c1.auth.signInWithPassword({ email: 'naoexiste@teste.local', password: 'x' })
const e2 = await c1.auth.signInWithPassword({ email: CONTAS.admin.email, password: 'errada' })
check(e1.error?.message === e2.error?.message, 'mesma mensagem para e-mail inexistente e senha errada')

// 3. Sem MFA (aal1) não acessa
const semMfa = await entrar(CONTAS.admin, false)
check(vazio(await semMfa.from('clientes').select('*')), 'admin sem MFA (aal1) lê 0 clientes')
check(!!(await semMfa.from('clientes').insert({ nome: 'x' })).error, 'admin sem MFA não cria clientes')

// 4. Conta fora da equipe, mesmo com MFA, não acessa
const est = await entrar(CONTAS.estranho)
check(vazio(await est.from('clientes').select('*')), 'conta fora da equipe lê 0 clientes')
const estId = (await est.auth.getUser()).data.user.id
check(!!(await est.from('equipe').insert({ user_id: estId, nome: 'eu', papel: 'admin' })).error, 'conta fora da equipe não se promove a admin')

// 5. Papéis
const adm = await entrar(CONTAS.admin)
const com = await entrar(CONTAS.comercial)
const tec = await entrar(CONTAS.tecnico)
const fin = await entrar(CONTAS.financeiro)

check((await com.from('clientes').select('*')).data?.length === 1, 'comercial lê clientes')
check((await com.from('empresas_rfb').select('cnpj')).data?.length === 1, 'comercial lê a base da Receita')
check(!!(await com.from('empresas_rfb').insert({ cnpj: '99888777000166', cnpj_basico: '99888777', matriz: true, situacao_codigo: '02', situacao: 'ATIVA', municipio_codigo: '1389', municipio: 'FORTALEZA', uf: 'CE', fonte: 'x', referencia_rfb: 'x' })).error, 'equipe não grava direto na base da Receita')
check(vazio(await com.from('recebimentos').select('*')), 'comercial NÃO vê recebimentos')
check(vazio(await tec.from('recebimentos').select('*')), 'técnico NÃO vê recebimentos')
check((await fin.from('recebimentos').select('*')).data?.length === 1, 'financeiro vê recebimentos')
check(!!(await com.from('despesas').insert({ descricao: 'x', categoria: 'outros', valor: 1 })).error, 'comercial NÃO lança despesas')
check(!(await fin.from('despesas').insert({ descricao: 'Gás R410', categoria: 'materiais', valor: 50 })).error, 'financeiro lança despesas')
const pCom = (await com.rpc('painel')).data
check(pCom && pCom.financeiro_visivel === false && pCom.faturamento_mes === undefined, 'painel do comercial não traz valores financeiros')
const pFin = (await fin.rpc('painel')).data
check(pFin && pFin.financeiro_visivel === true && pFin.faturamento_mes !== undefined, 'painel do financeiro traz valores financeiros')
check(vazio(await com.from('configuracoes').update({ valor: {} }).eq('chave', 'empresa').select()), 'comercial NÃO altera configurações')
check((await adm.from('configuracoes').select('valor').eq('chave', 'empresa').single()).data?.valor?.nome === 'Polar Ar Condicionado', 'configuração da empresa intacta')
check(!(await adm.from('configuracoes').update({ valor: { nome: 'Polar Ar Condicionado', cidade: 'Fortaleza - CE' } }).eq('chave', 'empresa')).error, 'admin altera configurações')
check(vazio(await com.from('equipe').update({ papel: 'admin' }).eq('papel', 'comercial').select()), 'comercial NÃO se promove a admin')
check(vazio(await tec.from('clientes').delete().eq('id', cli.id).select()), 'técnico NÃO apaga clientes')

// 6. Normalização e validações do banco
const c2 = (await svc.from('clientes').select('documento, whatsapp').eq('id', cli.id).single()).data
check(c2.documento === '11222333000181' && c2.whatsapp === '5585988887777', `cliente normalizado (${c2.documento}, ${c2.whatsapp})`)
check(!!(await com.from('clientes').insert({ nome: 'Dup', documento: '11222333000181' })).error, 'CNPJ duplicado em clientes é recusado')
check(!!(await com.from('leads').insert({ nome: 'L', cnpj: '123' })).error, 'lead com CNPJ mal formado é recusado')

// 7. Leads a partir da Receita (sem duplicar)
const r1 = await com.rpc('empresas_para_leads', { p_cnpjs: ['11222333000181'] })
const r2 = await com.rpc('empresas_para_leads', { p_cnpjs: ['11222333000181'] })
check(r1.data?.[0]?.criados === 1 && r2.data?.[0]?.criados === 0 && r2.data?.[0]?.ja_existiam === 1, `converter empresa em lead não duplica (${JSON.stringify(r1.data ?? r1.error)} ${JSON.stringify(r2.data ?? r2.error)})`)
const lead = (await com.from('leads').select('*').eq('cnpj', '11222333000181').single()).data
check(lead && lead.origem === 'Receita Federal (CNPJ)' && lead.etapa === 'identificada', `lead criado da Receita (${lead?.origem}, ${lead?.etapa}, ${lead?.prioridade})`)

// 8. Orçamento: número sequencial, totais, aprovação gera recebimento
const itens = [{ tipo: 'servico', descricao: 'Higienização split 12000', quantidade: 2, valor_unitario: 150 }]
const o1 = await com.from('orcamentos').insert({ cliente_id: cli.id, cliente_nome: 'Clínica Teste', itens, mao_de_obra: 50, deslocamento: 20, desconto: 10 }).select().single()
check(!o1.error && /^POLAR-\d{4}-0001$/.test(o1.data?.numero), `orçamento numerado (${o1.data?.numero ?? o1.error?.message})`)
check(Number(o1.data?.total) === 360, `total calculado no banco (${o1.data?.total})`)
const o2 = await com.from('orcamentos').insert({ cliente_nome: 'Outro', itens }).select('numero').single()
check(/0002$/.test(o2.data?.numero ?? ''), `segundo orçamento numerado em sequência (${o2.data?.numero})`)
check(!!(await com.from('orcamentos').insert({ cliente_nome: 'X', itens: [{ descricao: '', quantidade: 1, valor_unitario: 1 }] })).error, 'item sem descrição é recusado')
check(!!(await com.from('orcamentos').insert({ cliente_nome: 'X', itens, desconto: 99999 })).error, 'desconto maior que o total é recusado')
await com.from('orcamentos').update({ status: 'enviado' }).eq('id', o1.data.id)
await com.from('orcamentos').update({ status: 'aprovado' }).eq('id', o1.data.id)
const rec = (await svc.from('recebimentos').select('valor, status').eq('orcamento_id', o1.data.id)).data
check(rec?.length === 1 && Number(rec[0].valor) === 360 && rec[0].status === 'pendente', 'aprovação gera uma conta a receber no valor do orçamento')
const o1b = (await svc.from('orcamentos').select('enviado_em, respondido_em').eq('id', o1.data.id).single()).data
check(!!(o1b.enviado_em && o1b.respondido_em), 'datas de envio e resposta registradas')

// 9. Atendimento finalizado atualiza a manutenção do cliente
await svc.from('clientes').update({ periodicidade_manutencao_meses: 6 }).eq('id', cli.id)
const at = await tec.from('atendimentos').insert({ cliente_id: cli.id, tipo: 'manutencao_preventiva', inicio: new Date().toISOString(), status: 'agendado' }).select().single()
check(!at.error, `técnico agenda atendimento ${at.error?.message ?? ''}`)
check(!!(await tec.from('atendimentos').insert({ tipo: 'reparo', status: 'agendado' })).error, 'atendimento agendado sem data é recusado')
await tec.from('atendimentos').update({ status: 'finalizado' }).eq('id', at.data?.id)
const c3 = (await svc.from('clientes').select('ultima_manutencao, proxima_manutencao').eq('id', cli.id).single()).data
check(!!c3.ultima_manutencao && c3.proxima_manutencao > c3.ultima_manutencao, `manutenção do cliente atualizada (${c3.ultima_manutencao} → ${c3.proxima_manutencao})`)

// 10. Lembretes de manutenção respeitam consentimento e não duplicam
const em5 = new Date(Date.now() + 5 * 86400e3).toISOString().slice(0, 10)
await svc.from('clientes').update({ proxima_manutencao: em5 }).eq('id', cli.id)
await svc.from('clientes').insert({ nome: 'Sem consentimento', whatsapp: '85977776666', proxima_manutencao: em5 })
const g1 = await com.rpc('gerar_lembretes_manutencao', { p_dias_antes: 7 })
const g2 = await com.rpc('gerar_lembretes_manutencao', { p_dias_antes: 7 })
check(g1.data === 1 && g2.data === 0, `lembrete só para quem consentiu e sem duplicar (${g1.data ?? g1.error?.message}, ${g2.data})`)
await svc.from('clientes').update({ opt_out_whatsapp: true }).eq('id', cli.id)
await svc.from('mensagens_programadas').update({ status: 'cancelada' }).eq('cliente_id', cli.id)
check((await com.rpc('gerar_lembretes_manutencao', { p_dias_antes: 7 })).data === 0, 'cliente com opt-out não recebe lembrete')
check(!!(await com.rpc('reservar_mensagens', { p_limite: 5 })).error, 'equipe não reserva a fila (só o servidor)')

// 11. Relatório e auditoria
const rel = await fin.rpc('relatorio', { p_inicio: '2026-01-01', p_fim: '2026-12-31' })
check(!rel.error && rel.data.orcamentos_aprovados === 1 && Number(rel.data.taxa_conversao) === 100, `relatório calcula conversão (${rel.data?.taxa_conversao ?? rel.error?.message})`)
check(!!(await fin.rpc('relatorio', { p_inicio: '2026-12-31', p_fim: '2026-01-01' })).error, 'período invertido é recusado')
const aud = (await adm.from('registro_atividades').select('tabela, acao').eq('tabela', 'orcamentos')).data ?? []
check(aud.length >= 3, `alterações de orçamentos ficam no registro de atividades (${aud.length})`)
check(vazio(await com.from('registro_atividades').select('*')), 'só admin lê o registro de atividades')

// 12. Storage privado
const pdf = Buffer.from('%PDF-1.4\n%teste\n')
const upOk = await com.storage.from('polar').upload('orcamentos/teste.pdf', pdf, { contentType: 'application/pdf' })
check(!upOk.error, `equipe guarda PDF no bucket privado ${upOk.error?.message ?? ''}`)
check(!!(await com.storage.from('polar').upload('outros/x.pdf', pdf, { contentType: 'application/pdf' })).error, 'pasta fora das permitidas é recusada')
check(!!(await com.storage.from('polar').upload('orcamentos/x.html', Buffer.from('<script>'), { contentType: 'text/html' })).error, 'HTML recusado no bucket')
check(!!(await anonClient().storage.from('polar').download('orcamentos/teste.pdf')).error, 'anônimo não baixa PDFs')
check(!!(await est.storage.from('polar').download('orcamentos/teste.pdf')).error, 'conta fora da equipe não baixa PDFs')
check(!(await com.from('geracoes_ia').insert({ tipo: 'teste', resposta: 'x' })).error, 'equipe registra gerações de IA')

resultado()
