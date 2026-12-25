// Localiza e baixa os arquivos abertos do CNPJ publicados pela Receita Federal.
//
// A Receita publica os arquivos numa pasta compartilhada (Nextcloud), lida por WebDAV:
// uma subpasta por mês (AAAA-MM) com Empresas0-9, Estabelecimentos0-9, Municipios, Cnaes etc.
// A profundidade da pasta do mês não é fixa, por isso ela é procurada.
//
// Variáveis de ambiente (opcionais):
//   RFB_SHARE_URL  outra pasta compartilhada no mesmo formato (se a Receita mudar o endereço)
//   RFB_BASE_URL   servidor de arquivos simples, no formato <base>/<AAAA-MM>/<arquivo>.zip
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'

export const SHARE_PADRAO = 'https://arquivos.receitafederal.gov.br/public.php/dav/files/YggdBLfdninEJX9/'
const PROFUNDIDADE_MAXIMA = 4
const TENTATIVAS = 4
const MES = /^\d{4}-\d{2}$/

export const ARQUIVOS = ['Municipios.zip', 'Cnaes.zip',
  ...Array.from({ length: 10 }, (_, i) => `Estabelecimentos${i}.zip`),
  ...Array.from({ length: 10 }, (_, i) => `Empresas${i}.zip`)]

const comBarra = (u) => (u.endsWith('/') ? u : `${u}/`)
const espera = (ms) => new Promise((r) => setTimeout(r, ms))
const nomeDe = (url) => decodeURIComponent(new URL(url).pathname.replace(/\/$/, '').split('/').pop())

// Pastas públicas não têm senha. Se o servidor pedir login, o usuário é o código do compartilhamento.
function autorizacao(url) {
  const codigo = new URL(url).pathname.match(/\/dav\/files\/([^/]+)/)?.[1]
  return codigo ? { authorization: `Basic ${Buffer.from(`${codigo}:`).toString('base64')}` } : null
}

// Repete em falha de rede, 429 e 5xx. Um 4xx é resposta definitiva.
async function pedir(url, opcoes = {}) {
  let ultimo
  for (let t = 1; t <= TENTATIVAS; t++) {
    try {
      let res = await fetch(url, opcoes)
      const auth = res.status === 401 && autorizacao(url)
      if (auth) res = await fetch(url, { ...opcoes, headers: { ...opcoes.headers, ...auth } })
      if (res.ok) return res
      ultimo = new Error(`HTTP ${res.status} em ${url}`)
      if (res.status < 500 && res.status !== 429) throw Object.assign(ultimo, { definitivo: true })
    } catch (e) {
      if (e.definitivo) throw e
      ultimo = e
    }
    if (t < TENTATIVAS) await espera(500 * 2 ** t)
  }
  throw ultimo
}

export async function listarPasta(url) {
  const res = await pedir(url, { method: 'PROPFIND', headers: { depth: '1' } })
  const xml = await res.text()
  const propria = new URL(url)
  return [...xml.matchAll(/<(?:[\w-]+:)?response\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?response>/gi)]
    .map(([, bloco]) => {
      const href = bloco.match(/<(?:[\w-]+:)?href>\s*([^<]+?)\s*</i)?.[1]?.replace(/&amp;/g, '&')
      if (!href) return null
      const u = new URL(href, url)
      return { url: u.href, nome: nomeDe(u.href), pasta: /<(?:[\w-]+:)?collection\s*\/?>/i.test(bloco) }
    })
    // Só o que está dentro da pasta, no mesmo servidor.
    .filter((i) => i && new URL(i.url).origin === propria.origin
      && new URL(i.url).pathname.replace(/\/$/, '') !== propria.pathname.replace(/\/$/, ''))
}

// Procura as pastas AAAA-MM por níveis, até PROFUNDIDADE_MAXIMA.
export async function listarMeses(raiz) {
  let nivel = [comBarra(raiz)]
  for (let p = 0; p < PROFUNDIDADE_MAXIMA && nivel.length; p++) {
    const pastas = (await Promise.all(nivel.map(listarPasta))).flat().filter((i) => i.pasta)
    const meses = pastas.filter((i) => MES.test(i.nome))
    if (meses.length) return meses.sort((a, b) => b.nome.localeCompare(a.nome))
    nivel = pastas.map((i) => comBarra(i.url))
  }
  return []
}

// referencia: 'AAAA-MM' ou 'ultimo' (o mês mais recente com todos os arquivos já publicados).
export async function localizar(referencia) {
  if (referencia !== 'ultimo' && !MES.test(referencia)) throw new Error('informe o mês no formato AAAA-MM (ex.: 2026-11) ou "ultimo"')

  if (process.env.RFB_BASE_URL) {
    if (referencia === 'ultimo') throw new Error('com RFB_BASE_URL, informe o mês (AAAA-MM)')
    const base = `${comBarra(process.env.RFB_BASE_URL)}${referencia}/`
    return { referencia, pasta: base, arquivos: ARQUIVOS.map((nome) => ({ nome, url: base + nome })) }
  }

  const raiz = process.env.RFB_SHARE_URL || SHARE_PADRAO
  const meses = await listarMeses(raiz)
  if (!meses.length) throw new Error(`nenhuma pasta AAAA-MM encontrada em ${raiz}. A Receita pode ter mudado o endereço: confira em https://www.gov.br/receitafederal/dados e use RFB_SHARE_URL.`)
  const candidatos = referencia === 'ultimo' ? meses : meses.filter((m) => m.nome === referencia)
  if (!candidatos.length) throw new Error(`a Receita não tem a pasta ${referencia}. Mais recentes: ${meses.slice(0, 6).map((m) => m.nome).join(', ')}`)

  for (const mes of candidatos) {
    const itens = new Map((await listarPasta(comBarra(mes.url))).filter((i) => !i.pasta).map((i) => [i.nome.toLowerCase(), i.url]))
    const faltam = ARQUIVOS.filter((n) => !itens.has(n.toLowerCase()))
    if (!faltam.length) return { referencia: mes.nome, pasta: mes.url, arquivos: ARQUIVOS.map((nome) => ({ nome, url: itens.get(nome.toLowerCase()) })) }
    if (referencia !== 'ultimo') throw new Error(`o mês ${referencia} está incompleto na Receita. Faltam: ${faltam.join(', ')}`)
    console.warn(`AVISO: ${mes.nome} ainda está incompleto na Receita (faltam ${faltam.length} arquivos). Tentando o mês anterior.`)
  }
  throw new Error('nenhum mês completo encontrado na Receita')
}

async function baixarArquivo(url, destino) {
  for (let t = 1; ; t++) {
    try {
      const res = await pedir(url)
      const esperado = !res.headers.get('content-encoding') && Number(res.headers.get('content-length'))
      await pipeline(Readable.fromWeb(res.body), createWriteStream(`${destino}.parcial`))
      const recebido = statSync(`${destino}.parcial`).size
      if (esperado && recebido !== esperado) throw new Error(`download incompleto de ${url} (${recebido} de ${esperado} bytes)`)
      renameSync(`${destino}.parcial`, destino)
      return
    } catch (e) {
      rmSync(`${destino}.parcial`, { force: true })
      if (e.definitivo || t >= TENTATIVAS) throw e
      console.warn(`  tentativa ${t} falhou (${e.message}). Repetindo…`)
      await espera(500 * 2 ** t)
    }
  }
}

export async function baixarMes(referencia, pastaBase) {
  const origem = await localizar(referencia)
  const pasta = join(pastaBase, origem.referencia)
  mkdirSync(pasta, { recursive: true })
  for (const { nome, url } of origem.arquivos) {
    const destino = join(pasta, nome)
    if (existsSync(destino) && statSync(destino).size > 0) { console.log(`já existe: ${nome}`); continue }
    console.log(`baixando ${url}`)
    await baixarArquivo(url, destino)
  }
  return { pasta, referencia: origem.referencia, fonte: `Receita Federal do Brasil — Dados Abertos do CNPJ (${origem.referencia}) ${origem.pasta}` }
}
