import { describe, expect, it } from 'vitest'
import {
  MoelPublishedLaborReference,
  MOEL_LABOR_REVISION_ID,
  MOEL_LABOR_ITEM_ID,
  MOEL_LABOR_NORMALIZED_HASH,
  prepareMoelPublishedLaborSource,
} from '@/infrastructure/enterprise/moel-published-labor-reference'
import { moelLaborSnapshotSchema } from '@/infrastructure/persistence/moel-labor-snapshot-schema'
import raw from '@/infrastructure/reference-data/public-economic/moel-labor-2025-2026-02-26.json'
import { calculateLaborCostReference } from '@/domain/enterprise/labor-cost-reference'

describe('실제 고용노동부 임금과 같은 정의의 근로시간', () => {
  const reader = new MoelPublishedLaborReference({
    bindings: { findSourceRevision: async () => null },
  })
  const request = {
    kind: 'labor_statistics' as const,
    revisionId: MOEL_LABOR_REVISION_ID,
    itemId: MOEL_LABOR_ITEM_ID,
  }
  it('확인한 PDF 수치를 고정하고 실제 DB 등록 없는 권리를 승인하지 않는다', async () => {
    const metadata = (await reader.readFixed(request))!
    expect(metadata.sourceRevisionId).toBeNull()
    expect(metadata.effectivePeriod).toBeNull()
    expect(metadata.timestamps).toMatchObject({ publishedAt: '2026-02-26', observedAt: null })
    const input = (await reader.readInput(request))!
    expect(input.reference).toMatchObject({
      unit: 'month',
      timeBasis: 'worked',
      employerBurden: 'excluded',
      syntheticDependency: false,
      values: { low: null, base: '4205000', high: null },
      monthlyHours: { value: '153.8', timeBasis: 'worked' },
    })
    expect(input.provenance.rawBytesHash).toBe(
      'dfff0e4902754c4c54eab79109811a7949274f2ff15598b681bfb4684a799fa7',
    )
    expect(input.provenance.wagePage).toBe(20)
    expect(input.provenance.hoursPage).toBe(25)
    expect(input.accessValidation).toBe('required_at_caller')
    expect(prepareMoelPublishedLaborSource().source.fields.sourceSchemaVersion).toContain(
      MOEL_LABOR_NORMALIZED_HASH,
    )
  })
  it('사용자 부담 미확인은 총원가 unknown과 실제 임금 부분합을 보존한다', async () => {
    const reference = (await reader.readInput(request))!.reference
    const result = calculateLaborCostReference({
      roleId: 'representative-worker',
      period: reference.sourcePeriod,
      minutes: '60',
      timeBasis: 'worked',
      population: reference.population,
      syntheticDependency: false,
      reference,
      selectionPolicy: {
        id: 'representative-worker-selection/1',
        contentHash: 'a'.repeat(64),
        sourceRef: reference.sourceRef,
        reason: '직무 미구분 전국 조사대상 근로자의 대표 참조로만 사용',
      },
      burdenPolicy: null,
      timeConversion: null,
    })
    expect(result.hourly.base.status).toBe('unknown')
    expect(
      result.hourly.base.status === 'unknown' && result.hourly.base.knownPartial?.amount.toString(),
    ).toBe('27340.702210663199')
    expect(result.hourly.low.status).toBe('unknown')
    expect(result.appliedBurdenRate).toBeNull()
    expect(result.claims).toEqual({ actualSalary: false, cashSavings: false, realizedRoi: false })
  })
  it('모집단·실근로시간이 다른 역할에는 금액을 만들지 않는다', async () => {
    const reference = (await reader.readInput(request))!.reference
    const input = {
      roleId: 'developer',
      period: reference.sourcePeriod,
      minutes: '60',
      timeBasis: 'worked' as const,
      population: { ...reference.population, occupation: '소프트웨어 개발자' },
      syntheticDependency: false,
      reference,
      selectionPolicy: {
        id: 'selection/1',
        contentHash: 'a'.repeat(64),
        sourceRef: reference.sourceRef,
        reason: '검토',
      },
      burdenPolicy: null,
      timeConversion: null,
    }
    const wrongOccupation = calculateLaborCostReference(input)
    expect(wrongOccupation.hourly.base).toMatchObject({
      status: 'unknown',
      reasonCode: 'LABOR_POPULATION_MISMATCH',
    })
    expect(
      calculateLaborCostReference({ ...input, population: reference.population, timeBasis: 'paid' })
        .hourly.base,
    ).toMatchObject({ status: 'unknown', reasonCode: 'LABOR_TIME_BASIS_MISMATCH' })
  })
  it('다른 고정 ID·hash·조건과 잘못된 단위를 거부한다', async () => {
    expect(await reader.readInput({ ...request, itemId: 'developer' })).toBeNull()
    await expect(
      reader.readFixed({ ...request, expectedNormalizedHash: 'f'.repeat(64) }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(
      await reader.listFixedItems({
        kind: 'labor_statistics',
        revisionId: request.revisionId,
        conditions: { occupation: '개발자' },
        limit: 10,
      }),
    ).toEqual([])
    expect(
      moelLaborSnapshotSchema.safeParse({ ...raw, wage: { ...raw.wage, unit: 'KRW/hour' } })
        .success,
    ).toBe(false)
    expect(moelLaborSnapshotSchema.safeParse({ ...raw, assumedBurdenRate: '0' }).success).toBe(
      false,
    )
  })
  it('반환값을 변경해도 다음 고정 조회와 등록 입력의 원본을 오염시키지 않는다', async () => {
    const before = (await reader.readInput(request))!
    const exported = (await reader.readInput(request))!
    Object.assign(exported.reference.population, { occupation: '변조' })
    Object.assign(exported.reference.sourcePeriod, { start: '2024-01-01T00:00:00+09:00' })
    Object.assign(exported.reference.payComponents, { 0: '변조' })
    Object.assign(exported.provenance.limitations, { 0: '변조' })
    Object.assign(exported.provenance.license.restrictions, { 0: '변조' })
    const metadata = (await reader.readFixed(request))!
    Object.assign(metadata.sourcePeriod!, { start: '2024-01-01T00:00:00+09:00' })
    const plan = prepareMoelPublishedLaborSource()
    Object.assign(plan.rights.restrictions, { 0: '변조' })
    expect(await reader.readInput(request)).toEqual(before)
    expect((await reader.readFixed(request))!.normalizedHash).toBe(MOEL_LABOR_NORMALIZED_HASH)
    expect(prepareMoelPublishedLaborSource().rights.restrictions).toEqual(raw.license.restrictions)
  })
})
