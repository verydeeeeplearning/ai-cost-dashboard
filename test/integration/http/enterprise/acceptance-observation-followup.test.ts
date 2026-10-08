import { recordEvidence } from '../../../support/enterprise-acceptance/record-evidence'
import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { createNumericHttpFixture } from '../../../support/enterprise-acceptance/numeric-http'
import { outcomeRow } from '../../../support/enterprise-measurements'
import { callRoute, type RouteHandler } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'
import type {
  ObservationFields,
  ObservationViewDto,
  MeasurementImportViewDto,
  MeasurementDatasetViewDto,
} from '@/application/enterprise/dtos/observations'
import type { EconomicEvaluationRevision } from '@/domain/enterprise/economic-evaluation'

let f: Awaited<ReturnType<typeof createNumericHttpFixture>> | undefined
afterEach(async () => f?.close())
const http = (
  handler: RouteHandler,
  body?: unknown,
  params: Record<string, string> = {},
  key = randomUUID(),
) =>
  callRoute(
    handler,
    new Request(
      'https://example.test/api/organizations/' + ORG_ID + '/enterprise/observations?dataMode=demo',
      {
        method: body === undefined ? 'GET' : 'POST',
        headers:
          body === undefined
            ? {}
            : {
                Origin: 'https://example.test',
                Authorization: 'Bearer synthetic-acceptance',
                'Content-Type': 'application/json',
                'Idempotency-Key': key,
              },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
    ),
    { organizationId: ORG_ID, ...params },
  )
async function revise(fields: ObservationFields, previous?: ObservationViewDto) {
  const response = await http(f!.observationRoutes.observationRevise, {
    dataMode: 'demo',
    fields,
    expectedRevisionId: previous?.revision.id ?? null,
    expectedGeneration: previous?.generation ?? 0,
    ...(previous ? { entityId: previous.revision.entityId } : {}),
  })
  expect(response.status, JSON.stringify(response.body)).toBe(201)
  return response.body as ObservationViewDto
}
async function measurement(attempts = 1) {
  const fields = f!.measurementFields(1)
  const text = JSON.stringify(
    Array.from({ length: attempts }, (_, index) =>
      outcomeRow({
        sourceRecordKey: 'numeric-attempt-' + index,
        outcomeId: 'one-outcome',
        attemptNo: index + 1,
        period: fields.period,
      }),
    ),
  )
  const preview = await http(f!.observationRoutes.measurementPreview, {
    dataMode: 'demo',
    fields,
    sourceText: text,
    sourceLocation: 'upload:acceptance-attempts',
  })
  expect(preview.status, JSON.stringify(preview.body)).toBe(201)
  const imported = preview.body as MeasurementImportViewDto
  const validate = await http(
    f!.observationRoutes.measurementValidate,
    { dataMode: 'demo', expectedGeneration: 0, mappingRevisionId: fields.mappingRevisionId },
    { importId: imported.import.id },
  )
  expect(validate.status, JSON.stringify(validate.body)).toBe(200)
  const confirm = await http(
    f!.observationRoutes.measurementConfirm,
    {
      dataMode: 'demo',
      expectedImportGeneration: 1,
      validationHash: (validate.body as { validationHash: string }).validationHash,
      expectedRevisionId: null,
      expectedGeneration: 0,
    },
    { importId: imported.import.id },
  )
  expect(confirm.status, JSON.stringify(confirm.body)).toBe(201)
  return confirm.body as MeasurementDatasetViewDto
}
async function evaluate(body: unknown) {
  const response = await http(f!.observationRoutes.economicEvaluate, body)
  expect(response.status, JSON.stringify(response.body)).toBe(201)
  return response.body as EconomicEvaluationRevision
}
describe('V3·V4 실제 관측 분모·편익 정정·후속 원인', () => {
  it('[G10 V11]동일결과3시도의300원은 모두 비용에 남고 유효결과는1이며 편익 누락ROI는 미확인이다', async () => {
    f = await createNumericHttpFixture()
    const ledger = await f.narrowLedger(['100', '100', '100'])
    const dataset = await measurement(3)
    const run = await evaluate({
      dataMode: 'demo',
      serviceId: f.service.entityId,
      costLedgerRevisionId: ledger.ledger.id,
      outcomeDatasetRevisionId: dataset.revision.id,
      valueRevisionIds: [],
      investmentAssumption: '1000',
    })
    expect(run.document.cost).toMatchObject({ status: 'calculated', amount: '300' })
    expect(run.document.outcome).toMatchObject({ status: 'calculated', value: '1' })
    expect(run.document.value).toMatchObject({ status: 'unknown', netBenefit: null })
    expect(run.document.roi).toMatchObject({ status: 'unknown', ratio: null })
    expect(run.document.syntheticDependency).toBe(true)
    const rows = (
      await f.database.client.query<{ payload: { records: unknown[] } }>(
        'select payload from measurement_dataset_revisions where id=$1',
        [dataset.revision.id],
      )
    ).rows
    expect(rows[0]!.payload.records).toHaveLength(3)
    await recordEvidence('three-attempts', { ledger, dataset, run, rows })
  }, 60_000)

  it('[V14 EE-FLOW-04]편익 거부 개정 후 새 실행은 미확인이고 이전실행·해시·저장bytes는 같다', async () => {
    f = await createNumericHttpFixture()
    const dataset = await measurement(),
      claim = await revise(f.valueFields())
    const body = {
      dataMode: 'demo',
      serviceId: f.service.entityId,
      costLedgerRevisionId: f.saved.ledger.id,
      outcomeDatasetRevisionId: dataset.revision.id,
      valueRevisionIds: [claim.revision.id],
      investmentAssumption: '10000000',
    }
    const fixed = await evaluate(body)
    expect(fixed.document.value).toMatchObject({
      status: 'calculated',
      netBenefit: '5500000',
      basis: 'assumed',
    })
    const raw = async () =>
      (
        await f!.database.client.query(
          'select id,payload_hash,payload::text from observation_revisions where id=$1',
          [fixed.id],
        )
      ).rows
    const before = await raw()
    const rejected = await revise(f.valueFields({ state: 'rejected' }), claim)
    const next = await evaluate({ ...body, valueRevisionIds: [rejected.revision.id] })
    expect(next.document.roi).toMatchObject({ status: 'unknown', ratio: null })
    expect(next.document.value.netBenefit).toBeNull()
    expect(await raw()).toEqual(before)
    const read = await http(f.observationRoutes.economicRead, undefined, { runId: fixed.id })
    expect(read.status).toBe(200)
    expect((read.body as ObservationViewDto).revision).toEqual(fixed)
    await recordEvidence('rejected-value', {
      claim,
      rejected,
      fixed,
      next,
      before,
      after: await raw(),
    })
    expect(
      (await f.database.client.query('select id from enterprise_budget_links')).rows,
    ).toHaveLength(0)
  }, 60_000)

  it('[EE-MODEL-13]미입력과불충족 판정을 구분하고 같은 원인 반복은 후속signal 한 건이다', async () => {
    f = await createNumericHttpFixture()
    const manual = await revise({
      recordKind: 'review_condition',
      serviceId: f.service.entityId,
      targetRevisionId: f.service.id,
      condition: { kind: 'manual' },
    })
    const future = await revise({
      recordKind: 'review_condition',
      serviceId: f.service.entityId,
      targetRevisionId: f.service.id,
      condition: { kind: 'deadline', dueAt: '2026-11-02T00:00:00Z' },
    })
    const raw = async () =>
      (
        await f!.database.client.query(
          'select id,payload_hash,payload::text from observation_revisions where id in ($1,$2) order by id',
          [manual.revision.id, future.revision.id],
        )
      ).rows
    const before = await raw()
    const read = (view: ObservationViewDto) =>
      http(f!.observationRoutes.observationRead, undefined, {
        recordKind: 'review_condition',
        entityId: view.revision.entityId,
      })
    expect((await read(manual)).body).toMatchObject({ judgement: 'undetermined' })
    expect((await read(future)).body).toMatchObject({ judgement: 'not_matched' })
    const fields: ObservationFields = {
      recordKind: 'review_signal',
      serviceId: f.service.entityId,
      conditionRevisionId: manual.revision.id,
      targetRevisionId: f.service.id,
      causeKey: 'numeric-decision-same-cause',
      state: 'open',
      newEvaluationRunId: null,
      syntheticDependency: true,
    }
    const first = await revise(fields),
      repeat = await revise(fields)
    expect(repeat.revision.id).toBe(first.revision.id)
    await recordEvidence('followup-cause', {
      manual,
      future,
      first,
      repeat,
      before,
      after: await raw(),
    })
    expect(
      (
        await f.database.client.query(
          "select id from observation_revisions where record_kind='review_signal'",
        )
      ).rows,
    ).toHaveLength(1)
    expect(
      (
        await f.database.client.query(
          "select id from audit_events where details->>'recordKind'='review_signal'",
        )
      ).rows,
    ).toHaveLength(1)
    expect(await raw()).toEqual(before)
  }, 60_000)
})
