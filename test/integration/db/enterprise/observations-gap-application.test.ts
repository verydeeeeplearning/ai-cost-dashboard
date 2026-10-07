import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  EnterpriseOperations,
  type OperatingEditFields,
  type OperatingEventInput,
} from '@/application/enterprise/use-cases/enterprise-operations'
import {
  ServiceOutcomes,
  type OutcomeDefinitionFields,
  type RequirementFields,
} from '@/application/enterprise/use-cases/service-outcomes'
import {
  Observations,
  type MeasurementPreviewFields,
} from '@/application/enterprise/use-cases/observations'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { recordEnterpriseOperatingAudit } from '@/infrastructure/enterprise/operating-audit-recorder'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type {
  OperatingModelRecord,
  RedeploymentPlanRecord,
} from '@/domain/enterprise/operating-revisions'
import type { OutcomeDefinitionRevision } from '@/domain/enterprise/outcome-definition'
import type { WorkloadRequirementRevision } from '@/domain/enterprise/workload-requirement'
import { createOperatingFixture } from '../../../support/enterprise-operations'
import { seedOperatingSources } from '../../../support/enterprise-operations-sources'
import { measurementDefinition } from '../../../support/enterprise-measurements'

// 격리 PGlite clone, 합성 업무·공수 자료. current-access·repository·등록 감사는 실제 production 구현이다.
describe('observations-gap: 운영 고정 개정·수요·재투입·결과 정의의 application 분기', () => {
  let f: Awaited<ReturnType<typeof createOperatingFixture>>
  let sources: Awaited<ReturnType<typeof seedOperatingSources>>
  let ops: EnterpriseOperations
  let outcomes: ServiceOutcomes
  let obs: Observations
  let model: OperatingModelRecord
  let redeployment: RedeploymentPlanRecord
  let definition: OutcomeDefinitionRevision
  let requirement: WorkloadRequirementRevision
  let modelFields: OperatingEditFields
  let redeploymentFields: OperatingEditFields

  beforeAll(async () => {
    f = await createOperatingFixture()
    sources = await seedOperatingSources(f)
    ops = new EnterpriseOperations({ ...f.deps, audit: recordEnterpriseOperatingAudit })
    modelFields = { ...f.fields, kind: 'operating_model' }
    model = (await ops.save(f.context, { scope: f.scope, fields: modelFields }))
      .revision as OperatingModelRecord
    redeploymentFields = {
      kind: 'redeployment_plan',
      name: '합성 공백 검증 재투입',
      evidenceRefs: [],
      operatingRevisionId: model.id,
      sources: [{ capacityId: 'operator-capacity', minutes: '5000' }],
    }
    redeployment = (await ops.save(f.context, { scope: f.scope, fields: redeploymentFields }))
      .revision as RedeploymentPlanRecord
    outcomes = new ServiceOutcomes({
      ...f.deps,
      unitOfWork: new DrizzleEnterpriseUnitOfWork(f.database.db),
      capabilities: enterpriseCapabilities({ services: true }),
    })
    definition = (await outcomes.save(f.context, {
      scope: f.scope,
      serviceId: f.service.service.id,
      kind: 'outcome_definition',
      parentRevisionId: null,
      fields: definitionFields(),
    })) as OutcomeDefinitionRevision
    requirement = (await outcomes.save(f.context, {
      scope: f.scope,
      serviceId: f.service.service.id,
      kind: 'requirement',
      parentRevisionId: null,
      fields: requirementFields(),
    })) as WorkloadRequirementRevision
    obs = new Observations({
      ...f.deps,
      unitOfWork: new DrizzleEnterpriseObservationUnitOfWork(f.database.db),
      capabilities: enterpriseCapabilities({ measurements: true, revenue: true, values: true }),
      measurementParser: new EnterpriseMeasurementParser(),
      revenueParser: new EnterpriseRevenueParser(),
      recordObservationAudit: recordEnterpriseObservationAudit,
    })
  }, 180000)
  afterAll(async () => {
    await f?.database.close()
  })

  function definitionFields(): OutcomeDefinitionFields {
    return {
      status: 'complete',
      outcomeKind: measurementDefinition.outcomeKind,
      outcomeUnit: measurementDefinition.outcomeUnit,
      unit: 'item',
      period: f.record.model.period,
      populationId: 'monthly-inquiries',
      deduplicationRule: 'outcome_id',
      completionRule: '합성 완료',
      qualityRule: '합성 검수',
      sloRule: '합성 응답 시간',
      maxAttempts: 3,
      reworkDeadline: f.context.now.toISOString(),
      humanReviewPolicy: '검수 공수 포함',
      failurePolicy: '미완료 제외',
    }
  }
  function requirementFields(): RequirementFields {
    return {
      definitionRevisionId: definition.id,
      status: 'complete',
      period: definition.period,
      populationId: definition.populationId,
      unit: definition.unit,
      minimumQualityScore: '0.9',
      maximumE2eMs: '1000',
      maximumAttempts: 3,
    }
  }
  function eventInput(changes: Partial<OperatingEventInput['event']> = {}): OperatingEventInput {
    return {
      scope: f.scope,
      recordId: redeployment.entityId,
      expectedRevisionId: redeployment.id,
      expectedGeneration: 1,
      event: {
        capacitySourceId: 'monthly-operator',
        targetServiceId: f.service.service.id,
        targetServiceRevisionId: f.service.revision.id,
        roleId: 'operator',
        minutes: '60',
        stage: 'planned',
        previousEventId: null,
        evidenceRef: null,
        execution: null,
        laborDatasetRevisionId: null,
        claimBasis: 'planned',
        ...changes,
      },
    }
  }
  async function snapshot() {
    const tables = [
      'enterprise_operating_records',
      'enterprise_operating_revisions',
      'outcome_definition_revisions',
      'workload_requirement_revisions',
      'audit_events',
      'measurement_imports',
      'measurement_datasets',
      'measurement_dataset_revisions',
    ]
    const state: Record<string, unknown> = {}
    for (const table of tables) {
      state[table] = (
        await f.database.client.query(
          'select to_jsonb(t) as row from ' + table + ' t order by to_jsonb(t)::text',
        )
      ).rows
    }
    return state
  }
  async function denied(work: () => Promise<unknown>, code: string) {
    const before = await snapshot()
    await expect(work()).rejects.toMatchObject({ code })
    expect(await snapshot()).toEqual(before)
  }

  it('transaction을 생략한 직접 저장도 등록 감사와 같은 tx에서 완료된다', async () => {
    const events = await f.database.client.query<{ after_revision_id: string }>(
      "select after_revision_id from audit_events where action='enterprise.operating_model_revised'",
    )
    expect(events.rows).toContainEqual({ after_revision_id: model.id })
    expect(await ops.list(f.context, f.scope, f.service.service.id)).toHaveLength(2)
  })
  it('일반 수정 후 명시한 과거 개정은 고정 공수로 재조회한다', async () => {
    const next = await ops.save(f.context, {
      scope: f.scope,
      recordId: model.entityId,
      expectedRevisionId: model.id,
      expectedGeneration: 1,
      fields: { ...f.fields, kind: 'operating_model', name: '합성 운영 이름 정정' },
    })
    expect(next.revision.parentRevisionId).toBe(model.id)
    expect(
      (await ops.read(f.context, f.scope, model.entityId, 'operating_model', model.id)).revision,
    ).toEqual(model)
    expect(
      (await ops.read(f.context, f.scope, model.entityId, 'operating_model')).revision.id,
    ).toBe(next.revision.id)
  })
  it.each(['missing', 'wrong-kind'] as const)(
    '%s 운영 원천의 수요 저장은 실패하며 원장을 보존한다',
    async (which) => {
      await denied(
        () =>
          ops.save(f.context, {
            scope: f.scope,
            fields: {
              kind: 'demand_policy',
              name: '합성 초과 수요',
              evidenceRefs: [],
              operatingRevisionId: which === 'missing' ? randomUUID() : redeployment.id,
              policy: {
                period: model.model.period,
                populationId: model.assisted.demand.populationId,
                unit: 'item',
                limit: '15000',
                overflowDisposition: 'queued',
                alternativeQuality: null,
              },
            },
          }),
        'NOT_FOUND',
      )
    },
  )
  it.each(['missing', 'wrong-kind'] as const)(
    '%s identity로 일반 수정하면 개정을 추가하지 않는다',
    async (which) => {
      await denied(
        () =>
          ops.save(f.context, {
            scope: f.scope,
            fields: modelFields,
            recordId: which === 'missing' ? randomUUID() : redeployment.entityId,
            expectedRevisionId: redeployment.id,
            expectedGeneration: 1,
          }),
        'NOT_FOUND',
      )
    },
  )
  it('재투입은 일반 필드 수정으로 사건 이력을 덮어쓸 수 없다', async () => {
    await denied(
      () =>
        ops.save(f.context, {
          scope: f.scope,
          fields: redeploymentFields,
          recordId: redeployment.entityId,
          expectedRevisionId: redeployment.id,
          expectedGeneration: 1,
        }),
      'VALIDATION_FAILED',
    )
  })
  it.each(['missing', 'another-entity'] as const)(
    '%s 고정 운영 개정은 해당 identity로 조회할 수 없다',
    async (which) => {
      await denied(
        () =>
          ops.read(
            f.context,
            f.scope,
            model.entityId,
            'operating_model',
            which === 'missing' ? randomUUID() : redeployment.id,
          ),
        'NOT_FOUND',
      )
    },
  )
  it('존재하지 않는 업무의 운영 목록은 NOT_FOUND다', async () => {
    await denied(() => ops.list(f.context, f.scope, randomUUID()), 'NOT_FOUND')
  })
  it.each(['missing', 'wrong-kind', 'another-entity'] as const)(
    '%s 사건 replay 원천을 거절한다',
    async (which) => {
      const input = eventInput()
      const replay = {
        ...input,
        expectedRevisionId:
          which === 'missing'
            ? randomUUID()
            : which === 'wrong-kind'
              ? model.id
              : input.expectedRevisionId,
        recordId: which === 'another-entity' ? model.entityId : input.recordId,
      }

      await denied(
        () => f.unitOfWork.writeSnapshot((tx) => ops.authorizeEventReplay(f.context, replay, tx)),
        'NOT_FOUND',
      )
    },
  )
  it.each([
    [
      '계획에 근거',
      {
        evidenceRef: {
          scope: 'public',
          dataType: 'synthetic_fixture',
          revisionId: randomUUID(),
          applicabilityRevisionId: randomUUID(),
        },
      },
    ],
    ['계획에 공수 관측', { laborDatasetRevisionId: sourcesPlaceholder() }],
    ['계획을 actual로 표기', { claimBasis: 'actual' }],
    ['확정 사건에 근거 없음', { stage: 'assignment_confirmed', claimBasis: 'synthetic' }],
    ['확정 사건을 planned로 표기', { stage: 'assignment_confirmed', claimBasis: 'planned' }],
  ] as const)('%s이면 사건 추가를 거절한다', async (_label, changes) => {
    await denied(() => ops.appendEvent(f.context, eventInput(changes)), 'VALIDATION_FAILED')
  })
  it.each(['missing', 'wrong-kind'] as const)(
    '%s 재투입 identity에는 사건을 추가하지 않는다',
    async (which) => {
      await denied(
        () =>
          ops.appendEvent(f.context, {
            ...eventInput(),
            recordId: which === 'missing' ? randomUUID() : model.entityId,
          }),
        'NOT_FOUND',
      )
    },
  )
  it('재투입 generation 불일치는 사건과 감사를 추가하지 않는다', async () => {
    await denied(
      () => ops.appendEvent(f.context, { ...eventInput(), expectedGeneration: 0 }),
      'STALE_REVISION',
    )
  })
  it.each(['missing', 'unpriced', 'wrong-kind'] as const)(
    '%s 개정의 경제성 민감도는 검증 필요다',
    async (which) => {
      await denied(
        () =>
          ops.sensitivity(f.context, {
            scope: f.scope,
            revisionIds: [
              which === 'missing'
                ? randomUUID()
                : which === 'unpriced'
                  ? model.id
                  : redeployment.id,
            ],
            baselineRevisionId: model.id,
            scenarios: [],
          }),
        'VALIDATION_REQUIRED',
      )
    },
  )
  it('등록 감사 callback이 없는 조립은 쓰기 전에 실패한다', async () => {
    const invalid = new EnterpriseOperations({
      ...f.deps,
      audit: undefined as unknown as typeof recordEnterpriseOperatingAudit,
    })
    await denied(
      () => invalid.save(f.context, { scope: f.scope, fields: modelFields }),
      'PLATFORM_NOT_CONFIGURED',
    )
  })
  it('요구 조건은 저장·재조회·정정 감사에서 동일한 결과 정의를 고정한다', async () => {
    expect(
      await outcomes.read(f.context, f.scope, f.service.service.id, 'requirement', requirement.id),
    ).toEqual(requirement)
    const next = await outcomes.save(f.context, {
      scope: f.scope,
      serviceId: f.service.service.id,
      kind: 'requirement',
      parentRevisionId: requirement.id,
      fields: { ...requirementFields(), minimumQualityScore: '0.95' },
    })
    expect(next).toMatchObject({
      entityId: requirement.entityId,
      revisionNo: 2,
      parentRevisionId: requirement.id,
    })
    expect(
      await outcomes.read(f.context, f.scope, f.service.service.id, 'requirement', requirement.id),
    ).toEqual(requirement)
    const audit = await f.database.client.query<{ action: string; after_revision_id: string }>(
      'select action, after_revision_id from audit_events where after_revision_id=$1',
      [next.id],
    )
    expect(audit.rows).toEqual([
      { action: 'enterprise.requirement_revised', after_revision_id: next.id },
    ])
  })
  it('없는 업무의 결과 정의는 저장할 수 없다', async () => {
    await denied(
      () =>
        outcomes.save(f.context, {
          scope: f.scope,
          serviceId: randomUUID(),
          parentRevisionId: null,
          kind: 'outcome_definition',
          fields: definitionFields(),
        }),
      'NOT_FOUND',
    )
  })
  it('없는 결과 정의로 요구 조건을 저장할 수 없다', async () => {
    await denied(
      () =>
        outcomes.save(f.context, {
          scope: f.scope,
          serviceId: f.service.service.id,
          parentRevisionId: null,
          kind: 'requirement',
          fields: { ...requirementFields(), definitionRevisionId: randomUUID() },
        }),
      'NOT_FOUND',
    )
  })
  it.each(['requirement', 'outcome_definition'] as const)(
    '%s 부모 개정이 없으면 정정하지 않는다',
    async (kind) => {
      await denied(
        () =>
          outcomes.save(
            f.context,
            kind === 'requirement'
              ? {
                  scope: f.scope,
                  serviceId: f.service.service.id,
                  parentRevisionId: randomUUID(),
                  kind,
                  fields: requirementFields(),
                }
              : {
                  scope: f.scope,
                  serviceId: f.service.service.id,
                  parentRevisionId: randomUUID(),
                  kind,
                  fields: definitionFields(),
                },
          ),
        'NOT_FOUND',
      )
    },
  )
  it.each(['requirement', 'outcome_definition'] as const)(
    '%s 고정 읽기는 다른 업무나 없는 개정을 거절한다',
    async (kind) => {
      await denied(
        () =>
          outcomes.read(
            f.context,
            f.scope,
            randomUUID(),
            kind,
            kind === 'requirement' ? requirement.id : definition.id,
          ),
        'NOT_FOUND',
      )
      await denied(
        () => outcomes.read(f.context, f.scope, f.service.service.id, kind, randomUUID()),
        'NOT_FOUND',
      )
    },
  )
  it('없는 측정 수입의 거절은 저장 자료와 감사를 보존한다', async () => {
    await denied(
      () =>
        obs.rejectMeasurement(f.context, {
          scope: f.scope,
          importId: randomUUID(),
          expectedGeneration: 0,
        }),
      'NOT_FOUND',
    )
  })
  it('측정 거절은 정확한 generation에서 한번 수행하고 재거절은 충돌한다', async () => {
    const b = sources.batch
    const fields: MeasurementPreviewFields = {
      serviceId: b.serviceId,
      definitionRevisionId: b.definitionRevisionId,
      measurementKind: b.measurementKind,
      sourceRevisionId: b.sourceRevisionId,
      mappingRevisionId: randomUUID(),
      parserVersion: b.parserVersion,
      period: b.period,
      populationId: b.populationId,
      unit: b.unit,
      cohort: b.cohort,
      datumBasis: b.datumBasis,
      provenance: b.provenance,
      completeness: b.completeness,
    }
    const preview = await obs.previewMeasurement(f.context, {
      scope: f.scope,
      fields,
      sourceText: JSON.stringify(b.records),
      sourceLocation: 'upload:observations-gap-synthetic-labor',
    })
    const input = { scope: f.scope, importId: preview.import.id, expectedGeneration: 0 }
    await denied(
      () => obs.rejectMeasurement(f.context, { ...input, expectedGeneration: 1 }),
      'REVISION_CONFLICT',
    )
    await obs.rejectMeasurement(f.context, input)
    expect(
      await obs.dependencies.unitOfWork.readSnapshot((tx) =>
        tx.measurements.getImport(f.scope, input.importId),
      ),
    ).toMatchObject({ state: 'rejected', generation: 1 })
    const audit = await f.database.client.query<{ action: string }>(
      "select action from audit_events where target_id=$1 and action='enterprise.measurement.rejected'",
      [input.importId],
    )
    expect(audit.rows).toEqual([{ action: 'enterprise.measurement.rejected' }])
    await denied(() => obs.rejectMeasurement(f.context, input), 'REVISION_CONFLICT')
  })
  it('없는 매출 수입은 확정하지 않는다', async () => {
    await denied(
      () =>
        obs.confirmRevenue(f.context, {
          scope: f.scope,
          importId: randomUUID(),
          expectedImportGeneration: 1,
          validationHash: '0'.repeat(64),
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      'NOT_FOUND',
    )
  })
})
function sourcesPlaceholder() {
  return '00000000-0000-4000-8000-000000007002'
}
