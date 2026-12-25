import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ARQUIVOS, baixarMes, localizar } from '../../scripts/receita.mjs'

// Simula a pasta compartilhada da Receita (Nextcloud/WebDAV).
const RAIZ = '/public.php/dav/files/TOKEN/'
let servidor, pastas, exigirLogin, falhasRestantes
const response = (href, pasta) => `<d:response><d:href>${href}</d:href><d:propstat><d:prop><d:resourcetype>${pasta ? '<d:collection/>' : ''}</d:resourcetype></d:prop></d:propstat></d:response>`

before(async () => {
  servidor = createServer((req, res) => {
    if (exigirLogin && req.headers.authorization !== `Basic ${Buffer.from('TOKEN:').toString('base64')}`) return res.writeHead(401).end()
    if (req.method === 'PROPFIND') {
      const filhos = pastas[req.url]
      if (!filhos) return res.writeHead(404).end()
      return res.writeHead(207).end(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${response(req.url, true)}${filhos.map((f) => response(req.url + f, f.endsWith('/'))).join('')}</d:multistatus>`)
    }
    if (falhasRestantes-- > 0) return res.writeHead(503).end()
    res.end(`conteudo de ${req.url}`)
  })
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok))
  process.env.RFB_SHARE_URL = `http://127.0.0.1:${servidor.address().port}${RAIZ}`
})
after(() => { servidor.close(); delete process.env.RFB_SHARE_URL })
beforeEach(() => {
  exigirLogin = false
  falhasRestantes = 0
  pastas = {
    [RAIZ]: ['2026-10/', '2026-11/', '2026-12/', 'leia-me.txt'],
    [`${RAIZ}2026-10/`]: [...ARQUIVOS],
    [`${RAIZ}2026-11/`]: [...ARQUIVOS, 'Socios0.zip'],
    [`${RAIZ}2026-12/`]: ['Municipios.zip'],
  }
})

test('"ultimo" pula o mês ainda incompleto', async () => {
  const r = await localizar('ultimo')
  assert.equal(r.referencia, '2026-11')
  assert.equal(r.arquivos.length, ARQUIVOS.length)
})

test('encontra o mês em pastas aninhadas e com login pedido pelo servidor', async () => {
  exigirLogin = true
  pastas = {
    [RAIZ]: ['Dados/'], [`${RAIZ}Dados/`]: ['CNPJ/'], [`${RAIZ}Dados/CNPJ/`]: ['2026-11/'],
    [`${RAIZ}Dados/CNPJ/2026-11/`]: [...ARQUIVOS],
  }
  assert.ok((await localizar('2026-11')).pasta.endsWith('/Dados/CNPJ/2026-11/'))
})

test('explica mês inexistente, incompleto e formato inválido', async () => {
  await assert.rejects(localizar('2026-01'), /não tem a pasta 2026-01.*2026-12/)
  await assert.rejects(localizar('2026-12'), /incompleto.*Estabelecimentos0/)
  await assert.rejects(localizar('novembro'), /AAAA-MM/)
})

test('baixa todos os arquivos e repete quando o servidor falha', async () => {
  falhasRestantes = 1
  const dir = mkdtempSync(join(tmpdir(), 'rfb-'))
  try {
    const r = await baixarMes('ultimo', dir)
    assert.equal(r.referencia, '2026-11')
    assert.deepEqual(readdirSync(r.pasta).sort(), [...ARQUIVOS].sort())
    assert.match(readFileSync(join(r.pasta, 'Cnaes.zip'), 'utf8'), /2026-11\/Cnaes\.zip/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
