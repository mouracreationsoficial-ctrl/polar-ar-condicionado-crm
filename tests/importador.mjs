// Testa o importador da Receita com ARQUIVOS DE TESTE no mesmo formato oficial
// (CSV ; com aspas, latin1, dentro de ZIP). Os dados abaixo são fictícios e
// só existem no Supabase LOCAL de teste: nunca são gravados em produção.
import { execFileSync } from 'node:child_process'
import { createWriteStream, mkdirSync, rmSync } from 'node:fs'
import { once } from 'node:events'
import yazl from 'yazl'
import { check, localEnv, resultado, serviceClient } from './helpers.mjs'

const { url, service, db: dbUrl } = localEnv()
if (!/127\.0\.0\.1|localhost/.test(url)) throw new Error('teste só roda contra o Supabase local')

const BASE = new URL('./output/rfb-teste/', import.meta.url).pathname
const linha = (campos) => campos.map((c) => `"${c}"`).join(';')

async function zip(pasta, nome, linhas) {
  mkdirSync(pasta, { recursive: true })
  const z = new yazl.ZipFile()
  z.addBuffer(Buffer.from(linhas.map(linha).join('\r\n') + '\r\n', 'latin1'), nome.replace('.zip', '.CSV'))
  z.end()
  const out = createWriteStream(`${pasta}/${nome}`)
  z.outputStream.pipe(out)
  await once(out, 'close')
}

// Estabelecimento no layout da Receita (30 campos).
function est({ basico, ordem = '0001', dv = '00', matriz = '1', fantasia = '', situacao = '02', cnae, sec = '', uf = 'CE', mun = '1389', bairro = 'ALDEOTA', ddd = '', tel = '', email = '' }) {
  return [basico, ordem, dv, matriz, fantasia, situacao, '20200101', '00', '', '', '20150310', cnae, sec,
    'RUA', 'TESTE', '100', '', bairro, '60000000', uf, mun, ddd, tel, '', '', '', '', email, '', '']
}

async function montar(ref, estabs, empresas) {
  const pasta = `${BASE}${ref}`
  rmSync(pasta, { recursive: true, force: true })
  await zip(pasta, 'Municipios.zip', [['1389', 'FORTALEZA'], ['8909', 'FORTALEZA DOS VALOS'], ['1559', 'CAUCAIA']])
  await zip(pasta, 'Cnaes.zip', [['8630503', 'Atividade médica ambulatorial restrita a consultas'], ['4711302', 'Comércio varejista de mercadorias em geral - supermercados'], ['9602501', 'Cabeleireiros, manicure e pedicure']])
  await zip(pasta, 'Estabelecimentos0.zip', estabs)
  await zip(pasta, 'Empresas0.zip', empresas)
  return pasta
}

function importar(pasta, ...extra) {
  return execFileSync('node', ['scripts/importar-cnpj.mjs', '--pasta', pasta, ...extra], {
    env: { ...process.env, SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: service },
    encoding: 'utf8',
  })
}

execFileSync('psql', [dbUrl, '-q', '-c', 'set client_min_messages = warning; ' + 'truncate public.leads, public.empresas_rfb, public.importacoes, public.cnaes cascade'])
const db = serviceClient()

const estabs = [
  est({ basico: '11111111', dv: '91', fantasia: 'CLÍNICA TESTE', cnae: '8630503', ddd: '85', tel: '32223333', email: 'CONTATO@EXEMPLO.TESTE' }),
  est({ basico: '22222222', dv: '92', cnae: '9602501' }),                                  // fora dos segmentos
  est({ basico: '33333333', dv: '93', situacao: '08', cnae: '8610101' }),                  // baixada
  est({ basico: '44444444', dv: '94', mun: '1559', cnae: '4711302' }),                     // outro município
  est({ basico: '12ABC34D', ordem: '0002', dv: '55', matriz: '2', cnae: '4711302' }),      // CNPJ alfanumérico, filial
  est({ basico: '55555555', dv: '95', cnae: '9602501', sec: '8630503,4711302' }),          // só pelo secundário
  est({ basico: '66666666', dv: '96', situacao: '2', cnae: '8630503', bairro: 'MEIRELES' }), // situação sem zero à esquerda
]
const empresas = [
  ['11111111', 'CLÍNICA TESTE LTDA', '2062', '49', '150000,00', '03', ''],
  ['12ABC34D', 'SUPERMERCADO TESTE S.A.', '2054', '10', '5000000,00', '05', ''],
  ['55555555', 'SALÃO TESTE ME', '2135', '50', '1000,00', '01', ''],
  ['66666666', 'CONSULTÓRIO TESTE', '2135', '50', '0,00', '01', ''],
]

const pasta1 = await montar('2026-10', estabs, empresas)
const saida = importar(pasta1)
check(saida.includes('código RFB 1389'), 'importador descobre o código RFB de Fortaleza (1389) no Municipios.zip')

const { data: rows } = await db.from('empresas_rfb').select('*').order('cnpj')
const cnpjs = rows.map((r) => r.cnpj)
check(cnpjs.length === 3, `importa só ativas de Fortaleza nos segmentos prioritários (${cnpjs.join(', ')})`)
check(cnpjs.includes('11111111000191') && cnpjs.includes('12ABC34D000255') && cnpjs.includes('66666666000196'), 'inclui a clínica, o supermercado (CNPJ alfanumérico) e a situação "2"')
check(!cnpjs.includes('22222222000192') && !cnpjs.includes('33333333000193') && !cnpjs.includes('44444444000194'), 'exclui atividade não prioritária, baixada e outro município')

const clinica = rows.find((r) => r.cnpj === '11111111000191')
check(clinica.razao_social === 'CLÍNICA TESTE LTDA' && clinica.nome_fantasia === 'CLÍNICA TESTE', 'acentos (latin1) e junção com o arquivo EMPRESAS')
check(clinica.porte === 'Empresa de pequeno porte' && clinica.porte_codigo === '03', 'porte mapeado pelo código oficial')
check(clinica.telefone1 === '(85) 32223333' && clinica.email === 'contato@exemplo.teste', 'telefone com DDD e e-mail normalizado')
check(clinica.telefone2 === null, 'telefone ausente fica nulo (não disponível)')
check(clinica.segmento === 'clinicas' && clinica.situacao === 'ATIVA' && clinica.data_abertura === '2015-03-10', 'segmento, situação e data de abertura')
check(clinica.fonte.includes('Receita Federal') && clinica.referencia_rfb === '2026-10', 'fonte e referência registadas')
const mercado = rows.find((r) => r.cnpj === '12ABC34D000255')
check(mercado.matriz === false && mercado.segmento === 'supermercados' && mercado.prioridade === 'alta', `supermercado de grande porte com prioridade alta (${mercado.pontuacao})`)

const { data: cn } = await db.from('cnaes').select('codigo')
check(cn.length === 3, 'tabela de CNAEs carregada')

// Reimportar não duplica.
importar(pasta1)
const { count: n2 } = await db.from('empresas_rfb').select('*', { count: 'exact', head: true })
check(n2 === 3, 'reimportação atualiza sem duplicar')

// Com --secundarios entra o salão que tem CNAE secundário de clínica.
importar(pasta1, '--secundarios')
const { count: n3 } = await db.from('empresas_rfb').select('*', { count: 'exact', head: true })
check(n3 === 4, 'opção --secundarios considera CNAEs secundários')

// Nova referência sem a clínica: ela é marcada, não apagada.
const pasta2 = await montar('2026-11', estabs.filter((e) => e[0] !== '11111111'), empresas)
importar(pasta2, '--secundarios')
const { data: c2 } = await db.from('empresas_rfb').select('situacao').eq('cnpj', '11111111000191').single()
check(c2.situacao === 'NÃO CONSTA COMO ATIVA em 2026-11', 'empresa que deixou de constar como ativa é marcada, nunca apagada')

const { data: imps } = await db.from('importacoes').select('status, importados').order('iniciado_em')
check(imps.length === 4 && imps.every((i) => i.status === 'concluida'), 'cada importação fica registada como concluída')

// Modo seco não grava.
const seco = importar(pasta2, '--seco')
check(seco.includes('[--seco]'), 'modo --seco só mostra o resumo')

resultado()
