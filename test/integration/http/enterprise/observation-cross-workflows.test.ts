import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  createObservationCrossFixture,
  crossScope as scope,
  crossContext as context,
} from '../../../support/enterprise-observation-cross'
import { callRoute, type RouteHandler, type RouteResponse } from '../../../support/http'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../../support/platform-db'
import type {
  ObservationFields,
  ObservationViewDto,
  MeasurementImportViewDto,
  MeasurementDatasetViewDto,
} from '@/application/enterprise/dtos/observations'
import type { EconomicEvaluationRevision } from '@/domain/enterprise/economic-evaluation'
import type { RevenueImport } from '@/application/enterprise/ports/revenue-import-repository'
import type { ReviewCondition } from '@/domain/enterprise/review-condition'
import { parseEconomicEvaluationResult1 } from '@/infrastructure/persistence/economic-evaluation-schema'
import { createPgliteBackup, restoreBackup } from '@/infrastructure/db/backup'
import { summarizeRevenue } from '@/domain/enterprise/revenue-dataset'

let f: Awaited<ReturnType<typeof createObservationCrossFixture>>
beforeEach(async () => {
  f = await createObservationCrossFixture()
})
afterEach(async () => {
  await f?.close()
})
function request(body?: unknown, key: string = randomUUID(), query = 'dataMode=demo') {
  return new Request(`https://example.test/api/organizations/${ORG_ID}/enterprise/cross?${query}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers:
      body === undefined
        ? {}
        : {
            Origin: 'https://example.test',
            Authorization: 'Bearer synthetic-cross-local',
            'Content-Type': 'application/json',
            'Idempotency-Key': key,
          },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}
const http = (
  handler: RouteHandler,
  body?: unknown,
  params: Record<string, string> = {},
  key?: string,
) => callRoute(handler, request(body, key), { organizationId: ORG_ID, ...params })
function passed<T>(result: RouteResponse, status = 201): T {
  expect(result.body).not.toMatchObject({ code: expect.any(String) })
  expect(result.status).toBe(status)
  return result.body as T
}
async function previewMeasurement(count = 1) {
  const body = {
    dataMode: 'demo',
    fields: f.measurementFields(count),
    sourceText: f.measurementText(count),
    sourceLocation: 'upload:cross-synthetic-outcomes',
  }
  const result = passed<MeasurementImportViewDto>(await http(f.routes.measurementPreview, body))
  const validated = passed<{ validationHash: string }>(
    await http(
      f.routes.measurementValidate,
      { dataMode: 'demo', expectedGeneration: 0, mappingRevisionId: body.fields.mappingRevisionId },
      { importId: result.import.id },
    ),
    200,
  )
  return { result, validated }
}
async function confirmMeasurement(count = 1, previous?: MeasurementDatasetViewDto) {
  const p = await previewMeasurement(count)
  const body = {
    dataMode: 'demo',
    expectedImportGeneration: 1,
    validationHash: p.validated.validationHash,
    expectedRevisionId: previous?.revision.id ?? null,
    expectedGeneration: previous?.generation ?? 0,
    ...(previous ? { datasetId: previous.revision.entityId } : {}),
  }
  const key = randomUUID()
  const response = await http(
    f.routes.measurementConfirm,
    body,
    { importId: p.result.import.id },
    key,
  )
  return { ...p, body, key, response, dataset: passed<MeasurementDatasetViewDto>(response) }
}
async function revise(fields: ObservationFields, previous?: ObservationViewDto) {
  const body = {
    dataMode: 'demo',
    fields,
    expectedRevisionId: previous?.revision.id ?? null,
    expectedGeneration: previous?.generation ?? 0,
    ...(previous ? { entityId: previous.revision.entityId } : {}),
  }
  const key = randomUUID()
  return {
    body,
    key,
    view: passed<ObservationViewDto>(await http(f.routes.observationRevise, body, {}, key)),
  }
}
async function economicBasis() {
  const cost = await f.seedLedger()
  const measured = await confirmMeasurement()
  const claim = await revise(f.valueFields())
  const body = {
    dataMode: 'demo',
    serviceId: f.service.entityId,
    costLedgerRevisionId: cost.ledger.id,
    outcomeDatasetRevisionId: measured.dataset.revision.id,
    valueRevisionIds: [claim.view.revision.id],
    investmentAssumption: '10000000',
  }
  return { cost, measured, claim, body }
}
async function evaluation(body: Awaited<ReturnType<typeof economicBasis>>['body']) {
  const key = randomUUID()
  return {
    key,
    revision: passed<EconomicEvaluationRevision>(
      await http(f.routes.economicEvaluate, body, {}, key),
    ),
  }
}
async function totals() {
  const result = await f.database.client.query<{
    observations: number
    datasets: number
    audit: number
    keys: number
  }>(
    `select (select count(*)::int from observation_revisions) observations,(select count(*)::int from measurement_dataset_revisions) datasets,(select count(*)::int from audit_events) audit,(select count(*)::int from idempotency_keys) keys`,
  )
  return result.rows[0]!
}
async function condition(c: ReviewCondition, targetRevisionId = f.service.id) {
  return (
    await revise({
      recordKind: 'review_condition',
      serviceId: f.service.entityId,
      targetRevisionId,
      condition: c,
    })
  ).view
}
const readCondition = (view: ObservationViewDto) =>
  http(f.routes.observationRead, undefined, {
    recordKind: 'review_condition',
    entityId: view.revision.entityId,
  })

describe('E06 실제 E02·관측 UoW·등록 감사 HTTP 교차검증', () => {
  it('measurement 확정·재방문·정정·동일키 반복과 stale CAS를 실제 감사와 대사한다', async () => {
    const first = await confirmMeasurement()
    const replay = await http(
      f.routes.measurementConfirm,
      first.body,
      { importId: first.result.import.id },
      first.key,
    )
    expect(replay.body).toEqual(first.response.body)
    expect((await totals()).datasets).toBe(1)
    const corrected = await confirmMeasurement(2, first.dataset)
    expect(corrected.dataset.revision.supersedesRevisionId).toBe(first.dataset.revision.id)
    expect(corrected.dataset.revision.records).toHaveLength(2)
    const beforeRead = await totals()
    const current = await http(f.routes.datasetHeadRead, undefined, {
      datasetId: first.dataset.revision.entityId,
    })
    expect(current.status).toBe(200)
    expect(current.body).toMatchObject({
      revision: { id: corrected.dataset.revision.id, revisionNo: 2 },
    })
    const foreign = await http(f.routes.datasetHeadRead, undefined, {
      datasetId: first.dataset.revision.entityId,
      organizationId: SECOND_ORG_ID,
    })
    expect([403, 404]).toContain(foreign.status)
    expect(await totals()).toEqual(beforeRead)
    const historical = await http(f.routes.datasetRead, undefined, {
      revisionId: first.dataset.revision.id,
    })
    expect(passed<MeasurementDatasetViewDto>(historical, 200).revision).toEqual(
      first.dataset.revision,
    )
    expect(historical.headers.get('cache-control')).toBe('private, no-store')
    const stale = await http(f.routes.measurementConfirm, corrected.body, {
      importId: corrected.result.import.id,
    })
    expect(stale).toMatchObject({ status: 409, body: { code: 'REVISION_CONFLICT' } })
    const audit = await f.database.client.query<{
      action: string
      organization_id: string
      details: unknown
    }>('select action,organization_id,details from audit_events order by occurred_at,id')
    expect(audit.rows.every((row) => row.organization_id === ORG_ID)).toBe(true)
    expect(
      audit.rows.filter((row) => row.action === 'enterprise.measurement.replaced'),
    ).toHaveLength(1)
    expect(
      audit.rows.filter((row) => row.action === 'enterprise.measurement.confirmed'),
    ).toHaveLength(1)
    expect((await totals()).datasets).toBe(2)
    expect(JSON.stringify(audit.rows)).not.toContain('cross-0')
  })

  it('확정 직전 실제 E02 process 권리 회수는 저장을 거부하고 다른 조직 원천을 찾지 못한다', async () => {
    const p = await previewMeasurement()
    await f.reviseRights({ process: 'denied' })
    const body = {
      dataMode: 'demo',
      expectedImportGeneration: 1,
      validationHash: p.validated.validationHash,
      expectedRevisionId: null,
      expectedGeneration: 0,
    }
    expect(
      await http(f.routes.measurementConfirm, body, { importId: p.result.import.id }),
    ).toMatchObject({ status: 403, body: { code: 'EVIDENCE_ACCESS_REVOKED' } })
    expect((await totals()).datasets).toBe(0)
    expect(
      passed<MeasurementImportViewDto>(
        await http(f.routes.measurementRead, undefined, { importId: p.result.import.id }),
        200,
      ).import.state,
    ).toBe('validated')
    await expect(
      f.unitOfWork.readSnapshot((tx) =>
        tx.observationRights.current({ ...scope, organizationId: SECOND_ORG_ID }, f.source.id),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('등록 audit_events의 실제 SQL 실패는 업무·감사·멱등을 함께 rollback한다', async () => {
    await f.database.client.exec(
      `create function cross_reject_audit() returns trigger language plpgsql as $$ begin raise exception 'cross audit failure'; end $$; create trigger cross_reject_audit before insert on audit_events for each row execute function cross_reject_audit()`,
    )
    const before = await totals()
    const body = {
      dataMode: 'demo',
      fields: f.valueFields(),
      expectedRevisionId: null,
      expectedGeneration: 0,
    }
    const key = randomUUID()
    expect(await http(f.routes.observationRevise, body, {}, key)).toMatchObject({
      status: 500,
      body: { code: 'INTEGRITY_VIOLATION' },
    })
    expect(await totals()).toEqual(before)
    await f.database.client.exec('drop trigger cross_reject_audit on audit_events')
    passed<ObservationViewDto>(await http(f.routes.observationRevise, body, {}, key))
    expect((await totals()).observations).toBe(before.observations + 1)
    expect((await totals()).audit).toBe(before.audit + 1)
  })

  it('Economic1은 실제 ledger·dataset·value junction을 고정하며 정상 백업을 엄격 복원한다', async () => {
    const b = await economicBasis()
    const saved = await evaluation(b.body)
    expect(saved.revision.document).toMatchObject({
      format: 'ai-cost-dashboard/economic-evaluation',
      version: 1,
      engineVersion: 'enterprise-economic-1.0.0',
      syntheticDependency: true,
      cost: { amount: '54500000' },
      outcome: { value: '1' },
      value: { netBenefit: '5500000', basis: 'assumed' },
      roi: { ratio: '0.55', basis: 'investment_assumption' },
    })
    expect(parseEconomicEvaluationResult1(saved.revision.document)).toEqual(saved.revision.document)
    const read = passed<ObservationViewDto>(
      await http(f.routes.economicRead, undefined, { runId: saved.revision.id }),
      200,
    )
    expect(read.revision).toEqual(saved.revision)
    const fixed = await f.unitOfWork.readSnapshot((tx) =>
      tx.observations.getRevision(scope, 'economic_evaluation', saved.revision.id),
    )
    expect(fixed).toEqual(saved.revision)
    const junction = await f.database.client.query<{ value_revision_id: string }>(
      'select value_revision_id from observation_economic_value_revisions where economic_revision_id=$1',
      [saved.revision.id],
    )
    expect(junction.rows.map((row) => row.value_revision_id)).toEqual(b.body.valueRevisionIds)
    const passphrase = 'synthetic-observation-cross-backup-only'
    const backup = await createPgliteBackup(f.database.client, passphrase)
    const restored = await restoreBackup(backup, passphrase)
    expect(
      restored.tables.find((table) => table.name === 'observation_economic_value_revisions')?.count,
    ).toBe(1)
    expect(
      restored.tables.find((table) => table.name === 'measurement_dataset_revisions')?.count,
    ).toBe(1)
  }, 60_000)

  it('최신 value 반려는 과거 claim을 지정한 새 경제성을 미확인으로 만들고 과거 고정을 보존한다', async () => {
    const b = await economicBasis()
    const prior = await evaluation(b.body)
    await revise(f.valueFields({ state: 'rejected' }), b.claim.view)
    const next = await evaluation(b.body)
    expect(next.revision.document.value).toMatchObject({
      status: 'unknown',
      reasonCode: 'VALUE_REJECTED',
      netBenefit: null,
    })
    expect(next.revision.document.roi.ratio).toBeNull()
    expect(
      passed<ObservationViewDto>(
        await http(f.routes.economicRead, undefined, { runId: prior.revision.id }),
        200,
      ).revision,
    ).toEqual(prior.revision)
    expect(
      passed<ObservationViewDto>(
        await http(f.routes.observationRead, undefined, {
          recordKind: 'value_claim',
          entityId: b.claim.view.revision.entityId,
        }),
        200,
      ).revision,
    ).toMatchObject({ state: 'rejected' })
  })

  it('같은 효과의 두 representative는 unknown이며 제외 개정의 고정 선택으로 중복 편익을 막는다', async () => {
    const b = await economicBasis()
    const duplicate = await revise(f.valueFields({ amount: '10000000' }))
    const duplicated = {
      ...b.body,
      valueRevisionIds: [...b.body.valueRevisionIds, duplicate.view.revision.id],
    }
    const ambiguous = await evaluation(duplicated)
    expect(ambiguous.revision.document.value).toMatchObject({
      status: 'unknown',
      reasonCode: 'DUPLICATE_REVIEW_REQUIRED',
      netBenefit: null,
    })
    const excluded = await revise(
      f.valueFields({ amount: '10000000', duplicateResolution: 'excluded' }),
      duplicate.view,
    )
    const reconciled = await evaluation({
      ...b.body,
      valueRevisionIds: [...b.body.valueRevisionIds, excluded.view.revision.id],
    })
    expect(reconciled.revision.document.value.netBenefit).toBe('5500000')
    expect(ambiguous.revision.document.roi.ratio).toBeNull()
  })

  it('Economic1 현재 process 권리·withdrawn 상태와 과거 read 권리 축을 구분한다', async () => {
    const b = await economicBasis()
    const saved = await evaluation(b.body)
    await f.reviseRights({ process: 'denied' })
    expect(await http(f.routes.economicEvaluate, b.body)).toMatchObject({
      status: 403,
      body: { code: 'EVIDENCE_ACCESS_REVOKED' },
    })

    passed<ObservationViewDto>(
      await http(f.routes.economicRead, undefined, { runId: saved.revision.id }),
      200,
    )
    await f.reviseRights({ process: 'allowed' })
    await f.reviseState({ state: 'withdrawn', reasonCode: 'SOURCE_WITHDRAWN' })
    expect(await http(f.routes.economicEvaluate, b.body)).toMatchObject({
      status: 403,
      body: { code: 'EVIDENCE_ACCESS_REVOKED' },
    })
    passed<ObservationViewDto>(
      await http(f.routes.economicRead, undefined, { runId: saved.revision.id }),
      200,
    )
    await f.reviseRights({ read: 'denied' })
    expect(
      await http(f.routes.economicRead, undefined, { runId: saved.revision.id }),
    ).toMatchObject({ status: 403, body: { code: 'EVIDENCE_ACCESS_REVOKED' } })
  })

  it('현재 E02 process 권리 회수 뒤 Economic1 동일키 재전송을 거부하고 저장 응답은 보존한다', async () => {
    const b = await economicBasis()
    const saved = await evaluation(b.body)
    const successful = await http(f.routes.economicEvaluate, b.body, {}, saved.key)
    expect(passed<EconomicEvaluationRevision>(successful)).toEqual(saved.revision)
    const stored = () =>
      f.database.client.query<{ status: string; response_status: number; response_body: string }>(
        `select status,response_status,response_body::text from idempotency_keys where actor_user_id=$1 and key=$2`,
        [USER_ID, saved.key],
      )
    const fixedResponse = (await stored()).rows
    expect(fixedResponse).toEqual([
      { status: 'completed', response_status: 201, response_body: expect.any(String) },
    ])
    expect(JSON.parse(String(fixedResponse[0]!.response_body))).toEqual(saved.revision)
    const unchangedJsonb = async () => {
      const checked = await f.database.client.query<{
        body_equal: boolean
        status: string
        response_status: number
      }>(
        'select response_body=$3::jsonb as body_equal,status,response_status from idempotency_keys where actor_user_id=$1 and key=$2',
        [USER_ID, saved.key, fixedResponse[0]!.response_body],
      )
      expect(checked.rows).toEqual([
        { body_equal: true, status: 'completed', response_status: 201 },
      ])
    }
    await f.reviseRights({ process: 'denied' })
    const before = await totals()
    const replay = await http(f.routes.economicEvaluate, b.body, {}, saved.key)
    expect(replay).toMatchObject({ status: 403, body: { code: 'EVIDENCE_ACCESS_REVOKED' } })
    expect(await totals()).toEqual(before)
    expect((await stored()).rows).toEqual(fixedResponse)
    await unchangedJsonb()
    const historical = passed<ObservationViewDto>(
      await http(f.routes.economicRead, undefined, { runId: saved.revision.id }),
      200,
    )
    expect(historical.revision).toEqual(saved.revision)
    await unchangedJsonb()
    await f.reviseRights({ process: 'allowed' })
    expect(
      passed<EconomicEvaluationRevision>(
        await http(f.routes.economicEvaluate, b.body, {}, saved.key),
      ),
    ).toEqual(saved.revision)
    expect((await stored()).rows).toEqual(fixedResponse)
    await unchangedJsonb()
  })
  it.each(['engine', 'value_hash'] as const)(
    '변조 %s는 고정 reader와 실제 백업 복원에서 fallback 없이 실패한다',
    async (tamper) => {
      const b = await economicBasis()
      const saved = await evaluation(b.body)
      if (tamper === 'engine') {
        expect(() =>
          parseEconomicEvaluationResult1({
            ...saved.revision.document,
            engineVersion: 'enterprise-economic-0.0.0',
          }),
        ).toThrow()
        await f.database.client.exec('alter table observation_revisions disable trigger user')
        await f.database.client.query(
          `update observation_revisions set payload=jsonb_set(payload,'{document,engineVersion}','"enterprise-economic-0.0.0"'::jsonb) where id=$1`,
          [saved.revision.id],
        )
        await f.database.client.exec('alter table observation_revisions enable trigger user')
      } else {
        await f.database.client.exec('alter table observation_revisions disable trigger user')
        await f.database.client.query(
          `update observation_revisions set payload=jsonb_set(payload,'{amount}','"999999"'::jsonb) where id=$1`,
          [b.claim.view.revision.id],
        )
        await f.database.client.exec('alter table observation_revisions enable trigger user')
      }
      expect(
        await http(f.routes.economicRead, undefined, { runId: saved.revision.id }),
      ).toMatchObject({ status: 500 })
      const passphrase = 'synthetic-observation-cross-tamper-only'
      const backup = await createPgliteBackup(f.database.client, passphrase)
      await expect(restoreBackup(backup, passphrase)).rejects.toThrow()
    },
    60_000,
  )

  it('manual·deadline GET은 쓰지 않으며 명시 signal 반복 클릭은 한 원인으로 고정한다', async () => {
    const manual = await condition({ kind: 'manual' })
    const deadline = await condition({ kind: 'deadline', dueAt: '2026-10-31T00:00:00Z' })
    const future = await condition({ kind: 'deadline', dueAt: '2026-11-02T00:00:00Z' })
    const before = await totals()
    expect(
      passed<ObservationViewDto & { judgement: string }>(await readCondition(future), 200)
        .judgement,
    ).toBe('not_matched')
    expect(
      passed<ObservationViewDto & { judgement: string }>(await readCondition(manual), 200)
        .judgement,
    ).toBe('undetermined')
    expect(
      passed<ObservationViewDto & { judgement: string }>(await readCondition(deadline), 200)
        .judgement,
    ).toBe('matched')
    expect(
      passed<ObservationViewDto & { judgement: string }>(await readCondition(deadline), 200)
        .judgement,
    ).toBe('matched')
    expect(await totals()).toEqual(before)
    const fields: ObservationFields = {
      recordKind: 'review_signal',
      serviceId: f.service.entityId,
      conditionRevisionId: manual.revision.id,
      targetRevisionId: f.service.id,
      causeKey: 'manual-cross-request',
      state: 'open',
      newEvaluationRunId: null,
      syntheticDependency: true,
    }
    const first = await revise(fields)
    const repeated = await revise(fields)
    expect(repeated.view.revision.id).toBe(first.view.revision.id)
    expect((await totals()).observations).toBe(before.observations + 1)
    expect((await totals()).audit).toBe(before.audit + 1)
  })

  it.each(['corrected', 'rejected', 'withdrawn'] as const)(
    '실제 E02 %s 상태를 evidence_event GET에 반영하고 signal을 자동 저장하지 않는다',
    async (event) => {
      const view = await condition({ kind: 'evidence_event', event }, f.evidence.id)
      expect(
        passed<ObservationViewDto & { judgement: string }>(await readCondition(view), 200)
          .judgement,
      ).toBe('undetermined')
      if (event === 'corrected') await f.correctSource()
      else
        await f.reviseState({
          state: event === 'withdrawn' ? 'withdrawn' : 'available',
          reasonCode: event === 'withdrawn' ? 'SOURCE_WITHDRAWN' : 'SOURCE_REJECTED',
        })
      const before = await totals()
      expect(
        passed<ObservationViewDto & { judgement: string }>(await readCondition(view), 200)
          .judgement,
      ).toBe('matched')
      expect(await totals()).toEqual(before)
    },
  )

  it('metric reader는 실제 확정 outcome 1을 사용하고 다른 단위·기간과 unsupported 지표를 미확인으로 둔다', async () => {
    const measured = await confirmMeasurement()
    const c: ReviewCondition = {
      kind: 'metric',
      metric: 'valid_outcomes',
      period: f.definition.period,
      operator: 'gte',
      threshold: '1',
      unit: f.definition.unit,
    }
    const good = await condition(c, measured.dataset.revision.id)
    const wrongUnit = await condition({ ...c, unit: 'minute' }, measured.dataset.revision.id)
    const wrongPeriod = await condition(
      { ...c, period: { ...c.period, start: '2026-10-02T00:00:00.000Z' } },
      measured.dataset.revision.id,
    )
    const unsupported = await condition(
      { ...c, metric: 'unregistered_metric' },
      measured.dataset.revision.id,
    )
    const before = await totals()
    expect(
      passed<ObservationViewDto & { judgement: string }>(await readCondition(good), 200).judgement,
    ).toBe('matched')
    for (const view of [wrongUnit, wrongPeriod, unsupported])
      expect(
        passed<ObservationViewDto & { judgement: string }>(await readCondition(view), 200)
          .judgement,
      ).toBe('undetermined')
    expect(await totals()).toEqual(before)
    const references = await f.unitOfWork.readSnapshot(async (tx) => {
      await tx.observationReferences.reviewData!(
        context,
        scope,
        f.service.entityId,
        measured.dataset.revision.id,
        c,
      )
      return tx.observationReferences.requiredReadReferences!()
    })
    expect(references).toContainEqual({
      kind: 'organization',
      organizationId: ORG_ID,
      dataKind: 'measurement',
    })
  })

  it('독립 revenue CSV 정규화·확정·재방문·같은키 반복은 비용과 분리되고 합성 매출로 남는다', async () => {
    const segment = await revise({
      recordKind: 'customer_segment',
      serviceId: f.service.entityId,
      name: '합성 상품 고객군',
      description: '개인정보 없는 시험 고객군',
      syntheticDependency: true,
    })
    const fields = {
      serviceId: f.service.entityId,
      definitionRevisionId: f.definition.id,
      segmentRevisionId: segment.view.revision.id,
      mappingRevisionId: randomUUID(),
      sourceRevisionId: f.source.id,
      parserVersion: 'enterprise-revenue-csv/1',
      period: f.definition.period,
      completeness: 'complete',
      missingScope: null,
      datumBasis: 'assumed',
      syntheticDependency: true,
    }
    const sourceText =
      'transactionKey,transactionAt,periodStart,periodEnd,timeZone,currency,gross,discount,refund,recognized,recognitionPolicy,unit,quantity\r\nsale-cross,2026-10-20T00:00:00Z,2026-10-01T00:00:00.000Z,2026-11-01T00:00:00.000Z,UTC,KRW,18000000,1000000,2000000,15000000,service_period,effective_completion,30000\r\n'
    const p = passed<RevenueImport>(
      await http(f.routes.revenuePreview, { dataMode: 'demo', fields, sourceText }),
    )
    expect(p.errors).toHaveLength(0)
    const validated = passed<RevenueImport>(
      await http(
        f.routes.revenueValidate,
        { dataMode: 'demo', expectedGeneration: 0 },
        { importId: p.id },
      ),
      200,
    )
    const body = {
      dataMode: 'demo',
      expectedImportGeneration: 1,
      validationHash: validated.validationHash,
      expectedRevisionId: null,
      expectedGeneration: 0,
    }
    const key = randomUUID()
    const result = passed<ObservationViewDto>(
      await http(f.routes.revenueConfirm, body, { importId: p.id }, key),
    )
    expect(
      passed<ObservationViewDto>(
        await http(f.routes.revenueConfirm, body, { importId: p.id }, key),
      ),
    ).toEqual(result)
    const read = await http(f.routes.observationRead, undefined, {
      recordKind: 'revenue_dataset',
      entityId: result.revision.entityId,
    })
    expect(passed<ObservationViewDto>(read, 200).revision).toEqual(result.revision)
    expect(result.revision.recordKind).toBe('revenue_dataset')
    if (result.revision.recordKind !== 'revenue_dataset') throw new Error('별도 매출 계약')
    expect(
      summarizeRevenue(result.revision, {
        period: f.definition.period,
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
    expect(
      passed<RevenueImport>(await http(f.routes.revenueRead, undefined, { importId: p.id }), 200)
        .state,
    ).toBe('confirmed')
    expect((await f.database.client.query('select id from measurement_imports')).rows).toHaveLength(
      0,
    )
    expect(JSON.stringify(f.logs)).not.toContain('18000000')
    await f.reviseRights({ read: 'denied' })
    expect(await http(f.routes.revenueRead, undefined, { importId: p.id })).toMatchObject({
      status: 403,
      body: { code: 'EVIDENCE_ACCESS_REVOKED' },
    })
  })

  it('현재 membership 회수는 실제 권리·근거가 남아도 value GET과 멱등 replay를 거부한다', async () => {
    const claim = await revise(f.valueFields())
    await f.database.client.query(
      "update memberships set status='removed',removed_at=now() where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    expect(
      await http(f.routes.observationRead, undefined, {
        recordKind: 'value_claim',
        entityId: claim.view.revision.entityId,
      }),
    ).toMatchObject({ status: 404, body: { code: 'NOT_FOUND' } })
    expect(await http(f.routes.observationRevise, claim.body, {}, claim.key)).toMatchObject({
      status: 404,
      body: { code: 'NOT_FOUND' },
    })
    expect((await totals()).observations).toBe(1)
  })
})
