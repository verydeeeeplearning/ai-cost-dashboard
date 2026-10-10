import { afterAll, beforeAll, expect, it } from 'vitest'
import { createHash, randomUUID } from 'node:crypto'
import { createDecisionModelCostSqlFixture } from '../../../support/decision-model-cost-sql'
import { Decimal } from '@/domain/value-objects/decimal'
import { canonicalJson } from '@/application/mappers/canonical-json'
let f: Awaited<ReturnType<typeof createDecisionModelCostSqlFixture>>
beforeAll(async () => {
  f = await createDecisionModelCostSqlFixture()
}, 60000)
afterAll(async () => {
  if (f) await f.close()
})
function mutate(p: Record<string, unknown>, path: readonly string[], value: unknown) {
  const copy = structuredClone(p)
  let target = copy
  for (const key of path.slice(0, -1)) target = target[key] as Record<string, unknown>
  const key = path.at(-1)!
  if (value === undefined) delete target[key]
  else target[key] = value
  return copy
}
it('실제 모델의 기간 직접비 네 행을 SQL trigger로 저장한다', async () => {
  for (const line of f.lines) await f.insert(f.wire(line))
  const rows = await f.f.database.client.query<{ count: number }>(
    'select count(*)::int as count from tca_cost_line_revisions where boundary_revision_id=$1',
    [f.boundary.id],
  )
  expect(rows.rows[0]!.count).toBe(4)
})
it('미분류 고정비는 unknown과 knownPartial 지문을 유지하고 세 확인 행만 저장한다', async () => {
  expect(f.partialProjection.alternatives[0]).toMatchObject({
    eligibleForMaterialization: true,
    status: 'incomplete',
    missingFields: ['fixedCostClassification'],
    total: { status: 'unknown', reasonCode: 'FIXED_COST_CLASSIFICATION_UNCONFIRMED' },
  })
  expect(f.partialLines).toHaveLength(3)
  for (const line of f.partialLines) await f.insert(f.wire(line))
  const result = await f.f.database.client.query<{ count: number }>(
    'select count(*)::int as count from tca_cost_line_revisions where boundary_revision_id=$1',
    [f.partialBoundary.id],
  )
  expect(result.rows[0]!.count).toBe(3)
})
it('본문을 재해시한 금액·원천·분류·정확키·기간 위조를 직접 SQL에서 거부한다', async () => {
  const first = f.wire(f.lines[0]!),
    fixed = f.wire(f.lines.at(-1)!)
  const source = ['sourceDecisionModel']
  const variants: [Record<string, unknown>, string[], unknown][] = [
    [first, ['originalAmount', 'value', 'amount'], '1'],
    [first, [...source, 'model', 'id'], randomUUID()],
    [first, [...source, 'model', 'sourceManifestHash'], 'a'.repeat(64)],
    [first, [...source, 'sourceEvaluation', 'id'], randomUUID()],
    [first, [...source, 'case', 'revisionId'], randomUUID()],
    [first, [...source, 'alternativeRevisionId'], randomUUID()],
    [first, [...source, 'alternativeRevisionId'], f.model.policy.alternativeIds.at(-1)!],
    [first, [...source, 'baseDemand', 'total'], '1'],
    [first, [...source, 'sourceMode'], 'customer'],
    [first, source, undefined],
    [first, [...source, 'analysisEngineArtifactHash'], 'a'.repeat(64)],
    [first, [...source, 'projectionHash'], 'a'.repeat(64)],
    [first, ['servicePeriod', 'end'], '2027-01-01T00:00:00.000Z'],
    [first, ['cashDate'], first.createdAt],
    [first, ['originalAmount', 'value', 'currency'], 'USD'],
    [first, ['dataMode'], 'customer'],
    [first, ['economicEventId'], randomUUID()],
    [fixed, [...source, 'fixedCostClassification', 'evidence', 'revisionId'], randomUUID()],
    [fixed, [...source, 'fixedCostClassification', 'categoryId'], 'compute'],
    [first, ['unitCharge'], {}],
  ]
  for (const [p, path, value] of variants)
    await expect(f.insert(mutate(p, path, value))).rejects.toThrow()
})
it('금액과 전체 projection 및 payload hash를 다시 만든 위조도 계산 대사에서 거부한다', async () => {
  const p = mutate(f.wire(f.lines[0]!), ['originalAmount', 'value', 'amount'], '1')
  const source = structuredClone(p.sourceDecisionModel) as Record<string, unknown>
  for (const key of ['format', 'version', 'projectionHash', 'rowKind']) delete source[key]
  const amounts = f.lines.map((line, index) => ({
    kind: line.sourceDecisionModel!.rowKind,
    categoryId: line.categoryId,
    amount: {
      amount:
        index === 0
          ? '1'
          : line.originalAmount.status === 'calculated'
            ? line.originalAmount.value.amount.toString()
            : '0',
      currency: f.boundary.reportingCurrency,
    },
  }))
  const sum = amounts
    .reduce((total, entry) => total.plus(Decimal.parse(entry.amount.amount)), Decimal.ZERO)
    .toString()
  const total = {
    status: 'calculated',
    value: { amount: sum, currency: f.boundary.reportingCurrency },
  }
  const fakeHash = createHash('sha256')
    .update(
      canonicalJson({
        ...source,
        period: f.boundary.period,
        currency: f.boundary.reportingCurrency,
        amounts,
        total,
        oracleTotal: total,
        unclassifiedFixedCost: null,
        missingFields: [],
      }),
    )
    .digest('hex')
  const forged = mutate(p, ['sourceDecisionModel', 'projectionHash'], fakeHash)
  forged.sourceLineKey = `decision-model:${fakeHash}:input_tokens`
  await expect(f.insert(forged)).rejects.toThrow('exact model projection')
})
it('SQL decimal12 연산은 양수·음수 tie와 단계별 Decimal 반올림을 재현한다', async () => {
  for (const [a, b] of [
    ['0.000000000001', '0.5'],
    ['0.000000000003', '0.5'],
    ['-0.000000000003', '0.5'],
    ['0.123456789123', '0.333333333333'],
  ]) {
    const result = await f.f.database.client.query<{ amount: string }>(
      'select tca_service_decimal_text(tca_model_decimal12($1::numeric,$2::numeric,false)) as amount',
      [a, b],
    )
    expect(result.rows[0]!.amount).toBe(Decimal.parse(a!).times(Decimal.parse(b!)).toString())
  }
  for (const [a, b] of [
    ['0.000000000001', '2'],
    ['0.000000000003', '2'],
    ['-0.000000000003', '2'],
    ['1', '3'],
  ]) {
    const result = await f.f.database.client.query<{ amount: string }>(
      'select tca_service_decimal_text(tca_model_decimal12($1::numeric,$2::numeric,true)) as amount',
      [a, b],
    )
    expect(result.rows[0]!.amount).toBe(Decimal.parse(a!).dividedBy(Decimal.parse(b!)).toString())
  }
})

it('분류 전후 같은 경제사건을 한 원장에 넣는 직접 SQL도 중복 event 제약으로 거부한다', async () => {
  expect(f.lines[0]!.economicEventId).toBe(f.partialLines[0]!.economicEventId)
  expect(f.lines[0]!.sourceLineKey).not.toBe(f.partialLines[0]!.sourceLineKey)
  const before = await f.f.database.client.query<{ count: number }>(
    'select count(*)::int as count from tca_cost_line_revisions where boundary_revision_id=$1',
    [f.boundary.id],
  )
  await expect(f.insertDuplicateLedger()).rejects.toMatchObject({
    code: '23505',
    constraint: 'ux_tca_member_event',
  })
  const after = await f.f.database.client.query<{ count: number }>(
    'select count(*)::int as count from tca_cost_line_revisions where boundary_revision_id=$1',
    [f.boundary.id],
  )
  expect(after.rows[0]!.count).toBe(before.rows[0]!.count)
})
