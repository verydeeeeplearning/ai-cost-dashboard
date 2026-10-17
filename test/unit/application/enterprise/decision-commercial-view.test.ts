import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  commercialSensitivity,
  commercialRevenueContribution,
  ReadDecisionCommercialPlan,
  type DecisionCommercialDependencies,
} from '@/application/enterprise/use-cases/read-decision-commercial-plan'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { evaluateCommercialPlan } from '@/domain/enterprise/product-unit-economics'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  ObservationReadPorts,
  ObservationTransactionalPorts,
} from '@/application/enterprise/ports/observation-unit-of-work'
import { RefreshSyntheticCommercialRevenue } from '@/application/enterprise/use-cases/refresh-synthetic-commercial-revenue'
import { ReadCommercialCsv } from '@/application/enterprise/use-cases/read-commercial-csv'
import { syntheticCommercialRevenue } from '@/application/enterprise/use-cases/refresh-synthetic-commercial-revenue'
import type { CommercialPlanFields } from '@/domain/enterprise/service-commercial-plan'
const fields: CommercialPlanFields = {
  period: { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' },
  unit: 'effective_completion',
  currency: 'USD',
  demand: '100',
  price: '5',
  priceBasis: 'user_assumption',
  qualityRate: '1',
  includedUnits: '0',
  overagePolicy: 'charge',
  unitLimit: null,
  baseFee: '0',
  discount: '0',
  refund: '0',
  supportCost: '10',
  cost: { amount: '200', complete: true, supportIncluded: false },
  incrementalCost: '100',
}
describe('고정 상품의 수요 민감도와 기여 제한', () => {
  afterEach(() => vi.restoreAllMocks())
  it('같은 상품 산술로 수요0과 원가·지원비를 계산하고 가정 매출을 유지한다', () => {
    const rows = commercialSensitivity(fields)
    expect(rows).toHaveLength(5)
    expect(rows[0]).toMatchObject({
      demand: '0',
      result: { expectedRevenue: '0', unitCost: null },
      contribution: { amount: '-210', currency: 'USD' },
    })
    expect(rows[2]).toMatchObject({
      demand: '100',
      result: { expectedRevenue: '500', observedRevenue: null },
      contribution: { amount: '290' },
    })
  })
  it('지원비가 미확인이고 포함되지 않았으면 기여를 0원으로 확정하지 않는다', () => {
    expect(commercialSensitivity({ ...fields, supportCost: null })[2]!.contribution).toEqual({
      status: 'unknown',
      reasonCode: 'SUPPORT_COST_UNKNOWN',
    })
  })
  it('미확인 단위 대응·품질과 불완전 원가를 숨기지 않는다', () => {
    expect(commercialSensitivity({ ...fields, unit: 'credit' })[2]!.result).toMatchObject({
      status: 'unknown',
      reasonCode: 'UNIT_MAPPING_UNKNOWN',
    })
    expect(commercialSensitivity({ ...fields, qualityRate: null })[2]!.result).toMatchObject({
      status: 'unknown',
      reasonCode: 'QUALITY_UNKNOWN',
    })
    expect(
      commercialSensitivity({ ...fields, cost: { ...fields.cost, complete: false } })[2]!.result,
    ).toMatchObject({ status: 'unknown', reasonCode: 'COST_INCOMPLETE' })
  })
  it('품질 실패율을 유효 완료로 승격하지 않고 품질0의 단위 원가는 미산정이다', () => {
    expect(commercialSensitivity({ ...fields, qualityRate: '0' })[2]).toMatchObject({
      result: { effectiveCompletionUnits: '0', unitCost: null, costPerEffectiveCompletion: null },
      contribution: { amount: '-210' },
    })
  })
  it('별도 할인·환불 금액은 한 번만 차감하며 다른 갱신의 원매출과 합산하지 않는다', () => {
    const standard = syntheticCommercialRevenue(fields, 'standard'),
      refund = syntheticCommercialRevenue(fields, 'refund')
    expect(standard.reduce((sum, row) => sum + Number(row.recognized), 0)).toBe(5000)
    expect(refund.reduce((sum, row) => sum + Number(row.recognized), 0)).toBe(4700)
    expect(refund[1]).toMatchObject({
      gross: '1000',
      discount: '100',
      refund: '200',
      recognized: '700',
    })
    expect(new Set(refund.map((row) => row.transactionKey)).size).toBe(refund.length)
  })
  it('상품 가정 매출과 합성 거래 기준 기여를 구분하고 같은 지원비를 이중 차감하지 않는다', () => {
    const preview = {
      planRevisionId: 'plan',
      result: evaluateCommercialPlan(fields),
      syntheticDependency: true,
      revenue: {
        status: 'calculated' as const,
        revenue: '4700',
        currency: 'USD',
        basis: 'assumed' as const,
        syntheticDependency: true,
        datasetRevisionId: 'dataset',
        payloadHash: 'a'.repeat(64),
      },
    }
    expect(commercialRevenueContribution(fields, preview)).toEqual({
      amount: '4490',
      currency: 'USD',
    })
    expect(commercialRevenueContribution({ ...fields, supportCost: null }, preview)).toEqual({
      status: 'unknown',
      reasonCode: 'SUPPORT_COST_UNKNOWN',
    })
  })
})

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const scope = { organizationId: id(1), dataMode: 'demo' as const }
const actor = {
  kind: 'user' as const,
  userId: id(2),
  verifiedEmail: 'owner@example.com',
  memberships: [{ organizationId: scope.organizationId, roles: ['admin' as const] }],
  platformRoles: [],
}
const context = { actor, requestId: 'commercial-test', now: new Date('2026-10-12T00:00:00Z') }
const plan = {
  ...scope,
  id: id(3),
  entityId: id(4),
  serviceId: id(5),
  definitionRevisionId: id(6),
  segmentRevisionId: id(7),
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: 'a'.repeat(64),
  createdAt: fields.period.start,
  createdBy: actor.userId,
  recordKind: 'commercial_plan' as const,
  fields,
  syntheticDependency: true,
}
function readerFixture() {
  const access = vi.fn(async () => actor)
  const current = vi.fn(async () => ({ revision: plan, generation: 1 }))
  const tx = {
    currentAccess: { requireReadAccess: access },
    observations: { getRevision: vi.fn(async () => plan), current },
  } as unknown as ObservationReadPorts
  const readSnapshot = vi.fn(async (work: (value: ObservationReadPorts) => Promise<unknown>) =>
    work(tx),
  )
  const deps = {
    unitOfWork: { readSnapshot },
    capabilities: { revenue: true },
    requestNow: () => context.now,
  } as unknown as DecisionCommercialDependencies
  const preview = vi
    .spyOn(Observations.prototype, 'commercialPreviewInSnapshot')
    .mockResolvedValue({
      planRevisionId: plan.id,
      result: evaluateCommercialPlan(fields),
      syntheticDependency: true,
      revenue: { status: 'unknown', reasonCode: 'REVENUE_MISSING' },
    })
  return {
    reader: new ReadDecisionCommercialPlan(deps),
    access,
    current,
    readSnapshot,
    preview,
    deps,
    tx,
  }
}
describe('고정 상품과 현재 권리의 이중 snapshot', () => {
  afterEach(() => vi.restoreAllMocks())
  const input = { scope, planRevisionId: plan.id, recognitionPolicy: 'service_period' as const }
  it('매출이 없어도 상품 가정과 민감도를 읽으며 합성 feed는 미연결로 표시한다', async () => {
    const f = readerFixture(),
      value = await f.reader.execute(context, input)
    expect(value.preview.revenue).toMatchObject({
      status: 'unknown',
      reasonCode: 'REVENUE_MISSING',
    })
    expect(value.feed).toMatchObject({ allowed: false, reasonCode: 'SYNTHETIC_FEED_UNAVAILABLE' })
    expect(value.sensitivity).toHaveLength(5)
    expect(f.readSnapshot).toHaveBeenCalledTimes(2)
    expect(f.preview).toHaveBeenCalledTimes(2)
  })
  it('두 번째 현재 권한 또는 원천 process 권리가 회수되면 이전 상품 값을 반환하지 않는다', async () => {
    const f = readerFixture()
    f.preview
      .mockResolvedValueOnce({
        planRevisionId: plan.id,
        result: evaluateCommercialPlan(fields),
        syntheticDependency: true,
        revenue: { status: 'unknown', reasonCode: 'REVENUE_MISSING' },
      })
      .mockRejectedValueOnce(new PlatformError('EVIDENCE_ACCESS_REVOKED'))
    await expect(f.reader.execute(context, input)).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
    const next = readerFixture()
    next.access.mockResolvedValueOnce(actor).mockRejectedValueOnce(new PlatformError('FORBIDDEN'))
    await expect(next.reader.execute(context, input)).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
  it('현재 head가 바뀌면 이전 feed 저장 가능 상태를 반환하지 않는다', async () => {
    const f = readerFixture()
    f.current
      .mockResolvedValueOnce({ revision: plan, generation: 1 })
      .mockResolvedValueOnce({ revision: { ...plan, id: id(8) }, generation: 2 })
    await expect(f.reader.execute(context, input)).rejects.toMatchObject({ code: 'STALE_REVISION' })
  })
  it('customer 합성 화면과 잘못된 고정 ID를 조회하기 전에 거절한다', async () => {
    const f = readerFixture()
    await expect(
      f.reader.execute(context, { ...input, scope: { ...scope, dataMode: 'customer' } }),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
    await expect(f.reader.execute(context, { ...input, planRevisionId: 'bad' })).rejects.toThrow()
    expect(f.readSnapshot).not.toHaveBeenCalled()
  })
  it('CSV 내용 생성 중 현재 권한이 회수되면 이미 만든 파일도 반환하지 않는다', async () => {
    const f = readerFixture()
    const csv = new ReadCommercialCsv({
      ...f.deps,
      hasher: {
        sha256Hex: vi.fn(async () => {
          f.access.mockRejectedValue(new PlatformError('FORBIDDEN'))
          return 'c'.repeat(64)
        }),
      },
    })
    await expect(
      csv.execute(context, { ...input, expectedPlanHash: plan.payloadHash }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
  it('read 허용이어도 합성 매출의 internal_report가 거절되면 CSV를 반환하지 않는다', async () => {
    const f = readerFixture()
    const dataset = {
      ...plan,
      id: id(30),
      entityId: id(31),
      recordKind: 'revenue_dataset' as const,
      sourceImportId: id(32),
      sourceHash: 'b'.repeat(64),
      mappingRevisionId: id(33),
      period: fields.period,
      records: syntheticCommercialRevenue(fields, 'standard'),
      completeness: 'complete' as const,
      missingScope: null,
      datumBasis: 'assumed' as const,
    }
    vi.spyOn(f.tx.observations, 'getRevision').mockImplementation(async (_scope, kind) =>
      kind === 'revenue_dataset' ? dataset : plan,
    )
    f.current.mockImplementation(
      async (_scope?: unknown, kind?: string) =>
        ({ revision: kind === 'revenue_dataset' ? dataset : plan, generation: 1 }) as never,
    )
    f.tx.observations.getRevenueImport = vi.fn(async () => ({ sourceRevisionId: id(34) }) as never)
    Object.assign(f.tx, {
      observationRights: {
        current: vi.fn(
          async () =>
            ({
              ...plan,
              id: id(35),
              entityId: id(36),
              sourceKind: 'synthetic_fixture',
              sourceRevisionId: id(34),
              checkedAt: fields.period.start,
              evidenceLocation: 'document:synthetic-policy',
              permissions: {
                read: 'allowed',
                store: 'allowed',
                process: 'allowed',
                internal_report: 'denied',
                external_report: 'denied',
                redistribute: 'denied',
              },
              validFrom: null,
              validUntil: null,
              attribution: '합성 가정',
              restrictions: ['SYNTHETIC_ONLY'],
            }) as never,
        ),
      },
    })
    const csv = new ReadCommercialCsv({
      ...f.deps,
      hasher: { sha256Hex: vi.fn(async () => 'c'.repeat(64)) },
    })
    await expect(
      csv.execute(context, {
        ...input,
        revenueRevisionId: dataset.id,
        expectedPlanHash: plan.payloadHash,
        expectedRevenueHash: dataset.payloadHash,
      }),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
  })
})
describe('합성 매출 저장의 현재 상품 잠금', () => {
  afterEach(() => vi.restoreAllMocks())
  function commandFixture(lock: boolean) {
    const preview = vi
      .spyOn(Observations.prototype, 'commercialPreviewInSnapshot')
      .mockResolvedValue({
        planRevisionId: plan.id,
        result: evaluateCommercialPlan(fields),
        syntheticDependency: true,
        revenue: { status: 'unknown', reasonCode: 'REVENUE_MISSING' },
      })
    const imports = vi.spyOn(Observations.prototype, 'previewRevenue')
    const current = vi.fn(),
      lockCurrent = vi.fn(async () => ({ revision: { ...plan, id: id(90) }, generation: 2 }))
    const rights = {
      id: id(20),
      entityId: id(21),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: 'a'.repeat(64),
      createdAt: fields.period.start,
      createdBy: actor.userId,
      sourceKind: 'synthetic_fixture' as const,
      sourceRevisionId: id(22),
      checkedAt: fields.period.start,
      evidenceLocation: 'document:synthetic-commercial-policy',
      permissions: {
        read: 'allowed',
        store: 'allowed',
        process: 'allowed',
        internal_report: 'allowed',
        external_report: 'denied',
        redistribute: 'denied',
      },
      validFrom: null,
      validUntil: null,
      attribution: '합성 작성 가정',
      restrictions: ['SYNTHETIC_ONLY'],
    }
    const tx = {
      currentAccess: { requireWriteAccess: vi.fn(async () => actor) },
      observations: {
        getRevision: vi.fn(async () => plan),
        current,
        ...(lock ? { lockCurrent } : {}),
      },
      observationRights: { current: vi.fn(async () => rights) },
    } as unknown as ObservationTransactionalPorts
    const deps = {
      capabilities: { revenue: true },
      resolveSyntheticRevenueBinding: async () => ({
        sourceRevisionId: rights.sourceRevisionId,
        mappingRevisionId: id(23),
        serviceId: plan.serviceId,
        definitionRevisionId: plan.definitionRevisionId,
        period: fields.period,
        unit: fields.unit,
      }),
    } as unknown as DecisionCommercialDependencies
    return {
      command: new RefreshSyntheticCommercialRevenue(deps),
      tx,
      current,
      lockCurrent,
      imports,
      preview,
    }
  }
  const input = {
    scope,
    planRevisionId: plan.id,
    feedKey: 'standard' as const,
    expectedRevisionId: null,
    expectedGeneration: 0,
  }
  it('write 잠금 포트가 없으면 unlocked 저장으로 진행하지 않는다', async () => {
    const f = commandFixture(false)
    await expect(f.command.execute(context, input, f.tx)).rejects.toMatchObject({
      code: 'VALIDATION_REQUIRED',
    })
    expect(f.current).not.toHaveBeenCalled()
    expect(f.imports).not.toHaveBeenCalled()
  })
  it('같은 identity row를 잠근 뒤 현재 상품이 바뀌었으면 import 이전에 거절한다', async () => {
    const f = commandFixture(true)
    await expect(f.command.execute(context, input, f.tx)).rejects.toMatchObject({
      code: 'STALE_REVISION',
    })
    expect(f.lockCurrent).toHaveBeenCalledWith(scope, 'commercial_plan', plan.entityId)
    expect(f.imports).not.toHaveBeenCalled()
  })
})
