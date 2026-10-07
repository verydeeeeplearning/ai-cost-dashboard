import { describe, it, expect } from 'vitest'
import {
  previewDemoTcCost,
  DEFAULT_TC_FIELDS,
  readDemoTechnicalEvidence,
} from '@/application/enterprise/demo-tc-detail'
import { createBundledBenchmarkRepository } from '@/infrastructure/reference-data/bundled-benchmarks'
describe('TC 상세의 고정 근거·인식·결과 분모', () => {
  it('미확인 TCA의 알려진 부분합4500만을 전체비용이나 결과당 비용으로 승격하지 않는다', () => {
    const p = previewDemoTcCost(DEFAULT_TC_FIELDS)
    expect(p.total).toMatchObject({ status: 'unknown', knownPartial: { amount: '45000000' } })
    expect(p.unitCost.status).toBe('unknown')
  })
  it('월 원가5450만과 첫달현금8200만은 같은 원장에서 별도로 계산한다', () => {
    const fields = { ...DEFAULT_TC_FIELDS, labor: '9000000', training: '500000' }
    expect(previewDemoTcCost(fields).total).toMatchObject({
      status: 'calculated',
      value: { amount: '54500000' },
    })
    expect(previewDemoTcCost({ ...fields, basis: 'nominal_cash' }).total).toMatchObject({
      status: 'calculated',
      value: { amount: '82000000' },
    })
    const zero = previewDemoTcCost({ ...fields, jointPercent: '0' })
    expect(zero.total.status).toBe('calculated')
    expect(zero.unitCost.status).toBe('unknown')
    expect(zero.uniqueResults).toBe('0')
    expect(() => previewDemoTcCost({ ...fields, jointPercent: '101' })).toThrow()
    expect(previewDemoTcCost({ ...fields, retryPercent: '25' }).uniqueResults).toBe('27000')
  })
  it('기존 공개 스냅숏의 해시·측정 조건·실행URL을 가상값으로 대체하지 않는다', async () => {
    const repo = createBundledBenchmarkRepository(),
      source = await repo.getSnapshot('inferencex-2026-09-29')
    const p = await readDemoTechnicalEvidence(repo)
    expect(p.snapshotId).toBe(source.snapshotId)
    expect(p.contentHash).toBe(source.contentHash)
    expect(p.curves[0]!.points[0]!.throughput).toBe(
      source.curves[0]!.points[0]!.throughput.toString(),
    )
    expect(p.curves[0]!.framework).toBe(source.curves[0]!.key.framework)
  })
})
