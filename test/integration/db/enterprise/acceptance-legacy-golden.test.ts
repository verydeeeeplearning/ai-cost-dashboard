import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { valueOrThrow } from '@/application/errors'
import { CalculateRevision } from '@/application/platform/calculation/calculate-revision'
import { LoadReferenceRelease } from '@/application/platform/catalog/load-reference-release'
import { DbCatalogMetadata } from '@/infrastructure/db/repositories/db-catalog-metadata'
import { DbReferenceDataRepository } from '@/infrastructure/db/repositories/db-reference-data-repository'
import { DrizzleReferenceReleaseStore } from '@/infrastructure/db/repositories/reference-release-store'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import workbookCatalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { createGpuOption } from '@/domain/entities/deployment-option'
import { calculateSelfHostCost } from '@/domain/services/self-host-cost'
import { allocateSharedCost } from '@/domain/services/shared-infrastructure'
import { allocateResourceCost } from '@/domain/enterprise/resource-allocation'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { PARITY_SCENARIOS } from '../../../support/scenarios'
import { capacityPeriod, gpuOptionProps } from '../../../support/builders'
import { digest, sum } from '../../../support/enterprise-acceptance/numeric-oracles'
import { recordFollowup } from '../../../support/enterprise-acceptance/followup-evidence'

// 기존 calculation-golden의 엔진 1.2.0 고정값이다. 현재 엔진의 출력으로 기대값을 생성하지 않는다.
const golden: Readonly<Record<string, string>> = {
  '전사 기본': 'de8e4e22ed85ff947fed661379e7c641d799fd5a1b117039af941ee48581ac5f',
  '업무 단위 기본': '38cc6eac0f754a8949cefac57e9f2926d375c1374b1dfaee1cd8082e18cff9b8',
  '원화 표시와 기간별 예산': '52caabd7aeb03d574098639de1cab9975d9c3a6dc4b8a7aa8f0efd32d12f3e3e',
  '미산정 단가': '17edff528981d15e61a05dfc52d7f602c29e458d18a9ce52678162cf2c2a3d43',
  '좌석형 선택': '09be1de73eb78799716e942dfcf6043195e678dd80a88eb60cbcdd18bc65467d',
  'GPU 공유 비용 배분': 'bfc3ad5551693334ed852326c32285ada8f7720ad3092e9597b66c6b57bf16d8',
  '실험 설정': 'de8e4e22ed85ff947fed661379e7c641d799fd5a1b117039af941ee48581ac5f',
}
describe('V3 후속: 독립 직렬화와 보존된 구형 golden', () => {
  let database: TestDatabase
  let referenceData: DbReferenceDataRepository
  let metadata: DbCatalogMetadata
  const hasher = new Sha256Hasher()
  beforeAll(async () => {
    database = await createTestDatabase()
    valueOrThrow(
      await new LoadReferenceRelease({
        store: new DrizzleReferenceReleaseStore(database.db),
        parser: new BundledReferenceReleaseParser(),
        hasher,
      }).execute({
        releaseDocument: workbookRelease,
        catalogDocument: workbookCatalog,
        isDefault: true,
      }),
    )
    referenceData = new DbReferenceDataRepository(database.db)
    metadata = new DbCatalogMetadata(database.db)
  }, 60_000)
  afterAll(async () => database?.close())
  it.each(PARITY_SCENARIOS)(
    '[T01] %s의 실제 DB 공개 기준정보 계산은 구형 금액·근거 hash를 보존한다',
    async (name, input) => {
      const run = await new CalculateRevision({
        referenceData,
        catalogMetadata: metadata,
        hasher,
        timer: { nowMs: () => 0 },
      }).execute({
        id: '00000000-0000-4000-8000-000000000701',
        organizationId: '00000000-0000-4000-8000-000000000201',
        revisionId: '00000000-0000-4000-8000-000000000601',
        input,
        requestedBy: '00000000-0000-4000-8000-000000000101',
        requestId: 'acceptance-legacy-golden',
        createdAt: new Date('2026-09-28T00:00:00.000Z'),
      })
      expect(run.status).toBe('completed')
      if (run.resultDocument === null) throw new Error('고정 계산 문서 필요')
      const document = run.resultDocument
      const amounts = Object.fromEntries(
        Object.entries(document).filter(([key]) => !['scenario', 'decisions'].includes(key)),
      )
      const fixed = {
        ...amounts,
        record: { ...document.record, engineVersion: '', inputHash: '', runId: '' },
      }
      const actualHash = digest(fixed)
      expect(actualHash).toBe(golden[name])
      await recordFollowup('legacy-golden-' + PARITY_SCENARIOS.findIndex(([key]) => key === name), {
        criterion: 'T01',
        name,
        source: 'existing engine-1.2.0 decision-free golden',
        dataMode: 'bundled_public_reference_plus_synthetic_scenario',
        expectedHash: golden[name],
        actualHash,
        engineVersion: run.engineVersion,
        canonicalDocument: fixed,
        storedCatalog: true,
        storedCalculationRun: false,
      })
    },
    60_000,
  )
  it('[T01] 구형 compute·software·personnel·facility·maintenance 합계는 독립 정수 18000USD다', async () => {
    const inputs = {
      compute: 8000n,
      software: 1000n,
      personnel: 2000n,
      facility: 3000n,
      maintenance: 4000n,
    }
    const actual = calculateSelfHostCost(
      createGpuOption(
        gpuOptionProps({
          acquisition: {
            kind: 'rental',
            pricingCondition: 'on_demand',
            billingUnit: 'gpu_month',
            pricePerGpu: Decimal.parse('8000'),
          },
          recurringCosts: [
            { component: 'software', basis: 'per_month', amount: Decimal.parse('1000') },
            { component: 'personnel', basis: 'per_month', amount: Decimal.parse('2000') },
            { component: 'facility', basis: 'per_month', amount: Decimal.parse('3000') },
            { component: 'maintenance', basis: 'per_month', amount: Decimal.parse('4000') },
          ],
        }),
      ),
      [capacityPeriod('month', '1', '1000000000')],
    ).periods[0]!
    const components: Record<string, string> = {}
    for (const key of Object.keys(inputs) as (keyof typeof inputs)[]) {
      const cost = actual.components[key]!.cost
      if (cost.status !== 'calculated') throw new Error('독립 5개 비용 산정 필요')
      components[key] = cost.value.amount.toString()
      expect(components[key]).toBe(String(inputs[key]))
      expect(cost.value.currency).toBe('USD')
    }
    if (actual.total.status !== 'calculated') throw new Error('합계 필요')
    expect(actual.total.value.amount.toString()).toBe(String(sum(Object.values(inputs))))
    await recordFollowup('legacy-five-components', {
      criterion: 'T01',
      dataMode: 'synthetic',
      expected: Object.fromEntries(
        Object.entries(inputs).map(([key, value]) => [key, String(value)]),
      ),
      components,
      expectedTotal: String(sum(Object.values(inputs))),
      actualTotal: actual.total.value.amount.toString(),
      currency: 'USD',
    })
  })
  it('[T06] 동일 0가중치에서 구형 50/50은 보존하고 신규 weighted는 100 전액 미배부다', async () => {
    const total = Money.of(Decimal.parse('100'), 'USD')
    const legacy = allocateSharedCost(
      calculatedCost(total),
      ['a', 'b'].map((key) => ({ key, weight: Decimal.ZERO })),
    )
    const legacyAmounts = legacy.allocations.map((row) =>
      row.cost.status === 'calculated' ? row.cost.value.amount.toString() : row.cost.status,
    )
    expect(legacyAmounts).toEqual(['50', '50'])
    expect(legacy.evidence.assumptions).toContainEqual(
      expect.objectContaining({ value: 'equal_workloads' }),
    )
    expect(legacy.allocations.every((row) => row.share === undefined)).toBe(true)
    const single = allocateSharedCost(calculatedCost(total), [{ key: 'a', weight: Decimal.ZERO }])
    expect(single.allocations[0]!.cost).toEqual(calculatedCost(total))
    const modern = allocateResourceCost(
      total,
      [
        { id: '00000000-0000-4000-8000-000000000071', weight: '0' },
        { id: '00000000-0000-4000-8000-000000000072', weight: '0' },
      ],
      { kind: 'weighted', minorUnit: '1' },
    )
    expect(modern.allocations.map((row) => row.amount.amount.toString())).toEqual(['0', '0'])
    expect(modern.unallocated.amount.toString()).toBe('100')
    await recordFollowup('legacy-new-zero-allocation', {
      criterion: 'T06',
      dataMode: 'synthetic',
      sourceCost: '100',
      currency: 'USD',
      legacyAmounts,
      legacyRule: legacy.evidence,
      modernAmounts: modern.allocations.map((row) => row.amount.amount.toString()),
      modernUnallocated: modern.unallocated.amount.toString(),
      expected: { legacy: ['50', '50'], newWeighted: ['0', '0'], unallocated: '100' },
    })
  })
})
