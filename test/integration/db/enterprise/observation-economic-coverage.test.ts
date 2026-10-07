import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EvaluateEconomicValue } from '@/application/enterprise/use-cases/evaluate-economic-value'
import { parseEconomicEvaluationResult1 } from '@/infrastructure/persistence/economic-evaluation-schema'
import type { MeasurementPreviewFields } from '@/application/enterprise/use-cases/observations'
import type { EnterpriseMeasurement } from '@/domain/enterprise/measurement-record'
import type { EconomicEvaluationRevision } from '@/domain/enterprise/economic-evaluation'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import { outcomeRow } from '../../../support/enterprise-measurements'
import { USER_ID } from '../../../support/platform-db'
import { createObservationCoverageFixture } from '../../../support/enterprise-observations-coverage'
import {
  coverageDefinition,
  coverageHttp,
  coveragePassed,
  coverageMeasurement,
  coverageRevise,
  observationStoredState,
  observations,
  type CoverageFixture,
} from '../../../support/enterprise-observations-coverage-actions'

let f: CoverageFixture
beforeEach(async () => {
  f = await createObservationCoverageFixture()
})
afterEach(async () => {
  await f?.close()
})
const evaluate = () => new EvaluateEconomicValue(f.dependencies)
async function basis(
  options: {
    fields?: Partial<MeasurementPreviewFields>
    records?: readonly EnterpriseMeasurement[]
    boundary?: Partial<Pick<CostBoundaryRevision, 'period' | 'recognitionBasis' | 'target'>>
    missingApiAmount?: boolean
  } = {},
) {
  const cost = await f.seedLedger(options)
  const measured = await coverageMeasurement(f, options.fields, options.records)
  const claim = await coverageRevise(
    f,
    f.valueFields({
      recognitionBasis:
        options.boundary?.recognitionBasis === 'nominal_cash' ? 'cash' : 'period_cost',
    }),
  )
  const input = {
    scope: f.scope,
    serviceId: f.service.entityId,
    costLedgerRevisionId: cost.ledger.id,
    outcomeDatasetRevisionId: measured.dataset.revision.id,
    valueRevisionIds: [claim.revision.id],
    investmentAssumption: '10000000',
  }
  return { cost, measured, claim, input }
}
describe('E06 Economic1 불완전·권한·감사 branch의 실제 고정 저장', () => {
  it.each(['ledger', 'dataset', 'claim'] as const)(
    '없는 %s를 지정한 경제성은 저장·감사 없이 거부한다',
    async (kind) => {
      const b = await basis()
      const before = await observationStoredState(f)
      const input = {
        ...b.input,
        ...(kind === 'ledger' ? { costLedgerRevisionId: randomUUID() } : {}),
        ...(kind === 'dataset' ? { outcomeDatasetRevisionId: randomUUID() } : {}),
        ...(kind === 'claim' ? { valueRevisionIds: [randomUUID()] } : {}),
      }
      await expect(evaluate().execute(f.context, input)).rejects.toMatchObject({
        code: 'NOT_FOUND',
      })
      expect(await observationStoredState(f)).toEqual(before)
    },
  )
  it.each(['duplicate', 'limit'] as const)(
    'value pins의 %s는 평가를 만들지 않는다',
    async (kind) => {
      const b = await basis()
      const before = await observationStoredState(f)
      const valueRevisionIds =
        kind === 'duplicate'
          ? [b.claim.revision.id, b.claim.revision.id]
          : Array.from({ length: 101 }, () => randomUUID())
      await expect(
        evaluate().execute(f.context, { ...b.input, valueRevisionIds }),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
      expect(await observationStoredState(f)).toEqual(before)
    },
  )
  it.each(['start', 'end', 'timeZone'] as const)(
    '원장과 측정의 기간 %s는 정확히 일치해야 한다',
    async (field) => {
      const period = {
        ...f.definition.period,
        ...(field === 'start' ? { start: '2026-09-01T00:00:00.000Z' } : {}),
        ...(field === 'end' ? { end: '2026-12-01T00:00:00.000Z' } : {}),
        ...(field === 'timeZone' ? { timeZone: 'Etc/UTC' } : {}),
      }
      const b = await basis({ boundary: { period } })
      const before = await observationStoredState(f)
      await expect(evaluate().execute(f.context, b.input)).rejects.toMatchObject({
        code: 'COMPARISON_SCOPE_MISMATCH',
      })
      expect(await observationStoredState(f)).toEqual(before)
    },
  )
  it('API 금액이 미확인이면 확인된 4250만원만 별도로 보존하고 가치·ROI를 미확인으로 고정한다', async () => {
    const b = await basis({ missingApiAmount: true })
    const saved = await evaluate().execute(f.context, b.input)
    expect(saved.document).toMatchObject({
      cost: {
        status: 'unknown',
        amount: null,
        knownPartial: '42500000',
        missingFields: ['apiAmount'],
      },
      outcome: { status: 'calculated', value: '1' },
      value: { status: 'unknown', netBenefit: null, reasonCode: 'COST_INCOMPLETE', basis: null },
      roi: { status: 'unknown', ratio: null, reasonCode: 'VALUE_UNKNOWN' },
      restrictionCodes: ['COST_INCOMPLETE', 'ROI_INVESTMENT_ASSUMPTION'],
    })
    expect(parseEconomicEvaluationResult1(saved.document)).toEqual(saved.document)
    const before = await observationStoredState(f)
    expect(
      await observations(f).read(f.context, {
        scope: f.scope,
        recordKind: 'economic_evaluation',
        revisionId: saved.id,
      }),
    ).toMatchObject({ revision: saved })
    expect(await observationStoredState(f)).toEqual(before)
  })
  it('명목 현금 기준은 8200만원 원금액을 쓰고 순편익 -2200만원·가정 ROI -2.2를 고정한다', async () => {
    const b = await basis({ boundary: { recognitionBasis: 'nominal_cash' } })
    const saved = await evaluate().execute(f.context, b.input)
    expect(saved.document).toMatchObject({
      cost: { status: 'calculated', amount: '82000000' },
      value: { status: 'calculated', netBenefit: '-22000000', basis: 'assumed' },
      roi: { status: 'calculated', ratio: '-2.2' },
    })
    expect(saved.document.manifest.valueRevisions).toEqual([
      { id: b.claim.revision.id, payloadHash: b.claim.revision.payloadHash },
    ])
  })
  it.each([
    {
      name: '부분 범위',
      fields: {
        completeness: {
          kind: 'partial' as const,
          missingScope: '후속 검수 누락',
          excludedRecordKeys: ['not-imported'],
        },
      },
      reason: 'PARTIAL_SCOPE',
    },
    { name: '코호트 미종료', fields: { cohort: { closed: false } }, reason: 'COHORT_INCOMPLETE' },
    {
      name: '후속 관측 종료 이전',
      fields: { cohort: { observedUntil: '2026-10-31T12:00:00.000Z' } },
      reason: 'COHORT_INCOMPLETE',
    },
    {
      name: '모집단 건수 미확인',
      fields: { cohort: { expectedPopulationCount: null } },
      reason: 'COHORT_INCOMPLETE',
    },
    {
      name: '모집단 건수 미충족',
      fields: { cohort: { expectedPopulationCount: '2' } },
      reason: 'COHORT_INCOMPLETE',
    },
  ])('$name 성과는 편익 금액과 구분하며 ROI를 계산하지 않는다', async ({ fields, reason }) => {
    const b = await basis({
      fields: {
        ...fields,
        cohort: { ...f.measurementFields().cohort, ...('cohort' in fields ? fields.cohort : {}) },
      },
    })
    const saved = await evaluate().execute(f.context, b.input)
    expect(saved.document).toMatchObject({
      outcome: { status: 'unknown', value: null, reasonCode: reason },
      value: { status: 'calculated', netBenefit: '5500000' },
      roi: { status: 'unknown', ratio: null, reasonCode: 'VALUE_UNKNOWN' },
      restrictionCodes: [reason, 'ROI_INVESTMENT_ASSUMPTION'],
    })
    expect(parseEconomicEvaluationResult1(saved.document)).toEqual(saved.document)
  })
  it('대기 검수는 코호트 완료로 계산하지 않고 마지막 재시도 반려는 완료 0건으로 보존한다', async () => {
    const pending = outcomeRow({ period: f.definition.period, status: 'pending_review' })
    const b = await basis({ records: [pending] })
    expect((await evaluate().execute(f.context, b.input)).document.outcome).toEqual({
      status: 'unknown',
      value: null,
      reasonCode: 'COHORT_INCOMPLETE',
    })
    const second = await coverageMeasurement(
      f,
      { cohort: { ...f.measurementFields().cohort, cohortId: 'retry-cohort' } },
      [
        outcomeRow({ period: f.definition.period, sourceRecordKey: 'try-1' }),
        outcomeRow({
          period: f.definition.period,
          sourceRecordKey: 'try-2',
          attemptNo: 2,
          status: 'rejected',
        }),
      ],
    )
    const saved = await evaluate().execute(f.context, {
      ...b.input,
      outcomeDatasetRevisionId: second.dataset.revision.id,
    })
    expect(saved.document.outcome).toEqual({ status: 'calculated', value: '0', reasonCode: null })
  })
  it('draft 정의로 고정한 관측은 정의 미완성과 ROI 미확인을 고정한다', async () => {
    const def = await coverageDefinition(f, { status: 'draft' })
    const b = await basis({
      fields: { definitionRevisionId: def.id },
      records: [outcomeRow({ period: def.period, definitionRevisionId: def.id })],
    })
    const saved = await evaluate().execute(f.context, b.input)
    expect(saved.document.outcome).toEqual({
      status: 'unknown',
      value: null,
      reasonCode: 'DEFINITION_INCOMPLETE',
    })
    expect(saved.document.roi.reasonCode).toBe('VALUE_UNKNOWN')
  })
  it.each([
    { investment: null, status: 'unknown', reason: 'INVESTMENT_UNKNOWN' },
    { investment: '0', status: 'not_applicable', reason: 'NON_POSITIVE_INVESTMENT' },
  ])(
    '투자 가정 $investment 의 ROI 상태와 순편익을 분리한다',
    async ({ investment, status, reason }) => {
      const b = await basis()
      const saved = await evaluate().execute(f.context, {
        ...b.input,
        investmentAssumption: investment,
      })
      expect(saved.document.value.netBenefit).toBe('5500000')
      expect(saved.document.roi).toEqual({ status, ratio: null, basis: null, reasonCode: reason })
      expect(parseEconomicEvaluationResult1(saved.document)).toEqual(saved.document)
    },
  )
  it('가치 미선택은 VALUE_MISSING이며 고정 결과를 재조회해도 가치를 추가하지 않는다', async () => {
    const b = await basis()
    const saved = await evaluate().execute(f.context, { ...b.input, valueRevisionIds: [] })
    expect(saved.document.value).toMatchObject({ status: 'unknown', reasonCode: 'VALUE_MISSING' })
    const before = await observationStoredState(f)
    for (let i = 0; i < 2; i++) {
      const r = await coverageHttp(f, f.routes.economicRead, undefined, { runId: saved.id })
      expect(coveragePassed(r, 200)).toMatchObject({ revision: saved })
    }
    expect(await observationStoredState(f)).toEqual(before)
  })
  it('현재 역할의 금융 자료 권한 회수는 저장 응답 replay와 새 평가를 거부하고 복원 후 같은 응답을 돌려준다', async () => {
    const b = await basis()
    const { scope: _scope, ...fields } = b.input
    void _scope
    const body = { dataMode: f.scope.dataMode, ...fields }
    const key = randomUUID()
    const first = await coverageHttp(f, f.routes.economicEvaluate, body, {}, key)
    const saved = coveragePassed<EconomicEvaluationRevision>(first)
    await f.database.client.query(
      "update memberships set roles=array['editor']::text[] where organization_id=$1 and user_id=$2",
      [f.scope.organizationId, USER_ID],
    )
    const before = await observationStoredState(f)
    expect(await coverageHttp(f, f.routes.economicEvaluate, body, {}, key)).toMatchObject({
      status: 403,
      body: { code: 'FORBIDDEN' },
    })
    expect(await observationStoredState(f)).toEqual(before)
    const deniedKey = randomUUID()
    expect(await coverageHttp(f, f.routes.economicEvaluate, body, {}, deniedKey)).toMatchObject({
      status: 403,
      body: { code: 'FORBIDDEN' },
    })
    const afterDenied = await observationStoredState(f)
    for (const table of Object.keys(before).filter((t) => t !== 'idempotency_keys'))
      expect(afterDenied[table], table).toEqual(before[table])
    const failures = await f.database.client.query<{ response_status: number; status: string }>(
      'select status,response_status from idempotency_keys where key=$1',
      [deniedKey],
    )
    expect(failures.rows).toEqual([{ status: 'completed', response_status: 403 }])
    expect(
      await coverageHttp(f, f.routes.economicRead, undefined, { runId: saved.id }),
    ).toMatchObject({ status: 403, body: { code: 'FORBIDDEN' } })
    expect(await observationStoredState(f)).toEqual(afterDenied)
    await f.database.client.query(
      "update memberships set roles=array['admin']::text[] where organization_id=$1 and user_id=$2",
      [f.scope.organizationId, USER_ID],
    )
    expect((await coverageHttp(f, f.routes.economicEvaluate, body, {}, key)).body).toEqual(
      first.body,
    )
    expect(await observationStoredState(f)).toEqual(afterDenied)
  })
  it('Economic1 감사 SQL 실패는 result·junction·멱등을 같은 transaction에서 rollback하고 같은 키 재시도를 허용한다', async () => {
    const b = await basis()
    const { scope: _scope, ...fields } = b.input
    void _scope
    const body = { dataMode: f.scope.dataMode, ...fields }
    const key = randomUUID()
    await f.database.client.exec(
      "create function coverage_economic_audit_failure() returns trigger language plpgsql as $$ begin raise exception 'synthetic economic audit failure'; end $$; create trigger coverage_economic_audit_failure before insert on audit_events for each row execute function coverage_economic_audit_failure()",
    )
    const before = await observationStoredState(f)
    expect(await coverageHttp(f, f.routes.economicEvaluate, body, {}, key)).toMatchObject({
      status: 500,
      body: { code: 'INTEGRITY_VIOLATION' },
    })
    expect(await observationStoredState(f)).toEqual(before)
    await f.database.client.exec('drop trigger coverage_economic_audit_failure on audit_events')
    const result = coveragePassed<EconomicEvaluationRevision>(
      await coverageHttp(f, f.routes.economicEvaluate, body, {}, key),
    )
    expect(result.document.value.netBenefit).toBe('5500000')
    const rows = await f.database.client.query<{ n: number }>(
      'select count(*)::int n from observation_economic_value_revisions where economic_revision_id=$1',
      [result.id],
    )
    expect(rows.rows[0]?.n).toBe(1)
  })
})
