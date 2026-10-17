import { expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { createPerformanceQueryCounter } from '../../support/performance-query-counter'

it('빈 계측은 정확한0과 완전한 빈 top을 반환합니다', () => {
  const counter = createPerformanceQueryCounter()
  expect(counter.total).toBe(0)
  expect(counter.snapshot()).toMatchObject({
    total: 0,
    lifetimeTotal: 0,
    retainedTotal: 0,
    overflowStatementCount: 0,
    retainedSignatureCount: 0,
    retainedPreviewChars: 0,
    topIncomplete: false,
    signatures: [],
  })
  expect(counter.topSignatures()).toEqual({
    entries: [],
    incomplete: false,
    overflowStatementCount: 0,
  })
})
it('같은 정규화 signature는 반복 횟수를 정확히 세고 parameter는 읽거나 보관하지 않습니다', () => {
  const counter = createPerformanceQueryCounter(),
    inspected = vi.fn(() => 'secret-parameter-value')
  const parameter = Object.defineProperty({}, 'value', { enumerable: true, get: inspected })
  counter.record(' SELECT  id FROM enterprise_facts WHERE id=$1 ', [parameter])
  counter.record('SELECT id FROM enterprise_facts WHERE id=$20', ['other-private-value'])
  expect(counter.total).toBe(2)
  expect(counter.snapshot()).toMatchObject({
    total: 2,
    retainedTotal: 2,
    overflowStatementCount: 0,
    retainedSignatureCount: 1,
  })
  expect(counter.snapshot().signatures[0]!.count).toBe(2)
  expect(inspected).not.toHaveBeenCalled()
  expect(JSON.stringify(counter.snapshot())).not.toMatch(/secret-parameter|other-private/)
})
it('1024자 prefix가 같아도 전체 정규화 SQL digest로 다른 끝부분을 구분합니다', () => {
  const counter = createPerformanceQueryCounter(),
    prefix = 'SELECT ' + 'column,'.repeat(300)
  const first = prefix + ' tail_one FROM enterprise_facts',
    second = prefix + ' tail_two FROM enterprise_facts'
  counter.record(first)
  counter.record(second)
  const snapshot = counter.snapshot()
  expect(snapshot.signatures).toHaveLength(2)
  expect(new Set(snapshot.signatures.map((s) => s.digest))).toEqual(
    new Set([first, second].map((sql) => createHash('sha256').update(sql).digest('hex'))),
  )
  expect(snapshot.signatures[0]!.preview).toBe(snapshot.signatures[1]!.preview)
  expect(snapshot.signatures.every((s) => s.preview.length === 1024 && s.previewTruncated)).toBe(
    true,
  )
  expect(snapshot.retainedPreviewChars).toBe(2048)
})
it('513종 초과와 보관·미보관 반복에서도 total은 known 합계와 overflow 합계입니다', () => {
  const counter = createPerformanceQueryCounter()
  for (let i = 0; i < 513; i++) counter.record(`SELECT * FROM enterprise_table_${i}`)
  for (let i = 0; i < 3; i++) counter.record('SELECT * FROM enterprise_table_0')
  for (let i = 0; i < 5; i++) counter.record('SELECT * FROM enterprise_table_512')
  const snapshot = counter.snapshot()
  expect(counter.total).toBe(521)
  expect(snapshot.total).toBe(521)
  expect(snapshot.retainedSignatureCount).toBe(512)
  expect(snapshot.retainedTotal).toBe(515)
  expect(snapshot.overflowStatementCount).toBe(6)
  expect(
    snapshot.signatures.reduce((sum, s) => sum + s.count, 0) + snapshot.overflowStatementCount,
  ).toBe(521)
  expect(snapshot.topIncomplete).toBe(true)
  expect(counter.topSignatures(1)).toMatchObject({
    incomplete: true,
    overflowStatementCount: 6,
    entries: [{ count: 4 }],
  })
})
it('초과 SQL 본문은 보관하지 않고 signature512개·preview524288자 상한을 지킵니다', () => {
  const counter = createPerformanceQueryCounter(),
    prefix = 'SELECT ' + 'column,'.repeat(500)
  for (let i = 0; i < 700; i++) counter.record(`${prefix} FROM enterprise_table_${i}`)
  const snapshot = counter.snapshot()
  expect(snapshot.total).toBe(700)
  expect(snapshot.retainedSignatureCount).toBe(512)
  expect(snapshot.retainedPreviewChars).toBe(512 * 1024)
  expect(snapshot.signatures).toHaveLength(512)
  expect(snapshot.signatures.reduce((sum, entry) => sum + entry.preview.length, 0)).toBe(512 * 1024)
  expect(snapshot.overflowStatementCount).toBe(188)
  expect(snapshot.signatures.every((s) => s.preview.length <= 1024 && s.digest.length === 64)).toBe(
    true,
  )
})
it('seed와 read window를 초기화해도 lifetime total은 후퇴하지 않고 이전 snapshot은 바뀌지 않습니다', () => {
  const counter = createPerformanceQueryCounter()
  for (let i = 0; i < 513; i++) counter.record(`SELECT * FROM enterprise_seed_${i}`)
  const seed = counter.snapshot()
  counter.resetWindow()
  expect(counter.total).toBe(513)
  expect(counter.snapshot()).toMatchObject({
    total: 0,
    lifetimeTotal: 513,
    retainedTotal: 0,
    overflowStatementCount: 0,
    retainedSignatureCount: 0,
    topIncomplete: false,
  })
  counter.record('SELECT * FROM enterprise_read')
  counter.record('SELECT * FROM enterprise_read')
  expect(counter.total).toBe(515)
  expect(counter.snapshot()).toMatchObject({
    total: 2,
    lifetimeTotal: 515,
    retainedTotal: 2,
    overflowStatementCount: 0,
    retainedSignatureCount: 1,
  })
  expect(seed).toMatchObject({ total: 513, retainedTotal: 512, overflowStatementCount: 1 })
})
