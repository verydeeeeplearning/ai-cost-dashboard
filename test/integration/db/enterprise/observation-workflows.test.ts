import { randomUUID } from 'node:crypto'
import { beforeEach, afterEach, describe, it, expect } from 'vitest'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { summarizeOutcomeMeasurements } from '@/domain/enterprise/measurement'
import {
  createObservationFixture,
  observationScope as scope,
  observationContext as context,
  observationMeasurementFields,
  observationDefinition,
} from '../../../support/enterprise-observations'
import { MEASUREMENT_SERVICE_ID } from '../../../support/enterprise-measurements'
import type { ObservationFields } from '@/application/enterprise/dtos/observations'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'
let fixture: Awaited<ReturnType<typeof createObservationFixture>>, usecases: Observations
beforeEach(async () => {
  fixture = await createObservationFixture()
  usecases = new Observations(fixture.dependencies)
})
afterEach(async () => {
  await fixture?.close()
})
const segmentFields = (): ObservationFields => ({
  recordKind: 'customer_segment',
  serviceId: MEASUREMENT_SERVICE_ID,
  name: '합성 고객군',
  description: '개인정보 없는 가정',
  syntheticDependency: true,
})
const segment = () =>
  usecases.revise(context, {
    scope,
    fields: segmentFields(),
    expectedRevisionId: null,
    expectedGeneration: 0,
  })
const preview = () =>
  usecases.previewMeasurement(context, {
    scope,
    fields: observationMeasurementFields(),
    sourceText: fixture.sourceText,
    sourceLocation: 'fixture/outcome.json',
  })
const confirm = async () => {
  const p = await preview()
  const v = await usecases.validateMeasurement(context, {
    scope,
    importId: p.import.id,
    expectedGeneration: 0,
    mappingRevisionId: p.import.mappingRevisionId,
  })
  return usecases.confirmMeasurement(context, {
    scope,
    importId: p.import.id,
    expectedImportGeneration: 1,
    validationHash: v.validationHash,
    expectedRevisionId: null,
    expectedGeneration: 0,
  })
}
describe('합성 관측의 실제 격리 DB 저장', () => {
  it('미리보기 재수입은 동일 ID이며 실적은 미확정이다', async () => {
    const fields = observationMeasurementFields()
    const input = {
      scope,
      fields,
      sourceText: fixture.sourceText,
      sourceLocation: 'fixture/outcome.json',
    }
    const a = await usecases.previewMeasurement(context, input),
      b = await usecases.previewMeasurement(context, input)
    expect(a.import.id).toBe(b.import.id)
    expect(a.outcomeConfirmed).toBe(false)
    expect(a.import.records).toHaveLength(1)
    expect(
      (await fixture.database.client.query('select * from observation_test_events')).rows,
    ).toHaveLength(1)
  })
  it('확정·대체는 새 개정이며 과거 해시·원문은 보존한다', async () => {
    const first = await confirm()
    const fields = observationMeasurementFields()
    const p = await usecases.previewMeasurement(context, {
      scope,
      fields,
      sourceText: fixture.sourceText,
      sourceLocation: 'fixture/outcome.json',
    })
    const v = await usecases.validateMeasurement(context, {
      scope,
      importId: p.import.id,
      expectedGeneration: 0,
      mappingRevisionId: fields.mappingRevisionId,
    })
    const next = await usecases.confirmMeasurement(context, {
      scope,
      importId: p.import.id,
      datasetId: first.revision.entityId,
      expectedImportGeneration: 1,
      validationHash: v.validationHash,
      expectedRevisionId: first.revision.id,
      expectedGeneration: 1,
    })
    expect(next.revision.supersedesRevisionId).toBe(first.revision.id)
    expect(await fixture.ports().measurements.getDatasetRevision(scope, first.revision.id)).toEqual(
      first.revision,
    )
    expect(
      (await fixture.ports().measurements.currentDataset(scope, first.revision.entityId))?.id,
    ).toBe(next.revision.id)
  })
  it('권리 회수·stale generation·재확정을 차단한다', async () => {
    const p = await preview()
    await expect(
      usecases.validateMeasurement(context, {
        scope,
        importId: p.import.id,
        expectedGeneration: 9,
        mappingRevisionId: p.import.mappingRevisionId,
      }),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    const v = await usecases.validateMeasurement(context, {
      scope,
      importId: p.import.id,
      expectedGeneration: 0,
      mappingRevisionId: p.import.mappingRevisionId,
    })
    fixture.setRightsRevoked(true)
    await expect(
      usecases.confirmMeasurement(context, {
        scope,
        importId: p.import.id,
        expectedImportGeneration: 1,
        validationHash: v.validationHash,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect((await fixture.ports().measurements.getImport(scope, p.import.id))?.state).toBe(
      'validated',
    )
  })
  it('감사 실패 시 수입·head가 rollback된다', async () => {
    fixture.setAuditFailure(true)
    await expect(preview()).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(
      (await fixture.database.client.query('select * from measurement_imports')).rows,
    ).toHaveLength(0)
    expect(
      (await fixture.database.client.query('select * from observation_test_events')).rows,
    ).toHaveLength(0)
  })
  it('open cohort와 부분범위의 완료 분모는 unknown이다', async () => {
    const fixed = await confirm()
    expect(
      summarizeOutcomeMeasurements(
        { ...fixed.revision, cohort: { ...fixed.revision.cohort, closed: false } },
        observationDefinition,
      ),
    ).toMatchObject({ status: 'unknown', reasonCode: 'COHORT_INCOMPLETE' })
    expect(
      summarizeOutcomeMeasurements(
        {
          ...fixed.revision,
          completeness: { kind: 'partial', missingScope: '미입수', excludedRecordKeys: [] },
        },
        observationDefinition,
      ),
    ).toMatchObject({ status: 'unknown', reasonCode: 'PARTIAL_SCOPE' })
  })
  it('관측 head CAS·불변 DB trigger·조직/mode 격리를 확인한다', async () => {
    const first = await segment()
    const input = {
      scope,
      fields: { ...segmentFields(), name: '정정 고객군' } as ObservationFields,
      entityId: first.revision.entityId,
      expectedRevisionId: first.revision.id,
      expectedGeneration: 1,
    }
    const next = await usecases.revise(context, input)
    expect(next.generation).toBe(2)
    await expect(usecases.revise(context, input)).rejects.toMatchObject({
      code: 'REVISION_CONFLICT',
    })
    expect(
      await fixture
        .ports()
        .observations.getRevision(
          { ...scope, dataMode: 'customer' },
          'customer_segment',
          first.revision.id,
        ),
    ).toBeNull()
    expect(
      await fixture
        .ports()
        .observations.getRevision(
          { ...scope, organizationId: randomUUID() },
          'customer_segment',
          first.revision.id,
        ),
    ).toBeNull()
    await expect(
      fixture.database.client.query(
        'update observation_revisions set payload_hash=$1 where id=$2',
        ['a'.repeat(64), first.revision.id],
      ),
    ).rejects.toThrow('immutable')
  })
  it('같은 조건/대상/원인 신호는 한 번 기록하고 해결은 새 평가가 필요하다', async () => {
    const target = randomUUID()
    const condition = await usecases.revise(context, {
      scope,
      fields: {
        recordKind: 'review_condition',
        serviceId: MEASUREMENT_SERVICE_ID,
        targetRevisionId: target,
        condition: { kind: 'manual' },
      },
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    const read = () =>
      usecases.read(context, {
        scope,
        recordKind: 'review_condition',
        entityId: condition.revision.entityId,
      })
    expect(await read()).toMatchObject({ judgement: 'undetermined' })
    fixture.setReviewData({ manual: true })
    expect(await read()).toMatchObject({ judgement: 'matched' })
    expect(
      (
        await fixture.database.client.query(
          "select * from observation_entities where record_kind='review_signal'",
        )
      ).rows,
    ).toHaveLength(0)
    const fields: ObservationFields = {
      recordKind: 'review_signal',
      serviceId: MEASUREMENT_SERVICE_ID,
      conditionRevisionId: condition.revision.id,
      targetRevisionId: target,
      causeKey: 'billing-correction:1',
      state: 'open',
      newEvaluationRunId: null,
      syntheticDependency: true,
    }
    const a = await usecases.revise(context, {
        scope,
        fields,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
      b = await usecases.revise(context, {
        scope,
        fields,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    expect(a.revision.id).toBe(b.revision.id)
    await expect(
      usecases.revise(context, {
        scope,
        fields: { ...fields, state: 'resolved' },
        entityId: a.revision.entityId,
        expectedRevisionId: a.revision.id,
        expectedGeneration: 1,
      }),
    ).rejects.toThrow()
    expect(
      (
        await fixture.database.client.query(
          "select * from observation_entities where record_kind='review_signal'",
        )
      ).rows,
    ).toHaveLength(1)
  })
  it('비민감 가치 초안은 분리되고 합성 finance 확정은 거부된다', async () => {
    const fields: ObservationFields = {
      recordKind: 'value_claim',
      serviceId: MEASUREMENT_SERVICE_ID,
      period: observationDefinition.period,
      currency: 'KRW',
      recognitionBasis: 'period_cost',
      scopeKey: 'tca',
      kind: 'cash_saving',
      amount: '100',
      effectKey: 'saving-1',
      duplicateResolution: 'unresolved',
      state: 'draft',
      evidenceRevisionIds: [],
      adjustments: [],
      syntheticDependency: true,
    }
    await fixture.database.client.query(
      "update memberships set roles=array['editor']::text[] where organization_id=$1 and user_id=$2",
      [scope.organizationId, context.actor.userId],
    )
    await expect(
      usecases.readMeasurement(context, scope, randomUUID(), 'import'),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    const draft = await usecases.revise(context, {
      scope,
      fields,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    expect(draft.revision.recordKind).toBe('value_claim')
    await expect(
      usecases.revise(context, {
        scope,
        fields: { ...fields, state: 'finance_confirmed' },
        entityId: draft.revision.entityId,
        expectedRevisionId: draft.revision.id,
        expectedGeneration: 1,
      }),
    ).rejects.toThrow()
  })
  it('저장 payload와 typed 행 대사로 tamper를 거부한다', async () => {
    const saved = await segment()
    const revision = { ...saved.revision, name: '변조' }
    expect(enterpriseMeasurementRevisionHash(revision)).not.toBe(saved.revision.payloadHash)
    await expect(
      fixture.unitOfWork.writeSnapshot((tx) =>
        tx.observations.save(
          {
            ...saved.revision,
            id: randomUUID(),
            entityId: randomUUID(),
            payloadHash: 'a'.repeat(64),
          },
          { revisionId: null, generation: 0 },
        ),
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('합성 CSV160000/154800분을 원문 hash와 실제 DB dataset에 보존한다', async () => {
    const fields = {
      ...observationMeasurementFields(),
      measurementKind: 'labor' as const,
      unit: 'person_minute' as const,
      parserVersion: 'enterprise-measurement-csv/1',
    }
    const header =
      'sourceRecordKey,serviceId,definitionRevisionId,populationId,periodStart,periodEnd,timeZone,occurredAt,phase,roleId,economicEventId,valueStatus,quantity,unit,reasonCode'
    const row = (phase: string, quantity: string) =>
      `${phase},${fields.serviceId},${fields.definitionRevisionId},${fields.populationId},${fields.period.start},${fields.period.end},${fields.period.timeZone},2026-10-31T00:00:00.000Z,${phase},reviewer,${phase}-event,known,${quantity},person_minute,`
    const p = await usecases.previewMeasurement(context, {
      scope,
      fields,
      sourceText: `${header}\n${row('baseline', '160000')}\n${row('alternative', '154800')}`,
      sourceLocation: 'fixture/labor.csv',
    })
    const v = await usecases.validateMeasurement(context, {
      scope,
      importId: p.import.id,
      expectedGeneration: 0,
      mappingRevisionId: fields.mappingRevisionId,
    })
    const d = await usecases.confirmMeasurement(context, {
      scope,
      importId: p.import.id,
      expectedImportGeneration: 1,
      validationHash: v.validationHash,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    expect(d.revision.records).toMatchObject([
      { value: { quantity: '160000', unit: 'person_minute' } },
      { value: { quantity: '154800', unit: 'person_minute' } },
    ])
    expect(
      (await fixture.ports().measurements.getDatasetRevision(scope, d.revision.id))?.sourceHash,
    ).toBe(p.import.sourceHash)
  })
  it('공동 품질 관측의 주변 통과율을 곱하지 않는다', async () => {
    const d = await confirm()
    const row = {
      kind: 'quality' as const,
      evaluationStage: 'joint_quality_slo' as const,
      sourceRecordKey: 'quality-summary',
      serviceId: MEASUREMENT_SERVICE_ID,
      definitionRevisionId: observationDefinition.id,
      populationId: observationDefinition.populationId,
      period: observationDefinition.period,
      occurredAt: '2026-10-31T00:00:00.000Z',
      populationCount: '100',
      eligibleCount: '100',
      missingCount: '0',
      qualityPassedCount: '90',
      sloPassedCount: '90',
      jointPassedCount: null,
      jointBasis: 'marginal_only' as const,
      sampleMethod: 'full_population' as const,
    }
    expect(
      summarizeOutcomeMeasurements(
        { ...d.revision, measurementKind: 'quality', records: [row] },
        observationDefinition,
      ),
    ).toMatchObject({ status: 'unknown', reasonCode: 'JOINT_NOT_OBSERVED' })
  })
})
