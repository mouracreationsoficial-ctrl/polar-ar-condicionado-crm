import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cnpjValido, cpfValido, documentoValido, telefoneE164 } from '../../lib/validar.ts'

test('CNPJ numérico e alfanumérico', () => {
  assert.equal(cnpjValido('11222333000181'), true)
  assert.equal(cnpjValido('11222333000182'), false)
  assert.equal(cnpjValido('00000000000000'), false)
  assert.equal(cnpjValido('12ABC34501DE35'), true) // exemplo oficial da Receita (CNPJ alfanumérico)
})

test('CPF e documento', () => {
  assert.equal(cpfValido('52998224725'), true)
  assert.equal(cpfValido('11111111111'), false)
  assert.equal(documentoValido('529.982.247-25'), true)
  assert.equal(documentoValido('11.222.333/0001-81'), true)
  assert.equal(documentoValido('123'), false)
})

test('telefone em E.164 sem "+" (DDD 85 de Fortaleza)', () => {
  assert.equal(telefoneE164('(85) 98765-4091'), '5585987654091')
  assert.equal(telefoneE164('+55 85 98765-4091'), '5585987654091')
  assert.equal(telefoneE164('85 3333-4444'), '558533334444')
  assert.equal(telefoneE164('123'), null)
})
