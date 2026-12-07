import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { assinaturaValida, dentroDoHorario, janelaAberta, variantesTelefone } from '../../lib/whatsapp.ts'

test('assinatura X-Hub-Signature-256 do webhook', () => {
  const corpo = '{"entry":[]}'
  const sig = 'sha256=' + createHmac('sha256', 'segredo').update(corpo).digest('hex')
  assert.equal(assinaturaValida(corpo, sig, 'segredo'), true)
  assert.equal(assinaturaValida(corpo, sig, 'outro'), false)
  assert.equal(assinaturaValida(corpo + ' ', sig, 'segredo'), false)
  assert.equal(assinaturaValida(corpo, null, 'segredo'), false)
  assert.equal(assinaturaValida(corpo, sig, undefined), false)
})

test('celular sem o nono dígito (wa_id antigo) também é reconhecido', () => {
  const v = variantesTelefone('558589016850')
  assert.ok(v.includes('558589016850'))
  assert.ok(v.includes('5585989016850'))
})

test('janela de 24 horas', () => {
  assert.equal(janelaAberta(new Date(Date.now() - 3600e3).toISOString()), true)
  assert.equal(janelaAberta(new Date(Date.now() - 25 * 3600e3).toISOString()), false)
  assert.equal(janelaAberta(null), false)
})

test('horário de atendimento no fuso de Fortaleza', () => {
  const cfg = { horario: { dias_uteis: [1, 2, 3, 4, 5], inicio: '08:00', fim: '18:00', sabado_fim: '12:00' } }
  assert.equal(dentroDoHorario(cfg, new Date('2026-12-07T13:00:00Z')), true) // segunda 10h em Fortaleza
  assert.equal(dentroDoHorario(cfg, new Date('2026-12-07T22:00:00Z')), false) // segunda 19h
  assert.equal(dentroDoHorario(cfg, new Date('2026-12-06T13:00:00Z')), false) // domingo
  assert.equal(dentroDoHorario(cfg, new Date('2026-12-05T13:00:00Z')), true) // sábado 10h
  assert.equal(dentroDoHorario(cfg, new Date('2026-12-05T16:00:00Z')), false) // sábado 13h
})
