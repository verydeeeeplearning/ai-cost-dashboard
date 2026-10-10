import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createDecisionPlanningBrowserFixture } from '../../../support/decision-workspace-browser-fixture'
import { fixture } from '../../../unit/domain/tca/ledger-fixture'
import { projectDecisionModelCandidateCosts } from '@/application/enterprise/project-decision-model-candidate-costs'
import { DrizzleTcaDecisionModelInputReader } from '@/infrastructure/db/repositories/tca-decision-model-input-reader'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
let f: Awaited<ReturnType<typeof createDecisionPlanningBrowserFixture>>
beforeAll(async () => {
  f = await createDecisionPlanningBrowserFixture()
}, 60000)
afterAll(async () => {
  if (f) await f.close()
})
it('실제 SQL 고정 모델과 원래 평가에서 네 행을 재계산하고 금액과 원천 변조를 거부한다', async () => {
  const model = f.model
  const classification = model.model.segments[0]!.alternatives.filter((a) => a.fixedCash).map(
    (a) => ({
      alternativeRevisionId: a.id,
      categoryId: 'platform' as const,
      policyVersion: 'synthetic-platform-fixed-cost/1',
      reason: '합성 고정비를 기간 플랫폼 운영비로 분류하는 명시 가정입니다.',
      evidence: a.fixedCash!.flows[0]!.evidence[0]!,
    }),
  )
  const projection = await projectDecisionModelCandidateCosts(
    model,
    { recognitionBasis: 'period_cost', fixedCostClassifications: classification },
    f.deps.hasher,
  )
  const base = fixture().boundary
  const boundary: CostBoundaryRevision = {
    ...base,
    ...f.bootstrap.scope,
    id: randomUUID(),
    period: model.policy.period,
    target: {
      type: 'service',
      serviceId: f.planning.service.service.id,
      serviceRevisionId: f.planning.service.revision.id,
    },
    reportingCurrency: model.policy.currency,
  }
  const rows: CostLineRevision[] = projection.alternatives[0]!.rows.map((row) => ({
    ...row,
    ...f.bootstrap.scope,
    id: randomUUID(),
    entityId: randomUUID(),
    revisionNo: 1,
    parentRevisionId: null,
    createdAt: model.createdAt,
    createdBy: model.createdBy,
    payloadHash: 'f'.repeat(64),
    boundaryRevisionId: boundary.id,
    economicEventId: randomUUID(),
    ownerRole: '안건 담당',
  }))
  const reader = new DrizzleTcaDecisionModelInputReader(f.f.database.db)
  expect((await reader.validate(boundary, rows)).map((v) => v.id)).toEqual([model.id])
  const first = rows[0]!
  await expect(
    reader.validate(boundary, [
      { ...first, originalAmount: calculatedCost(Money.of(Decimal.parse('1'), 'KRW')) },
    ]),
  ).rejects.toThrow()
  await expect(
    reader.validate(boundary, [
      {
        ...first,
        sourceDecisionModel: {
          ...first.sourceDecisionModel!,
          model: { ...first.sourceDecisionModel!.model, id: randomUUID() },
        },
      },
    ]),
  ).rejects.toThrow()
  await expect(reader.validate({ ...boundary, dataMode: 'customer' }, rows)).rejects.toThrow()
  const fixed = rows.find((row) => row.sourceDecisionModel!.rowKind === 'fixed_cost')!
  await expect(
    reader.validate(boundary, [
      {
        ...fixed,
        sourceDecisionModel: {
          ...fixed.sourceDecisionModel!,
          fixedCostClassification: {
            ...fixed.sourceDecisionModel!.fixedCostClassification!,
            evidence: {
              ...fixed.sourceDecisionModel!.fixedCostClassification!.evidence,
              revisionId: randomUUID(),
            },
          },
        },
      },
    ]),
  ).rejects.toThrow()
})
