#!/usr/bin/env node
// =====================================================================
// Importador oficial: dados abertos do CNPJ (Receita Federal do Brasil)
// → tabela empresas_rfb do Polar CRM.
//
// Só importa estabelecimentos com situação cadastral ATIVA (código 02),
// UF CE e município FORTALEZA. O código do município é o da tabela de
// municípios da própria Receita (arquivo Municipios.zip), que NÃO é o
// código IBGE (2304400). O script descobre o código no arquivo e avisa se
// for diferente do esperado (1389).
//
// Uso:
//   node scripts/importar-cnpj.mjs --pasta ./dados-rfb/2026-11 --referencia 2026-11
//   node scripts/importar-cnpj.mjs --baixar 2026-11            (baixa da Receita e importa)
// Opções:
//   --todos-cnaes        importa todas as atividades (por padrão, só os segmentos prioritários)
//   --secundarios        também aceita empresa cujo CNAE secundário seja de um segmento prioritário
//   --seco               lê e filtra, mas não grava nada (mostra o resumo)
//   --municipio NOME     padrão FORTALEZA      --uf UF   padrão CE
//   --codigo-municipio C força o código RFB do município
// Variáveis de ambiente (nunca coloque no código):
//   SUPABASE_URL (ou NEXT_PUBLIC_SUPABASE_URL) e SUPABASE_SERVICE_ROLE_KEY
//   RFB_BASE_URL (opcional) padrão https://arquivos.receitafederal.gov.br/dados/cnpj/dados_abertos_cnpj
// =====================================================================
import { createWriteStream, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { parseArgs } from 'node:util'
import yauzl from 'yauzl'
import { createClient } from '@supabase/supabase-js'

const CODIGO_FORTALEZA_RFB = '1389'
const SITUACOES = { '01': 'NULA', '02': 'ATIVA', '03': 'SUSPENSA', '04': 'INAPTA', '08': 'BAIXADA' }
const PORTES = { '00': 'Não informado', '01': 'Micro empresa', '03': 'Empresa de pequeno porte', '05': 'Demais' }
const LOTE = 500

const { values: op } = parseArgs({
  options: {
    pasta: { type: 'string' },
    referencia: { type: 'string' },
    baixar: { type: 'string' },
    'todos-cnaes': { type: 'boolean', default: false },
    secundarios: { type: 'boolean', default: false },
    seco: { type: 'boolean', default: false },
    municipio: { type: 'string', default: 'FORTALEZA' },
    uf: { type: 'string', default: 'CE' },
    'codigo-municipio': { type: 'string' },
  },
})

function sair(msg) {
  console.error(`ERRO: ${msg}`)
  process.exit(1)
}

// ---------- Leitura dos ZIP da Receita (CSV ; com aspas, latin1) ------
export function parseLinha(linha) {
  const campos = []
  let atual = ''
  let aspas = false
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i]
    if (aspas) {
      if (c === '"') {
        if (linha[i + 1] === '"') { atual += '"'; i++ } else aspas = false
      } else atual += c
    } else if (c === '"') aspas = true
    else if (c === ';') { campos.push(atual); atual = '' }
    else atual += c
  }
  campos.push(atual)
  return campos.map((s) => s.trim())
}

function abrirZip(caminho) {
  return new Promise((ok, falha) => {
    yauzl.open(caminho, { lazyEntries: true }, (err, zip) => {
      if (err) return falha(err)
      zip.readEntry()
      zip.on('entry', (entry) => {
        if (/\/$/.test(entry.fileName)) return zip.readEntry()
        zip.openReadStream(entry, (e2, stream) => (e2 ? falha(e2) : ok({ stream, zip })))
      })
      zip.on('error', falha)
    })
  })
}

async function* linhasDoZip(caminho) {
  const { stream, zip } = await abrirZip(caminho)
  const dec = new TextDecoder('latin1')
  let resto = ''
  for await (const pedaco of stream) {
    resto += dec.decode(pedaco, { stream: true })
    let i
    while ((i = resto.indexOf('\n')) >= 0) {
      const l = resto.slice(0, i).replace(/\r$/, '')
      resto = resto.slice(i + 1)
      if (l) yield parseLinha(l)
    }
  }
  resto += dec.decode()
  if (resto.trim()) yield parseLinha(resto.replace(/\r$/, ''))
  zip.close()
}

function arquivos(pasta, prefixo) {
  return readdirSync(pasta)
    .filter((f) => f.toLowerCase().startsWith(prefixo.toLowerCase()) && f.toLowerCase().endsWith('.zip'))
    .sort()
    .map((f) => join(pasta, f))
}

const semAcento = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim()
const vazio = (s) => (s === undefined || s === null || s.trim() === '' ? null : s.trim())
function data(s) {
  const d = vazio(s)
  if (!d || !/^\d{8}$/.test(d) || d === '00000000') return null
  const iso = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`
  return Number.isNaN(Date.parse(iso)) ? null : iso
}
function telefone(ddd, num) {
  const n = (num || '').replace(/\D/g, '')
  if (!n) return null
  const d = (ddd || '').replace(/\D/g, '')
  return d ? `(${d}) ${n}` : n
}

// ---------- Download (opcional) ---------------------------------------
async function baixar(referencia) {
  if (!/^\d{4}-\d{2}$/.test(referencia)) sair('--baixar espera o mês no formato AAAA-MM (ex.: 2026-11)')
  const base = (process.env.RFB_BASE_URL || 'https://arquivos.receitafederal.gov.br/dados/cnpj/dados_abertos_cnpj').replace(/\/$/, '')
  const pasta = resolve('dados-rfb', referencia)
  mkdirSync(pasta, { recursive: true })
  const nomes = ['Municipios.zip', 'Cnaes.zip',
    ...Array.from({ length: 10 }, (_, i) => `Estabelecimentos${i}.zip`),
    ...Array.from({ length: 10 }, (_, i) => `Empresas${i}.zip`)]
  for (const nome of nomes) {
    const destino = join(pasta, nome)
    if (existsSync(destino) && statSync(destino).size > 0) { console.log(`já existe: ${nome}`); continue }
    const url = `${base}/${referencia}/${nome}`
    console.log(`baixando ${url}`)
    const res = await fetch(url)
    if (!res.ok || !res.body) sair(`falha ao baixar ${url} (HTTP ${res.status}). Verifique o endereço atual em https://dados.gov.br (CNPJ) e use RFB_BASE_URL.`)
    await pipeline(Readable.fromWeb(res.body), createWriteStream(`${destino}.parcial`))
    const { renameSync } = await import('node:fs')
    renameSync(`${destino}.parcial`, destino)
  }
  return { pasta, fonte: `${base}/${referencia}/` }
}

// ---------- Programa principal ----------------------------------------
async function main() {
  let pasta = op.pasta && resolve(op.pasta)
  let referencia = op.referencia
  let fonte
  if (op.baixar) {
    const r = await baixar(op.baixar)
    pasta = r.pasta
    referencia = op.baixar
    fonte = r.fonte
  }
  if (!pasta || !existsSync(pasta)) sair('indique --pasta com os ZIP da Receita, ou --baixar AAAA-MM')
  if (!referencia) referencia = pasta.split(/[\\/]/).filter(Boolean).pop()
  fonte ??= `Receita Federal do Brasil — Dados Abertos do CNPJ (${referencia})`

  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
  const chave = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!op.seco && (!url || !chave)) sair('defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (ou use --seco)')
  const db = op.seco ? null : createClient(url, chave, { auth: { persistSession: false } })

  // 1. Município: código da tabela da própria Receita.
  const municipioNome = semAcento(op.municipio)
  let codigo = op['codigo-municipio']
  const [zipMun] = arquivos(pasta, 'Municipios')
  if (!codigo) {
    if (!zipMun) sair('Municipios.zip não encontrado na pasta')
    const achados = []
    for await (const [cod, nome] of linhasDoZip(zipMun)) if (semAcento(nome || '') === municipioNome) achados.push(cod)
    if (achados.length !== 1) sair(`município "${municipioNome}" encontrado ${achados.length} vez(es) em Municipios.zip: ${achados.join(', ')}. Use --codigo-municipio.`)
    codigo = achados[0]
  }
  console.log(`Município ${municipioNome}: código RFB ${codigo} (o código IBGE 2304400 não é usado nos arquivos da Receita).`)
  if (municipioNome === 'FORTALEZA' && codigo !== CODIGO_FORTALEZA_RFB)
    console.warn(`AVISO: o código esperado para Fortaleza era ${CODIGO_FORTALEZA_RFB}. Confira o arquivo de municípios desta referência.`)

  // 2. CNAEs (tabela de descrições).
  const cnaes = new Map()
  const [zipCnae] = arquivos(pasta, 'Cnaes')
  if (zipCnae) for await (const [cod, desc] of linhasDoZip(zipCnae)) if (cod) cnaes.set(cod, desc)
  console.log(`CNAEs lidos: ${cnaes.size}`)

  // 3. Prefixos de CNAE dos segmentos prioritários (do próprio banco).
  let prefixos = null
  if (!op['todos-cnaes']) {
    const leitor = db ?? (url && chave ? createClient(url, chave, { auth: { persistSession: false } }) : null)
    if (leitor) {
      const { data: seg, error } = await leitor.from('segmento_cnaes').select('prefixo')
      if (error) sair(`não foi possível ler segmento_cnaes: ${error.message}`)
      prefixos = seg.map((s) => s.prefixo)
    } else {
      console.warn('AVISO: sem acesso ao banco no modo --seco; o filtro de segmentos não foi aplicado.')
    }
  }
  const prioritario = (cnae) => !prefixos || prefixos.some((p) => (cnae || '').startsWith(p))

  let importacaoId = null
  if (db) {
    const { data: imp, error } = await db.from('importacoes').insert({
      referencia, fonte, municipio_codigo: codigo, municipio_nome: municipioNome,
      filtro_cnae: prefixos ? 'segmentos prioritários' : 'todos',
    }).select('id').single()
    if (error) sair(`não foi possível registar a importação: ${error.message}`)
    importacaoId = imp.id
  }

  try {
    // 4. Estabelecimentos.
    const estab = new Map()
    let lidos = 0
    const zipsEst = arquivos(pasta, 'Estabelecimentos')
    if (!zipsEst.length) throw new Error('nenhum Estabelecimentos*.zip na pasta')
    for (const z of zipsEst) {
      for await (const c of linhasDoZip(z)) {
        lidos++
        if (lidos % 1_000_000 === 0) console.log(`  ${lidos.toLocaleString('pt-BR')} linhas lidas…`)
        const situacao = (c[5] || '').padStart(2, '0')
        if (situacao !== '02' || c[19] !== op.uf || c[20] !== codigo) continue
        const secundarios = vazio(c[12]) ? c[12].split(',').map((s) => s.trim()).filter(Boolean) : []
        if (!prioritario(c[11]) && !(op.secundarios && secundarios.some(prioritario))) continue
        const cnpj = `${c[0]}${c[1]}${c[2]}`.toUpperCase()
        if (!/^[0-9A-Z]{12}[0-9]{2}$/.test(cnpj)) continue
        const email = vazio(c[27])?.toLowerCase() ?? null
        estab.set(cnpj, {
          cnpj, cnpj_basico: c[0].toUpperCase(), matriz: c[3] === '1',
          nome_fantasia: vazio(c[4]), situacao_codigo: situacao, situacao: SITUACOES[situacao],
          data_situacao: data(c[6]), data_abertura: data(c[10]),
          cnae_principal: vazio(c[11]), cnaes_secundarios: secundarios,
          tipo_logradouro: vazio(c[13]), logradouro: vazio(c[14]), numero: vazio(c[15]),
          complemento: vazio(c[16]), bairro: vazio(c[17]), cep: vazio(c[18]),
          uf: c[19], municipio_codigo: c[20], municipio: municipioNome,
          telefone1: telefone(c[21], c[22]), telefone2: telefone(c[23], c[24]),
          email: email && email.includes('@') ? email : null,
          fonte, referencia_rfb: referencia, importacao_id: importacaoId,
          atualizado_rfb_em: new Date().toISOString(),
        })
      }
    }
    console.log(`Estabelecimentos lidos: ${lidos}. Ativos em ${municipioNome}/${op.uf} no filtro: ${estab.size}`)

    // 5. Empresas: razão social, natureza, capital, porte.
    const basicos = new Map()
    for (const e of estab.values()) basicos.set(e.cnpj_basico, null)
    for (const z of arquivos(pasta, 'Empresas')) {
      for await (const c of linhasDoZip(z)) {
        const b = (c[0] || '').toUpperCase()
        if (!basicos.has(b)) continue
        const capital = Number((c[4] || '').replace(/\./g, '').replace(',', '.'))
        const porte = (c[5] || '').padStart(2, '0')
        basicos.set(b, {
          razao_social: vazio(c[1]), natureza_juridica: vazio(c[2]),
          capital_social: Number.isFinite(capital) ? capital : null,
          porte_codigo: PORTES[porte] ? porte : null, porte: PORTES[porte] ?? 'Não informado',
        })
      }
    }

    const linhas = [...estab.values()].map((e) => ({
      ...e,
      ...(basicos.get(e.cnpj_basico) ?? { razao_social: null, porte_codigo: null, porte: 'Não informado' }),
    }))

    if (!db) {
      console.log(`[--seco] ${linhas.length} empresas seriam importadas. Exemplo:`, linhas[0] ?? 'nenhuma')
      return
    }

    // 6. Grava em lotes (upsert pelo CNPJ: reimportar atualiza, não duplica).
    if (cnaes.size) {
      const lista = [...cnaes].map(([codigo, descricao]) => ({ codigo, descricao }))
      for (let i = 0; i < lista.length; i += LOTE) {
        const { error } = await db.from('cnaes').upsert(lista.slice(i, i + LOTE), { onConflict: 'codigo' })
        if (error) throw new Error(`cnaes: ${error.message}`)
      }
    }
    let gravados = 0
    for (let i = 0; i < linhas.length; i += LOTE) {
      const { error } = await db.from('empresas_rfb').upsert(linhas.slice(i, i + LOTE), { onConflict: 'cnpj' })
      if (error) throw new Error(`empresas_rfb: ${error.message}`)
      gravados += Math.min(LOTE, linhas.length - i)
      if (gravados % 10000 < LOTE) console.log(`  ${gravados} gravadas…`)
    }

    // 7. Quem estava na base e não aparece como ativo nesta referência é marcado (nunca apagado).
    const { data: fora, error: e7 } = await db.from('empresas_rfb')
      .update({ situacao: `NÃO CONSTA COMO ATIVA em ${referencia}`, situacao_codigo: '--' })
      .eq('municipio_codigo', codigo).neq('referencia_rfb', referencia).select('cnpj')
    if (e7) throw new Error(`marcação de inativas: ${e7.message}`)

    await db.from('importacoes').update({
      status: 'concluida', lidos, importados: gravados, concluido_em: new Date().toISOString(),
    }).eq('id', importacaoId)
    console.log(`Concluído: ${gravados} empresas importadas/atualizadas; ${fora.length} marcadas como não ativas nesta referência.`)
  } catch (e) {
    if (db) await db.from('importacoes').update({ status: 'falhou', erro: String(e.message || e), concluido_em: new Date().toISOString() }).eq('id', importacaoId)
    sair(e.message || String(e))
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main()
