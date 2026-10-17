import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EvaluateEconomicValue } from '@/application/enterprise/use-cases/evaluate-economic-value'
import type { ObservationFields } from '@/application/enterprise/dtos/observations'
import type { EnterpriseMeasurement } from '@/domain/enterprise/measurement-record'
import type { ReviewCondition } from '@/domain/enterprise/review-condition'
import { outcomeRow } from '../../../support/enterprise-measurements'
import { createObservationCoverageFixture } from '../../../support/enterprise-observations-coverage'
import {
  coverageDefinition,
  coverageHttp,
  coveragePassed,
  coverageMeasurement,
  coverageRevise,
  coverageService,
  observationStoredState,
  observations,
  type CoverageFixture,
} from '../../../support/enterprise-observations-coverage-actions'

let f: CoverageFixture
async function preview() {
  return observations(f).previewMeasurement(f.context, {
    scope: f.scope,
    fields: f.measurementFields(),
    sourceText: f.measurementText(),
    sourceLocation: 'upload:synthetic-coverage-preview',
  })
}
async function condition(targetRevisionId: string, c: ReviewCondition = { kind: 'manual' }) {
  return coverageRevise(f, {
    recordKind: 'review_condition',
    serviceId: f.service.entityId,
    targetRevisionId,
    condition: c,
  })
}
const signal = (
  conditionRevisionId: string,
  targetRevisionId: string,
  changes: Partial<Extract<ObservationFields, { recordKind: 'review_signal' }>> = {},
): ObservationFields => ({
  recordKind: 'review_signal',
  serviceId: f.service.entityId,
  conditionRevisionId,
  targetRevisionId,
  causeKey: 'synthetic-user-follow-up',
  state: 'open',
  newEvaluationRunId: null,
  syntheticDependency: true,
  ...changes,
})

describe('E06 관측·가치·reviewData 거부와 GET 저장 불변', () => {
  beforeEach(async () => {
    f = await createObservationCoverageFixture()
  })
  afterEach(async () => {
    await f?.close()
  })

  it.each(['service', 'definition'] as const)(
    '측정 preview는 없는 %s를 생성하지 않는다',
    async (kind) => {
      const before = await observationStoredState(f)
      await expect(
        observations(f).previewMeasurement(f.context, {
          scope: f.scope,
          fields: {
            ...f.measurementFields(),
            ...(kind === 'service'
              ? { serviceId: randomUUID() }
              : { definitionRevisionId: randomUUID() }),
          },
          sourceText: f.measurementText(),
          sourceLocation: 'upload:unknown-coverage-reference',
        }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
      expect(await observationStoredState(f)).toEqual(before)
    },
  )
  it.each([
    { name: '모집단', change: { populationId: 'different-cohort' } },
    { name: '단위', change: { unit: 'request' as const } },
    { name: '기간 시작', change: { period: { start: '2026-10-02T00:00:00.000Z' } } },
    { name: '기간 종료', change: { period: { end: '2026-10-31T00:00:00.000Z' } } },
    { name: '시간대', change: { period: { timeZone: 'Asia/Seoul' } } },
  ])('$name 불일치 측정은 raw bytes·import·감사를 남기지 않는다', async ({ change }) => {
    const before = await observationStoredState(f)
    await expect(
      observations(f).previewMeasurement(f.context, {
        scope: f.scope,
        fields: {
          ...f.measurementFields(),
          ...change,
          period: { ...f.definition.period, ...('period' in change ? change.period : {}) },
        },
        sourceText: f.measurementText(),
        sourceLocation: 'upload:scope-mismatch-synthetic',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT', field: 'definitionRevisionId' })
    expect(await observationStoredState(f)).toEqual(before)
  })
  it('없는 import 검증·확정과 dataset GET은 NOT_FOUND이며 쓰기 0이다', async () => {
    const u = observations(f),
      id = randomUUID(),
      before = await observationStoredState(f)
    await expect(
      u.validateMeasurement(f.context, {
        scope: f.scope,
        importId: id,
        expectedGeneration: 0,
        mappingRevisionId: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      u.confirmMeasurement(f.context, {
        scope: f.scope,
        importId: id,
        expectedImportGeneration: 1,
        validationHash: 'a'.repeat(64),
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(u.readMeasurement(f.context, f.scope, id, 'import')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    await expect(u.readMeasurement(f.context, f.scope, id, 'dataset')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    await expect(u.readRevenueImport(f.context, f.scope, id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    expect(await observationStoredState(f)).toEqual(before)
  })
  it('확정되지 않은 preview 재수입은 audit를 추가하지 않고 stale 검증·잘못된 hash·정정 ID 누락은 rollback한다', async () => {
    const u = observations(f),
      p = await preview()
    const before = await observationStoredState(f)
    expect(
      await u.previewMeasurement(f.context, {
        scope: f.scope,
        fields: { ...f.measurementFields(), mappingRevisionId: p.import.mappingRevisionId },
        sourceText: f.measurementText(),
        sourceLocation: 'upload:synthetic-coverage-preview',
      }),
    ).toEqual(p)
    expect(await observationStoredState(f)).toEqual(before)
    const v = await u.validateMeasurement(f.context, {
      scope: f.scope,
      importId: p.import.id,
      expectedGeneration: 0,
      mappingRevisionId: p.import.mappingRevisionId,
    })
    const validated = await observationStoredState(f)
    await expect(
      u.validateMeasurement(f.context, {
        scope: f.scope,
        importId: p.import.id,
        expectedGeneration: 0,
        mappingRevisionId: p.import.mappingRevisionId,
      }),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    await expect(
      u.confirmMeasurement(f.context, {
        scope: f.scope,
        importId: p.import.id,
        expectedImportGeneration: 1,
        validationHash: 'f'.repeat(64),
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    await expect(
      u.confirmMeasurement(f.context, {
        scope: f.scope,
        importId: p.import.id,
        expectedImportGeneration: 1,
        validationHash: v.validationHash,
        expectedRevisionId: randomUUID(),
        expectedGeneration: 1,
      }),
    ).rejects.toMatchObject({ code: 'MALFORMED_REQUEST' })
    expect(await observationStoredState(f)).toEqual(validated)
  })
  it('첫 가치 생성의 검토 상태와 없는 head 수정은 거부한다', async () => {
    const before = await observationStoredState(f)
    await expect(
      coverageRevise(f, f.valueFields({ state: 'reviewed', duplicateResolution: 'unresolved' })),
    ).rejects.toMatchObject({ code: 'INVALID_CHANGE_SET_TRANSITION' })
    await expect(
      observations(f).revise(f.context, {
        scope: f.scope,
        fields: f.valueFields(),
        entityId: randomUUID(),
        expectedRevisionId: randomUUID(),
        expectedGeneration: 1,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(await observationStoredState(f)).toEqual(before)
  })
  it('같은 draft 상태의 금액 정정은 새 개정으로 남기고 다른 서비스로 head를 옮기지 않는다', async () => {
    const fields = f.valueFields({ duplicateResolution: 'unresolved' })
    const draft = await coverageRevise(f, fields)
    const corrected = await coverageRevise(f, { ...fields, amount: '70000000' }, draft)
    expect(corrected.revision).toMatchObject({
      parentRevisionId: draft.revision.id,
      amount: '70000000',
      state: 'draft',
    })
    const other = await coverageService(f),
      before = await observationStoredState(f)
    await expect(
      coverageRevise(f, { ...fields, serviceId: other.entityId }, corrected),
    ).rejects.toMatchObject({ code: 'COMPARISON_SCOPE_MISMATCH' })
    expect(await observationStoredState(f)).toEqual(before)
    expect(
      await observations(f).read(f.context, {
        scope: f.scope,
        recordKind: 'value_claim',
        revisionId: draft.revision.id,
      }),
    ).toEqual(draft)
  })
  it('ID 없는 조회와 다른 entity를 붙인 과거 조회는 GET 저장 없이 숨긴다', async () => {
    const value = await coverageRevise(f, f.valueFields()),
      before = await observationStoredState(f)
    await expect(
      observations(f).read(f.context, { scope: f.scope, recordKind: 'value_claim' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      observations(f).read(f.context, {
        scope: f.scope,
        recordKind: 'value_claim',
        revisionId: value.revision.id,
        entityId: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(await observationStoredState(f)).toEqual(before)
  })
  it.each(['condition_missing', 'target_mismatch', 'new_state'] as const)(
    '후속 신호의 %s는 상태를 남기지 않는다',
    async (kind) => {
      const c = await condition(f.service.id),
        before = await observationStoredState(f)
      await expect(
        coverageRevise(
          f,
          signal(
            kind === 'condition_missing' ? randomUUID() : c.revision.id,
            kind === 'target_mismatch' ? randomUUID() : f.service.id,
            kind === 'new_state' ? { state: 'acknowledged' } : {},
          ),
        ),
      ).rejects.toMatchObject({
        code: kind === 'new_state' ? 'INVALID_CHANGE_SET_TRANSITION' : 'NOT_FOUND',
      })
      expect(await observationStoredState(f)).toEqual(before)
    },
  )
  it.each(['same_target', 'missing_evaluation'] as const)(
    '신호 해결용 %s 평가 참조는 거부하고 열린 신호를 보존한다',
    async (kind) => {
      const c = await condition(f.service.id)
      const initial = await coverageRevise(f, signal(c.revision.id, f.service.id))
      const before = await observationStoredState(f)
      await expect(
        coverageRevise(
          f,
          signal(c.revision.id, f.service.id, {
            state: 'resolved',
            newEvaluationRunId: kind === 'same_target' ? f.service.id : randomUUID(),
          }),
          initial,
        ),
      ).rejects.toMatchObject({
        code: kind === 'same_target' ? 'COMPARISON_SCOPE_MISMATCH' : 'NOT_FOUND',
      })
      expect(await observationStoredState(f)).toEqual(before)
    },
  )
  it('metric을 서비스 개정으로 조회하면 자료를 꾸미지 않고 undetermined이며 같은 GET을 반복해도 쓰지 않는다', async () => {
    const c = await condition(f.service.id, {
      kind: 'metric',
      metric: 'completion_count',
      period: f.definition.period,
      unit: f.definition.unit,
      operator: 'gte',
      threshold: '1',
    })
    const before = await observationStoredState(f)
    for (let i = 0; i < 2; i++) {
      expect(
        coveragePassed(
          await coverageHttp(f, f.routes.observationRead, undefined, {
            recordKind: 'review_condition',
            entityId: c.revision.entityId,
          }),
          200,
        ),
      ).toMatchObject({ judgement: 'undetermined' })
    }
    expect(await observationStoredState(f)).toEqual(before)
  })
  it.each(['partial', 'labor', 'quality'] as const)(
    'metric의 %s dataset은 완료 성과로 승격하지 않고 쓰기 0이다',
    async (kind) => {
      const base = outcomeRow({ period: f.definition.period })
      let fields = f.measurementFields(),
        records: readonly EnterpriseMeasurement[] = [base]
      if (kind === 'partial')
        fields = {
          ...fields,
          completeness: {
            kind: 'partial',
            missingScope: '후속 검수 부족',
            excludedRecordKeys: ['missing'],
          },
        }
      if (kind === 'labor') {
        fields = { ...fields, measurementKind: 'labor', unit: 'person_hour' }
        records = [
          {
            kind: 'labor',
            sourceRecordKey: 'labor-1',
            serviceId: base.serviceId,
            definitionRevisionId: base.definitionRevisionId,
            populationId: base.populationId,
            period: base.period,
            occurredAt: base.occurredAt,
            phase: 'alternative',
            roleId: 'synthetic-reviewer',
            economicEventId: randomUUID(),
            value: { status: 'known', quantity: '2', unit: 'person_hour' },
          },
        ]
      }
      if (kind === 'quality') {
        fields = { ...fields, measurementKind: 'quality' }
        records = [
          {
            kind: 'quality',
            evaluationStage: 'joint_quality_slo',
            sourceRecordKey: 'quality-1',
            serviceId: base.serviceId,
            definitionRevisionId: base.definitionRevisionId,
            populationId: base.populationId,
            period: base.period,
            occurredAt: base.occurredAt,
            populationCount: '10',
            eligibleCount: '10',
            missingCount: '0',
            qualityPassedCount: '8',
            sloPassedCount: '8',
            jointPassedCount: '8',
            jointBasis: 'direct_joint',
            sampleMethod: 'full_population',
          },
        ]
      }
      const m = await coverageMeasurement(f, fields, records)
      const c = await condition(m.dataset.revision.id, {
        kind: 'metric',
        metric: 'valid_outcomes',
        period: f.definition.period,
        unit: f.definition.unit,
        operator: 'gte',
        threshold: '1',
      })
      const before = await observationStoredState(f)
      expect(
        coveragePassed(
          await coverageHttp(f, f.routes.observationRead, undefined, {
            recordKind: 'review_condition',
            entityId: c.revision.entityId,
          }),
          200,
        ),
      ).toMatchObject({ judgement: 'undetermined' })
      expect(await observationStoredState(f)).toEqual(before)
    },
  )
  it('target reader는 다른 서비스·없는 대상·context 누락을 거부하고 Economic1 권한 목록을 실제로 수집한다', async () => {
    const other = await coverageService(f)
    const cost = await f.seedLedger(),
      m = await coverageMeasurement(f)
    const value = await coverageRevise(f, f.valueFields())
    const evaluated = await new EvaluateEconomicValue(f.dependencies).execute(f.context, {
      scope: f.scope,
      serviceId: f.service.entityId,
      costLedgerRevisionId: cost.ledger.id,
      outcomeDatasetRevisionId: m.dataset.revision.id,
      valueRevisionIds: [value.revision.id],
      investmentAssumption: null,
    })
    const before = await observationStoredState(f)
    await f.unitOfWork.readSnapshot(async (tx) => {
      await expect(
        tx.observationReferences.require(
          f.scope,
          f.service.entityId,
          'target_revision',
          other.id,
          f.context,
          'read',
        ),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
      await expect(
        tx.observationReferences.require(
          f.scope,
          other.entityId,
          'target_revision',
          m.dataset.revision.id,
          f.context,
          'read',
        ),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
      await expect(
        tx.observationReferences.require(
          f.scope,
          randomUUID(),
          'target_revision',
          f.service.id,
          f.context,
          'read',
        ),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
      await expect(
        tx.observationReferences.require(
          f.scope,
          f.service.entityId,
          'target_revision',
          f.service.id,
        ),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
      await expect(
        tx.observationReferences.require(
          f.scope,
          f.service.entityId,
          'target_revision',
          randomUUID(),
          f.context,
          'read',
        ),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
      await expect(
        tx.observationReferences.require(
          f.scope,
          other.entityId,
          'evaluation_run',
          evaluated.id,
          f.context,
          'read',
        ),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
      await tx.observationReferences.require(
        f.scope,
        f.service.entityId,
        'evaluation_run',
        evaluated.id,
        f.context,
        'read',
      )
      expect(
        tx.observationReferences
          .requiredReadReferences?.()
          .map((r) => (r.kind === 'organization' ? r.dataKind : 'public')),
      ).toEqual(expect.arrayContaining(['billing', 'measurement', 'value']))
    })
    expect(await observationStoredState(f)).toEqual(before)
  })
  it('미완성 정의의 metric GET은 summary를 날조하지 않고 undetermined로 보존한다', async () => {
    const def = await coverageDefinition(f, { status: 'draft' })
    const m = await coverageMeasurement(f, { definitionRevisionId: def.id }, [
      outcomeRow({ period: def.period, definitionRevisionId: def.id }),
    ])
    const c = await condition(m.dataset.revision.id, {
      kind: 'metric',
      metric: 'completion_count',
      period: def.period,
      unit: def.unit,
      operator: 'gte',
      threshold: '1',
    })
    const before = await observationStoredState(f)
    expect(
      await observations(f).read(f.context, {
        scope: f.scope,
        recordKind: 'review_condition',
        entityId: c.revision.entityId,
      }),
    ).toMatchObject({ judgement: 'undetermined' })
    expect(await observationStoredState(f)).toEqual(before)
  })
})

describe('합성 고객 계약 자료의 재무 승인', () => {
  beforeEach(async () => {
    f = await createObservationCoverageFixture({ dataMode: 'customer' })
  })
  afterEach(async () => {
    await f?.close()
  })
  it('재무 승인과 동시에 금액 변경은 거부하고 검토한 금액 그대로만 승인한다: 합성 고객 계약 자료', async () => {
    const fields = f.valueFields({ syntheticDependency: false })
    let value = await coverageRevise(f, fields)
    value = await coverageRevise(f, { ...fields, state: 'evidence_attached' }, value)
    value = await coverageRevise(f, { ...fields, state: 'reviewed' }, value)
    const before = await observationStoredState(f)
    await expect(
      coverageRevise(f, { ...fields, state: 'finance_confirmed', amount: '70000000' }, value),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(await observationStoredState(f)).toEqual(before)
    const confirmed = await coverageRevise(f, { ...fields, state: 'finance_confirmed' }, value)
    expect(confirmed).toMatchObject({
      sourceMode: 'customer_input',
      revision: {
        amount: '60000000',
        state: 'finance_confirmed',
        syntheticDependency: false,
      },
    })
    expect(
      await observations(f).read(f.context, {
        scope: f.scope,
        recordKind: 'value_claim',
        entityId: confirmed.revision.entityId,
      }),
    ).toEqual(confirmed)
  })
})
