import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gerarCSV, lerPlanilha } from '../../lib/planilha.ts'

test('CSV com BOM, separador ; e proteção contra fórmulas', () => {
  const csv = gerarCSV(['Nome', 'Valor'], [['=HYPERLINK("x")', 10], ['Ar "split"', null]])
  assert.ok(csv.startsWith('﻿'))
  assert.ok(csv.includes("'=HYPERLINK"))
  assert.ok(csv.includes('"Ar ""split"""'))
})

test('lê CSV com ; e com ,', async () => {
  const a = await lerPlanilha(new File(['nome;cnpj\nPolar;11222333000181\n'], 'a.csv'))
  const b = await lerPlanilha(new File(['nome,cnpj\nPolar,11222333000181\n'], 'b.csv'))
  assert.equal(a.length, 1)
  assert.equal(JSON.stringify(a), JSON.stringify(b))
  assert.equal(Object.values(a[0]).includes('11222333000181'), true)
})
