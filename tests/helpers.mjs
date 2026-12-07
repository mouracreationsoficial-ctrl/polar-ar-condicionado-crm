import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

// Lê as chaves do Supabase LOCAL (supabase status). Só para testes.
export function localEnv() {
  const env = JSON.parse(readFileSync(new URL('./output/status.json', import.meta.url), 'utf8'))
  return { url: env.API_URL, anon: env.ANON_KEY, service: env.SERVICE_ROLE_KEY, db: env.DB_URL }
}

export function serviceClient() {
  const { url, service } = localEnv()
  return createClient(url, service, { auth: { persistSession: false } })
}

export function anonClient() {
  const { url, anon } = localEnv()
  return createClient(url, anon, { auth: { persistSession: false } })
}

function base32Decode(s) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const c of s.replace(/=+$/, '').toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, '0')
  const bytes = []
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(bytes)
}

export function totp(secret, offsetSteps = 0) {
  const counter = Math.floor(Date.now() / 1000 / 30) + offsetSteps
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64BE(BigInt(counter))
  const h = createHmac('sha1', base32Decode(secret)).update(buf).digest()
  const o = h[h.length - 1] & 0xf
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]
  return String(n % 1_000_000).padStart(6, '0')
}

let falhas = 0
export function check(cond, msg) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`)
  if (!cond) falhas++
}
export function resultado() {
  console.log(falhas ? `\n${falhas} verificação(ões) falharam` : '\nTodas as verificações passaram')
  process.exitCode = falhas ? 1 : 0
}

// PNG 8x8 roxo válido
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGNYk/YfK2IYlBIAAvR3gZ6sWgYAAAAASUVORK5CYII=',
  'base64',
)
