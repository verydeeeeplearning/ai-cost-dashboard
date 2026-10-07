import { randomUUID } from 'node:crypto'
import { beforeEach, afterEach, describe, it, expect } from 'vitest'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { summarizeRevenue } from '@/domain/enterprise/revenue-dataset'
import {
  createObservationFixture,
  observationScope as scope,
  observationContext as context,
  observationDefinition,
} from '../../../support/enterprise-observations'
import { MEASUREMENT_SERVICE_ID } from '../../../support/enterprise-measurements'
let f: Awaited<ReturnType<typeof createObservationFixture>>, u: Observations
beforeEach(async () => {
  f = await createObservationFixture()
  u = new Observations(f.dependencies)
})
afterEach(async () => {
  await f?.close()
})
async function preview() {
  const segment = await u.revise(context, {
    scope,
    fields: {
      recordKind: 'customer_segment',
      serviceId: MEASUREMENT_SERVICE_ID,
      name: '합성 상품 고객군',
      description: '고객 개인정보 없음',
      syntheticDependency: true,
    },
    expectedRevisionId: null,
    expectedGeneration: 0,
  })
  return u.previewRevenue(context, {
    scope,
    fields: {
      serviceId: MEASUREMENT_SERVICE_ID,
      definitionRevisionId: observationDefinition.id,
      segmentRevisionId: segment.revision.id,
      mappingRevisionId: randomUUID(),
      sourceRevisionId: f.rights.sourceRevisionId,
      parserVersion: 'enterprise-revenue-json/1',
      period: observationDefinition.period,
      completeness: 'complete',
      missingScope: null,
      datumBasis: 'assumed',
      syntheticDependency: true,
    },
    sourceText: JSON.stringify([
      {
        transactionKey: 'sale-1',
        transactionAt: '2026-10-20T00:00:00Z',
        servicePeriod: observationDefinition.period,
        currency: 'KRW',
        gross: '18000000',
        discount: '1000000',
        refund: '2000000',
        recognized: '15000000',
        recognitionPolicy: 'service_period',
        unit: 'effective_completion',
        quantity: '30000',
      },
    ]),
  })
}
describe('비용 청구와 분리된 합성 매출 저장', () => {
  it('매출 preview/validate/confirm과 할인·환불 후1500만원을 보존한다', async () => {
    const p = await preview()
    expect(p?.state).toBe('preview')
    const validated = await u.validateRevenue(context, scope, p!.id, 0)
    const confirmed = await u.confirmRevenue(context, {
      scope,
      importId: p!.id,
      expectedImportGeneration: 1,
      validationHash: validated!.validationHash!,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    expect(confirmed.revision.recordKind).toBe('revenue_dataset')
    if (confirmed.revision.recordKind !== 'revenue_dataset') throw new Error()
    expect(
      summarizeRevenue(confirmed.revision, {
        period: observationDefinition.period,
        currency: 'KRW',
        unit: 'effective_completion',
        recognitionPolicy: 'service_period',
      }),
    ).toMatchObject({
      status: 'calculated',
      revenue: '15000000',
      basis: 'assumed',
      syntheticDependency: true,
    })
    expect((await f.database.client.query('select * from measurement_imports')).rows).toHaveLength(
      0,
    )
    expect((await f.ports().observations.getRevenueImport(scope, p!.id))?.state).toBe('confirmed')
  })
  it('권리회수·stale confirm·원문 수정 및 다른 기간 매출 결합을 거부한다', async () => {
    const p = await preview()
    const v = await u.validateRevenue(context, scope, p!.id, 0)
    f.setRightsRevoked(true)
    await expect(
      u.confirmRevenue(context, {
        scope,
        importId: p!.id,
        expectedImportGeneration: 1,
        validationHash: v!.validationHash!,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    await expect(
      f.database.client.query('update observation_revenue_imports set raw_bytes=$1 where id=$2', [
        Buffer.from('tampered'),
        p!.id,
      ]),
    ).rejects.toThrow('immutable')
    f.setRightsRevoked(false)
    await expect(
      u.confirmRevenue(context, {
        scope,
        importId: p!.id,
        expectedImportGeneration: 9,
        validationHash: v!.validationHash!,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
  })
  it('비용 청구 JSON은 매출로 수입할 수 없다', async () => {
    expect(() =>
      f.dependencies.revenueParser.parse(
        Buffer.from(
          JSON.stringify([{ recordKind: 'cost', amount: '100', costKind: 'invoiced_cost' }]),
        ),
        'enterprise-revenue-json/1',
      ),
    ).toThrow()
  })
  it('일반 revise로 확정 dataset을 우회할 수 없다', async () => {
    await expect(
      u.revise(context, {
        scope,
        fields: { recordKind: 'revenue_dataset' } as never,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_CHANGE_SET_TRANSITION' })
  })
  it('상품 preview는 가정 매출1500만원을 실매출로 승격하지 않고 정의·기간을 대응한다', async () => {
    const p = (await preview())!
    const v = (await u.validateRevenue(context, scope, p.id, 0))!
    const confirmed = await u.confirmRevenue(context, {
      scope,
      importId: p.id,
      expectedImportGeneration: 1,
      validationHash: v.validationHash!,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    const plan = await u.revise(context, {
      scope,
      fields: {
        recordKind: 'commercial_plan',
        serviceId: MEASUREMENT_SERVICE_ID,
        segmentRevisionId: p.segmentRevisionId,
        definitionRevisionId: p.definitionRevisionId,
        syntheticDependency: true,
        fields: {
          period: p.period,
          unit: 'effective_completion',
          currency: 'KRW',
          demand: '30000',
          price: '600',
          priceBasis: 'user_assumption',
          qualityRate: '1',
          includedUnits: '0',
          overagePolicy: 'charge',
          unitLimit: null,
          baseFee: '0',
          discount: '0',
          refund: '0',
          supportCost: null,
          cost: { amount: '9000000', complete: true, supportIncluded: true },
          incrementalCost: null,
        },
      },
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    const result = await u.commercialPreview(
      context,
      scope,
      plan.revision.id,
      confirmed.revision.id,
    )
    expect(result).toMatchObject({
      result: { expectedRevenue: '18000000', scopeMargin: '9000000', observedRevenue: null },
      revenue: { status: 'calculated', revenue: '15000000', basis: 'assumed' },
      syntheticDependency: true,
    })
    if (confirmed.revision.recordKind !== 'revenue_dataset') throw new Error()
    expect(
      summarizeRevenue(confirmed.revision, {
        period: { ...p.period, start: '2026-11-01T00:00:00.000Z', end: '2026-12-01T00:00:00.000Z' },
        currency: 'KRW',
        unit: 'effective_completion',
        recognitionPolicy: 'service_period',
      }),
    ).toMatchObject({ status: 'unknown', reasonCode: 'REVENUE_PERIOD_MISMATCH' })
  })
  it('매출 반려는 불변 원문을 유지하고 이후 확정을 거부한다', async () => {
    const p = (await preview())!
    await u.rejectRevenue(context, scope, p.id, 0)
    expect((await f.ports().observations.getRevenueImport(scope, p.id))?.state).toBe('rejected')
    await expect(u.validateRevenue(context, scope, p.id, 1)).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
    expect(
      (await f.database.client.query('select * from observation_revenue_imports')).rows,
    ).toHaveLength(1)
  })
})
