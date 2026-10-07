import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DrizzleEnterpriseFixedReferenceReader } from '@/infrastructure/db/repositories/enterprise-fixed-reference-reader'
import { createProjectHttpFixture } from '../../../support/project-http'
import { ORG_ID, SECOND_ORG_ID } from '../../../support/platform-db'
import { USER_ID } from '../../../support/platform-db'
import { randomUUID } from 'node:crypto'
import { DrizzleBusinessServiceRepository } from '@/infrastructure/db/repositories/business-service-repository'
import { computeServiceWorkloadBindingHash } from '@/infrastructure/persistence/business-service-schema'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { ServiceWorkloadBindingRevision } from '@/domain/enterprise/service-workload-binding'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type { DecisionCaseFieldsDto } from '@/application/enterprise/dtos/decisions'

describe('서버에서 해석하는 기존 계산 참조', () => {
  let fixture: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    fixture = await createProjectHttpFixture()
    await fixture.scenario((await fixture.project()).id)
  })
  afterEach(async () => fixture.database.close())
  async function ref() {
    const row = (
      await fixture.database.client.query<{ id: string; revision_id: string; result_hash: string }>(
        "select id,revision_id,result_hash from calculation_runs where status='completed'",
      )
    ).rows[0]!
    return {
      kind: 'calculation_run' as const,
      calculationRunId: row.id,
      scenarioRevisionId: row.revision_id,
      resultHash: row.result_hash,
    }
  }
  it('client customer 선택만으로 구형 JSON의 자료 모드·합성을 확정하지 않는다', async () => {
    const reference = await ref()
    const before = (
      await fixture.database.client.query('select input from scenario_revisions where id=$1', [
        reference.scenarioRevisionId,
      ])
    ).rows
    const packet = await new DrizzleEnterpriseFixedReferenceReader(
      fixture.database.db,
    ).readCalculationRun({ organizationId: ORG_ID, dataMode: 'customer' }, reference)
    expect(packet.classification.status).toBe('unclassified')
    expect(packet.dataReferences).toContainEqual({ kind: 'public' })
    expect(
      (
        await fixture.database.client.query('select input from scenario_revisions where id=$1', [
          reference.scenarioRevisionId,
        ])
      ).rows,
    ).toEqual(before)
    await expect(
      new DrizzleEnterpriseFixedReferenceReader(fixture.database.db).readCalculationRun(
        { organizationId: SECOND_ORG_ID, dataMode: 'customer' },
        reference,
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
  it('추출할 수 없는 새 manifest 형식은 공개 자료로 추정하지 않는다', async () => {
    const reference = await ref()
    await fixture.database.client.query('alter table calculation_runs disable trigger user')
    await fixture.database.client.query(
      'update calculation_runs set manifest=manifest||\'{"unknownPrivateInputs":true}\'::jsonb where id=$1',
      [reference.calculationRunId],
    )
    await fixture.database.client.query('alter table calculation_runs enable trigger user')
    await expect(
      new DrizzleEnterpriseFixedReferenceReader(fixture.database.db).readCalculationRun(
        { organizationId: ORG_ID, dataMode: 'customer' },
        reference,
      ),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_SCHEMA_VERSION' })
  })
  it('매핑의 고정 분류 근거 권한을 전파하고 새 head 이후에도 과거 근거를 보존한다', async () => {
    const reference = await ref()
    const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
    const source = (
      await fixture.database.client.query<{
        project_id: string
        input: { workloads: { workloadId: string }[] }
      }>(
        'select s.project_id,r.input from scenario_revisions r join scenarios s on s.id=r.scenario_id where r.id=$1',
        [reference.scenarioRevisionId],
      )
    ).rows[0]!
    const period = { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' }
    const bindings: ServiceWorkloadBindingRevision[] = []
    await fixture.database.db.transaction(async (tx) => {
      const repository = new DrizzleBusinessServiceRepository(
        tx as unknown as PlatformDatabase,
        true,
      )
      for (const workload of source.input.workloads) {
        const projectWorkloadId = randomUUID()
        const entityId = randomUUID()
        const identity = {
          ...scope,
          id: entityId,
          projectId: source.project_id,
          projectWorkloadId,
          scenarioRevisionId: reference.scenarioRevisionId,
          currentRevisionId: null,
          generation: 0,
          createdAt: '2026-10-07T00:00:00Z',
          updatedAt: '2026-10-07T00:00:00Z',
          createdBy: USER_ID,
          archivedAt: null,
        }
        const quantity = {
          value: '1',
          unit: 'request' as const,
          period,
          populationId: workload.workloadId,
        }
        await repository.registerProjectWorkload({
          ...scope,
          projectId: source.project_id,
          projectWorkloadId,
          scenarioRevisionId: reference.scenarioRevisionId,
          templateWorkloadId: workload.workloadId,
          quantity,
        })
        await repository.insertWorkloadBinding(identity)
        const value: ServiceWorkloadBindingRevision = {
          ...scope,
          id: randomUUID(),
          entityId,
          revisionNo: 1,
          parentRevisionId: null,
          schemaVersion: 1,
          payloadHash: '0'.repeat(64),
          createdAt: identity.createdAt,
          createdBy: USER_ID,
          projectId: source.project_id,
          projectWorkloadId,
          scenarioRevisionId: reference.scenarioRevisionId,
          templateWorkloadId: workload.workloadId,
          sourceQuantity: quantity,
          splitPolicyRevisionId: null,
          allocations: [],
          unallocatedQuantity: '1',
          unallocatedShare: '1',
          evidence: [
            {
              scope: 'organization',
              ...scope,
              dataType: 'organization_invoice',
              revisionId: randomUUID(),
              applicabilityRevisionId: randomUUID(),
            },
          ],
        }
        const revision = { ...value, payloadHash: computeServiceWorkloadBindingHash(value) }
        expect(
          await repository.saveWorkloadBinding(scope, {
            revision,
            expectedRevisionId: null,
            expectedGeneration: 0,
          }),
        ).toBe(true)
        bindings.push(revision)
      }
    })
    const reader = new DrizzleEnterpriseFixedReferenceReader(fixture.database.db)
    const first = await reader.readCalculationRun(scope, reference)
    expect(first.classification).toMatchObject({ status: 'classified', syntheticDependency: true })
    expect(first.dataReferences).toContainEqual({
      kind: 'organization',
      organizationId: ORG_ID,
      dataKind: 'billing',
    })
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(fixture.database.db)
    const dependencies = {
      ...fixture.deps,
      unitOfWork,
      capabilities: enterpriseCapabilities({
        services: true,
        decisions: true,
        decision_evaluations: true,
      }),
    }
    const context = {
      actor: await fixture.deps.currentActor.current(),
      requestId: 'classified-run',
      now: new Date('2026-10-07T00:00:00Z'),
    }
    const service = await new BusinessServices(dependencies).create(context, {
      scope,
      fields: {
        name: '고정 계산 검토',
        purpose: '원량 검토',
        ownerRole: '운영',
        consumerScope: '고객',
        organizationalUnitId: null,
        effectivePeriod: period,
      },
    })
    const target = {
      type: 'service' as const,
      serviceId: service.service.id,
      serviceRevisionId: service.revision.id,
    }
    const fields: DecisionCaseFieldsDto = {
      name: '고정 계산 안건',
      purpose: '고정 원본 검토',
      ownerRole: '운영',
      decisionType: 'operating_model',
      targets: [target],
      period,
      currency: 'USD',
      costBasis: 'period_cost',
      outcomeDefinitionRevisionId: null,
      requirementRevisionId: null,
      costBoundaryRevisionId: null,
      reviewPolicyRevisionId: null,
      deadline: null,
      constraints: [],
      baselineKey: 'baseline',
      candidates: ['baseline', 'candidate'].map((key) => ({
        key,
        name: key,
        changeType: 'api',
        period,
        costCoverage: 'unknown',
        missingCostFields: ['cost_boundary'],
        qualityRatio: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
        assumptions: [],
        evidence: [],
        components: [{ target, execution: reference, period, humanMinutes: null, costLines: [] }],
      })),
    }
    const decisions = new EnterpriseDecisions(dependencies)
    const view = await decisions.create(context, {
      scope,
      fields,
      logicalCommandId: 'classified-case-v1',
    })
    expect(view.alternatives.every((alternative) => alternative.syntheticDependency)).toBe(true)
    expect(
      (
        await fixture.database.client.query(
          'select binding_revision_id from enterprise_decision_run_classification_refs',
        )
      ).rows,
    ).toHaveLength(bindings.length * 2)
    await expect(
      fixture.database.client.query('delete from enterprise_decision_run_classification_refs'),
    ).rejects.toThrow()
    await expect(
      fixture.database.client.query('truncate enterprise_decision_run_classification_refs'),
    ).rejects.toThrow()
    await fixture.role('editor')
    await expect(
      decisions.create(
        { ...context, actor: await fixture.deps.currentActor.current() },
        { scope, fields, logicalCommandId: 'private-run-editor' },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    fixture.setActor(context.actor)
    await fixture.database.db.transaction(async (tx) => {
      const repository = new DrizzleBusinessServiceRepository(
        tx as unknown as PlatformDatabase,
        true,
      )
      for (const binding of bindings) {
        const value = {
          ...binding,
          id: randomUUID(),
          parentRevisionId: binding.id,
          revisionNo: 2,
          evidence: [
            {
              scope: 'public' as const,
              dataType: 'synthetic_fixture' as const,
              revisionId: 'fixture-v2',
              applicabilityRevisionId: 'policy-v2',
            },
          ],
        }
        expect(
          await repository.saveWorkloadBinding(scope, {
            revision: { ...value, payloadHash: computeServiceWorkloadBindingHash(value) },
            expectedRevisionId: binding.id,
            expectedGeneration: 1,
          }),
        ).toBe(true)
      }
    })
    expect(await reader.readCalculationRun(scope, first.ref)).toEqual(first)
    expect(await decisions.read(context, { scope, caseId: view.decisionCase.id })).toEqual(view)
    expect((await reader.readCalculationRun(scope, reference)).dataReferences).not.toContainEqual({
      kind: 'organization',
      organizationId: ORG_ID,
      dataKind: 'billing',
    })
  })
})
