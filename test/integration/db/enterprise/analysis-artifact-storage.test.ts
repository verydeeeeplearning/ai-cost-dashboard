import { afterAll, beforeAll, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { Decimal } from '@/domain/value-objects/decimal'
import type { DecisionModelFixedCostClassification } from '@/domain/tca/decision-model-cost-source'
import { DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/decision-analysis-engine-artifact'
import { projectDecisionModelCostsAtArtifact } from '@/infrastructure/enterprise/decision-analysis-engine-registry'
import { createDecisionModelCostSqlFixture } from '../../../support/decision-model-cost-sql'

let f: Awaited<ReturnType<typeof createDecisionModelCostSqlFixture>>
beforeAll(async () => {
  f = await createDecisionModelCostSqlFixture()
}, 60_000)
afterAll(async () => {
  if (f) await f.close()
})

it('현재와 b7b562 보존 producer의 실제 직접비 원값을 각 artifact로 SQL에 저장합니다', async () => {
  for (const line of f.lines) {
    expect(line.sourceDecisionModel?.analysisEngineArtifactHash).toBe(
      DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
    )
    await f.insert(f.wire(line))
  }
  const classifications = new Map<
    string,
    DecisionModelFixedCostClassification & { alternativeRevisionId: string }
  >()
  for (const line of f.lines) {
    const source = line.sourceDecisionModel
    if (!source?.fixedCostClassification) continue
    const classification = {
      alternativeRevisionId: source.alternativeRevisionId,
      ...source.fixedCostClassification,
    }
    const previous = classifications.get(source.alternativeRevisionId)
    if (previous) expect(classification).toEqual(previous)
    classifications.set(source.alternativeRevisionId, classification)
  }
  const archived = await projectDecisionModelCostsAtArtifact(
    'b7b562afbc7e1531b7380b4261b35d67371eec3171b2e27ae6eb34b6d1df7ef4',
    f.model,
    { recognitionBasis: 'period_cost', fixedCostClassifications: [...classifications.values()] },
    f.deps.hasher,
  )
  for (const row of archived.alternatives[0]!.rows) {
    const current = f.lines.find(
      (line) => line.sourceDecisionModel?.rowKind === row.sourceDecisionModel.rowKind,
    )
    if (!current) throw new Error('같은 등록 모델의 원가 행이 필요합니다.')
    expect(row.sourceDecisionModel.analysisEngineArtifactHash).toBe(
      'b7b562afbc7e1531b7380b4261b35d67371eec3171b2e27ae6eb34b6d1df7ef4',
    )
    expect(row.originalAmount).toEqual(current.originalAmount)
    await f.insert(f.wire({ ...current, ...row }))
  }
  const stored = await f.f.database.client.query<{ count: number }>(
    'select count(*)::int count from tca_cost_line_revisions where boundary_revision_id=$1',
    [f.boundary.id],
  )
  expect(stored.rows[0]!.count).toBe(f.lines.length + archived.alternatives[0]!.rows.length)
}, 90_000)

it.each(['0'.repeat(64), null])(
  'projection·행 키·본문을 재서명해도 분석 artifact %s는 거부합니다',
  async (artifact) => {
    const payload = structuredClone(f.wire(f.lines[0]!))
    const source = payload.sourceDecisionModel
    if (source === null || typeof source !== 'object') throw new Error('등록 원천이 필요합니다.')
    const originalProjectionHash = f.lines[0]!.sourceDecisionModel!.projectionHash
    Object.assign(source, { analysisEngineArtifactHash: artifact })
    const signedSource = { ...source }
    for (const key of ['format', 'version', 'projectionHash', 'rowKind'])
      Reflect.deleteProperty(signedSource, key)
    const amounts = f.lines.map((line) => {
      if (line.originalAmount.status !== 'calculated')
        throw new Error('확인된 원 금액이 필요합니다.')
      return {
        kind: line.sourceDecisionModel!.rowKind,
        categoryId: line.categoryId,
        amount: {
          amount: line.originalAmount.value.amount.toString(),
          currency: f.boundary.reportingCurrency,
        },
      }
    })
    const sum = amounts
      .reduce((total, row) => total.plus(Decimal.parse(row.amount.amount)), Decimal.ZERO)
      .toString()
    const total = {
      status: 'calculated',
      value: { amount: sum, currency: f.boundary.reportingCurrency },
    }
    const hashInput = {
      ...signedSource,
      period: f.boundary.period,
      currency: f.boundary.reportingCurrency,
      amounts,
      total,
      oracleTotal: total,
      unclassifiedFixedCost: null,
      missingFields: [],
    }
    expect(
      createHash('sha256')
        .update(
          canonicalJson({
            ...hashInput,
            analysisEngineArtifactHash: DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
          }),
        )
        .digest('hex'),
    ).toBe(originalProjectionHash)
    const projectionHash = createHash('sha256').update(canonicalJson(hashInput)).digest('hex')
    Object.assign(source, { projectionHash })
    payload.sourceLineKey = `decision-model:${projectionHash}:input_tokens`
    await expect(f.insert(payload)).rejects.toMatchObject({ code: '23514' })
  },
)
