// Resolve o alias "@/..." e ignora "server-only" para testar os módulos TypeScript puros com node --test.
import { existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const raiz = fileURLToPath(new URL('../../', import.meta.url))

export async function resolve(especificador, contexto, proximo) {
  if (especificador === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true }
  let alvo = especificador
  if (alvo.startsWith('@/')) alvo = pathToFileURL(raiz + alvo.slice(2)).href
  if ((alvo.startsWith('file:') || alvo.startsWith('.')) && !/\.(m?[jt]s|json)$/.test(alvo)) {
    const base = alvo.startsWith('.') ? new URL(alvo, contexto.parentURL).href : alvo
    for (const ext of ['.ts', '.tsx', '/index.ts']) if (existsSync(fileURLToPath(base + ext))) return proximo(base + ext, contexto)
  }
  return proximo(alvo, contexto)
}
