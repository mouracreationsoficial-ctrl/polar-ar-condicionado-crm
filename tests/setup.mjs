// Cria as contas de teste no Supabase LOCAL. Nunca rodar contra produção.
import { execFileSync } from 'node:child_process'
import { serviceClient, localEnv } from './helpers.mjs'

const { url } = localEnv()
if (!/127\.0\.0\.1|localhost/.test(url)) throw new Error('setup.mjs só roda contra o Supabase local')

export const CONTAS = {
  admin: { email: 'admin@teste.local', password: 'Senha-de-teste-123!', papel: 'admin' },
  comercial: { email: 'comercial@teste.local', password: 'Senha-de-teste-234!', papel: 'comercial' },
  tecnico: { email: 'tecnico@teste.local', password: 'Senha-de-teste-345!', papel: 'tecnico' },
  financeiro: { email: 'financeiro@teste.local', password: 'Senha-de-teste-456!', papel: 'financeiro' },
  estranho: { email: 'estranho@teste.local', password: 'Senha-de-teste-567!', papel: null },
}
export const ADMIN = CONTAS.admin

const TABELAS = [
  'clientes', 'leads', 'interacoes', 'equipamentos', 'atendimentos', 'orcamentos', 'orcamento_contadores',
  'recebimentos', 'despesas', 'wa_conversas', 'wa_mensagens', 'mensagens_programadas', 'notificacoes',
  'geracoes_ia', 'registro_atividades', 'tecnicos', 'empresas_rfb', 'importacoes', 'equipe',
]

export async function setup() {
  const db = localEnv().db
  execFileSync('psql', [db, '-q', '-c', `set client_min_messages = warning; truncate ${TABELAS.map((t) => `public.${t}`).join(', ')} cascade`])
  const sb = serviceClient()
  for (const pasta of ['orcamentos', 'relatorios', 'marca']) {
    const { data: arqs } = await sb.storage.from('polar').list(pasta, { limit: 1000 })
    if (arqs?.length) await sb.storage.from('polar').remove(arqs.map((f) => `${pasta}/${f.name}`))
  }
  const { data: lista } = await sb.auth.admin.listUsers()
  for (const u of lista.users) await sb.auth.admin.deleteUser(u.id)
  const ids = {}
  for (const [k, c] of Object.entries(CONTAS)) {
    const { data, error } = await sb.auth.admin.createUser({ email: c.email, password: c.password, email_confirm: true })
    if (error) throw error
    ids[k] = data.user.id
    if (c.papel) {
      const { error: e } = await sb.from('equipe').insert({ user_id: data.user.id, nome: `Teste ${k}`, papel: c.papel })
      if (e) throw e
    }
  }
  return ids
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await setup()
  console.log('contas de teste criadas')
}
