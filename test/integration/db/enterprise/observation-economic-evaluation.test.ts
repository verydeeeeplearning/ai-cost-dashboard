import { randomUUID } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { beforeEach, afterEach, describe, it, expect } from 'vitest'
import { fixture as costFixture } from '../../../unit/domain/tca/ledger-fixture'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { computeBusinessServiceRevisionHash } from '@/infrastructure/persistence/business-service-schema'
import { parseEconomicEvaluationResult1 } from '@/infrastructure/persistence/economic-evaluation-schema'
import { EvaluateEconomicValue } from '@/application/enterprise/use-cases/evaluate-economic-value'
import { Observations } from '@/application/enterprise/use-cases/observations'
import {
  createObservationFixture,
  observationScope as scope,
  observationContext as context,
  observationMeasurementFields,
  observationDefinition,
} from '../../../support/enterprise-observations'
import { MEASUREMENT_SERVICE_ID, MEASUREMENT_TIME } from '../../../support/enterprise-measurements'
let f: Awaited<ReturnType<typeof createObservationFixture>>,
  u: Observations,
  evaluate: EvaluateEconomicValue
beforeEach(async () => {
  f = await createObservationFixture()
  u = new Observations(f.dependencies)
  evaluate = new EvaluateEconomicValue(f.dependencies)
})
afterEach(async () => {
  await f?.close()
})
async function seed() {
  const period = { ...observationDefinition.period, timeZone: 'UTC' }
  const def = { ...observationDefinition, id: randomUUID(), entityId: randomUUID(), period }
  const definition = { ...def, payloadHash: enterpriseMeasurementRevisionHash(def) }
  const serviceId = MEASUREMENT_SERVICE_ID,
    source = costFixture(),
    serviceRevisionId = randomUUID()
  const serviceRevision = {
    ...scope,
    id: serviceRevisionId,
    entityId: serviceId,
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdBy: context.actor.userId,
    createdAt: MEASUREMENT_TIME,
    name: '합성 비용 서비스',
    purpose: '경제성 결과 고정',
    ownerRole: 'owner',
    organizationalUnitId: null,
    consumerScope: 'internal',
    lifecycleState: 'proposed' as const,
    effectivePeriod: period,
    outcomeDefinitionRevisionIds: [],
    operatingModelRevisionId: null,
    requirementRevisionId: null,
  }
  const meta = { ...scope, createdBy: context.actor.userId, createdAt: MEASUREMENT_TIME }
  const b = {
    ...source.boundary,
    ...meta,
    period,
    target: { type: 'service' as const, serviceId, serviceRevisionId },
  }
  const boundary = { ...b, payloadHash: computeTcaRevisionHash(b) }
  const lines = source.ledger.lines.map((l) => {
    const x = {
      ...l,
      ...meta,
      servicePeriod: {
        ...l.servicePeriod,
        start: '2026-10-01T00:00:00.000Z',
        end: l.servicePeriod.end.replace('T00:00:00Z', 'T00:00:00.000Z'),
        timeZone: period.timeZone,
      },
    }
    return { ...x, payloadHash: computeTcaRevisionHash(x) }
  })
  const l = { ...source.ledger, ...meta, lines },
    ledger = { ...l, payloadHash: computeTcaRevisionHash(l) }
  await f.unitOfWork.writeSnapshot(async (tx) => {
    await tx.measurements.insertOutcomeDefinition(definition)
    await tx.services.saveRevision(scope, {
      serviceId,
      revision: {
        ...serviceRevision,
        payloadHash: computeBusinessServiceRevisionHash(serviceRevision),
      },
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await tx.costLedgers.insertLedger({
      ...scope,
      id: ledger.entityId,
      currentRevisionId: null,
      generation: 0,
      createdAt: MEASUREMENT_TIME,
      updatedAt: MEASUREMENT_TIME,
      createdBy: context.actor.userId,
    })
    await tx.costLedgers.insertBoundaryRevision(boundary)
    for (const line of lines) await tx.costLedgers.insertCostLineRevision(line)
    await tx.costLedgers.saveLedgerRevision(scope, {
      revision: ledger,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
  })
  const p = await u.previewMeasurement(context, {
    scope,
    fields: { ...observationMeasurementFields(), period, definitionRevisionId: definition.id },
    sourceText: JSON.stringify([
      { ...JSON.parse(f.sourceText)[0], period, definitionRevisionId: definition.id },
    ]),
    sourceLocation: 'fixture/outcome.json',
  })
  const v = await u.validateMeasurement(context, {
    scope,
    importId: p.import.id,
    expectedGeneration: 0,
    mappingRevisionId: p.import.mappingRevisionId,
  })
  const d = await u.confirmMeasurement(context, {
    scope,
    importId: p.import.id,
    expectedImportGeneration: 1,
    validationHash: v.validationHash,
    expectedRevisionId: null,
    expectedGeneration: 0,
  })
  const claim = await u.revise(context, {
    scope,
    fields: {
      recordKind: 'value_claim',
      serviceId,
      period,
      currency: 'KRW',
      recognitionBasis: 'period_cost',
      scopeKey: 'tca',
      kind: 'cash_saving',
      amount: '60000000',
      effectKey: 'synthetic-value-1',
      duplicateResolution: 'representative',
      state: 'draft',
      evidenceRevisionIds: [],
      adjustments: [],
      syntheticDependency: true,
    },
    expectedRevisionId: null,
    expectedGeneration: 0,
  })
  return {
    serviceId,
    costLedgerRevisionId: ledger.id,
    outcomeDatasetRevisionId: d.revision.id,
    valueRevisionIds: [claim.revision.id],
    investmentAssumption: '10000000',
  }
}
describe('고정 원장·관측·가치에서 Economic1 실제 저장', () => {
  it('V14 가치 반려·명시 신호·새 평가 연결 뒤에도 과거 고정 결과는 불변이다', async () => {
    const input = await seed(),
      saved = await evaluate.execute(context, { ...input, scope })
    const prior = await f
      .ports()
      .observations.getRevision(scope, 'value_claim', input.valueRevisionIds[0]!)
    if (!prior || prior.recordKind !== 'value_claim') throw new Error()
    const {
      id: _id,
      entityId: _entity,
      revisionNo: _no,
      parentRevisionId: _parent,
      schemaVersion: _schema,
      payloadHash: _hash,
      createdBy: _actor,
      createdAt: _at,
      organizationId: _org,
      dataMode: _mode,
      ...fields
    } = prior
    void _id
    void _entity
    void _no
    void _parent
    void _schema
    void _hash
    void _actor
    void _at
    void _org
    void _mode
    await u.revise(context, {
      scope,
      fields: { ...fields, state: 'rejected' },
      entityId: prior.entityId,
      expectedRevisionId: prior.id,
      expectedGeneration: 1,
    })
    const condition = await u.revise(context, {
      scope,
      fields: {
        recordKind: 'review_condition',
        serviceId: input.serviceId,
        targetRevisionId: saved.id,
        condition: { kind: 'evidence_event', event: 'rejected' },
      },
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    const signalFields = {
      recordKind: 'review_signal' as const,
      serviceId: input.serviceId,
      conditionRevisionId: condition.revision.id,
      targetRevisionId: saved.id,
      causeKey: `value-rejected:${prior.id}`,
      state: 'open' as const,
      newEvaluationRunId: null,
      syntheticDependency: true,
    }
    const signal = await u.revise(context, {
      scope,
      fields: signalFields,
      expectedRevisionId: null,
      expectedGeneration: 0,
    })
    await expect(
      u.revise(context, {
        scope,
        fields: { ...signalFields, state: 'resolved', newEvaluationRunId: saved.id },
        entityId: signal.revision.entityId,
        expectedRevisionId: signal.revision.id,
        expectedGeneration: 1,
      }),
    ).rejects.toMatchObject({ code: 'COMPARISON_SCOPE_MISMATCH' })
    const next = await evaluate.execute(context, { ...input, scope })
    expect(next.document.value).toMatchObject({
      status: 'unknown',
      reasonCode: 'VALUE_REJECTED',
      netBenefit: null,
    })
    expect(next.document.roi.ratio).toBeNull()
    const resolved = await u.revise(context, {
      scope,
      fields: { ...signalFields, state: 'resolved', newEvaluationRunId: next.id },
      entityId: signal.revision.entityId,
      expectedRevisionId: signal.revision.id,
      expectedGeneration: 1,
    })
    expect(resolved.revision).toMatchObject({ state: 'resolved', newEvaluationRunId: next.id })
    expect(
      await f.ports().observations.getRevision(scope, 'economic_evaluation', saved.id),
    ).toEqual(saved)
    expect(await f.ports().observations.getRevision(scope, 'value_claim', prior.id)).toEqual(prior)
  })
  it('독립 oracle 비용5450만·순편익550만·가정ROI0.55와 고정 manifest를 저장한다', async () => {
    const input = await seed()
    const saved = await evaluate.execute(context, { ...input, scope })
    expect(saved.document.cost).toMatchObject({ status: 'calculated', amount: '54500000' })
    expect(saved.document.value).toMatchObject({
      status: 'calculated',
      netBenefit: '5500000',
      basis: 'assumed',
    })
    expect(saved.document.roi).toMatchObject({ status: 'calculated', ratio: '0.55' })
    expect(parseEconomicEvaluationResult1(saved.document)).toEqual(saved.document)
    const read = await f.ports().observations.getRevision(scope, 'economic_evaluation', saved.id)
    expect(read).toEqual(saved)
    expect(saved.document.syntheticDependency).toBe(true)
    const doc = {
      ...saved.document,
      manifest: { ...saved.document.manifest, costLedgerHash: 'f'.repeat(64) },
    }
    doc.inputHash = await f.dependencies.hasher.sha256Hex(canonicalJson(doc.manifest))
    const { resultHash: _resultHash, ...body } = doc
    void _resultHash
    doc.resultHash = await f.dependencies.hasher.sha256Hex(canonicalJson(body))
    const wrong = { ...saved, id: randomUUID(), entityId: randomUUID(), document: doc }
    wrong.payloadHash = enterpriseMeasurementRevisionHash(wrong)
    await expect(
      f.unitOfWork.writeSnapshot((tx) =>
        tx.observations.save(wrong, { revisionId: null, generation: 0 }),
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('자료가 없는 가치는 미확인이고 다른 기간/업무 평가 결합을 차단한다', async () => {
    const input = await seed()
    const unknown = await evaluate.execute(context, { ...input, scope, valueRevisionIds: [] })
    expect(unknown.document.value).toMatchObject({
      status: 'unknown',
      reasonCode: 'VALUE_MISSING',
      netBenefit: null,
    })
    expect(unknown.document.roi.ratio).toBeNull()
    f.setRightsRevoked(true)
    await expect(evaluate.execute(context, { ...input, scope })).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
    f.setRightsRevoked(false)
    await expect(
      evaluate.execute(context, { ...input, scope, serviceId: randomUUID() }),
    ).rejects.toMatchObject({ code: 'COMPARISON_SCOPE_MISMATCH' })
  })
  it('중복 value revision 입력을 차단하고 감사 실패 시 실행 저장을 rollback한다', async () => {
    const input = await seed()
    await expect(
      evaluate.execute(context, {
        ...input,
        scope,
        valueRevisionIds: [...input.valueRevisionIds, ...input.valueRevisionIds],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    f.setAuditFailure(true)
    await expect(evaluate.execute(context, { ...input, scope })).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
    expect(
      (
        await f.database.client.query(
          "select * from observation_revisions where record_kind='economic_evaluation'",
        )
      ).rows,
    ).toHaveLength(0)
  })
})
