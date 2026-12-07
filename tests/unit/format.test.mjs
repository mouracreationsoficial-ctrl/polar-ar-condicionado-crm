import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatDate, hojeISO, isoParaLocal, localParaISO } from '../../lib/format.ts'
import { periodo } from '../../lib/relatorio.ts'

test('datas no fuso de Fortaleza (UTC-3)', () => {
  assert.equal(localParaISO('2026-12-07T08:00'), '2026-12-07T11:00:00.000Z')
  assert.equal(isoParaLocal('2026-12-07T11:00:00.000Z'), '2026-12-07T08:00')
  assert.equal(hojeISO(new Date('2026-12-08T02:00:00Z')), '2026-12-07')
  assert.equal(formatDate('2026-12-08T01:30:00Z'), '07/12/2026') // 22h30 do dia 7 em Fortaleza
  assert.equal(formatDate('2026-12-07'), '07/12/2026')
})

test('período do relatório', () => {
  assert.deepEqual(periodo({}, '2026-12-07'), { inicio: '2026-12-01', fim: '2026-12-07' })
  assert.deepEqual(periodo({ inicio: '2026-12-10', fim: '2026-12-01' }, '2026-12-07'), { inicio: '2026-12-01', fim: '2026-12-10' })
  assert.deepEqual(periodo({ inicio: 'lixo' }, '2026-12-07'), { inicio: '2026-12-01', fim: '2026-12-07' })
})
