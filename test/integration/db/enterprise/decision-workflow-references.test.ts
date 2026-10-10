import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { decisionWorkflowRevisionHash } from '@/infrastructure/persistence/decision-workflow-schema'
import type { DecisionWorkflowRevision } from '@/domain/enterprise/decision-workflow'
import { createInvestmentFixture } from '../../../support/enterprise-investments'
import { workflowFixture } from '../../../support/decision-workflow'
import { SECOND_ORG_ID } from '../../../support/platform-db'

describe('기존 평가·선택을 참조하는 작업 저장', () => {
  let f: Awaited<ReturnType<typeof createInvestmentFixture>>
  let uow: DrizzleEnterpriseUnitOfWork
  let decisionId: string
  beforeAll(async () => {
    f = await createInvestmentFixture('KRW', 'demo')
    uow = new DrizzleEnterpriseUnitOfWork(f.database.db)
    const fixedCase = await uow.readSnapshot((tx) =>
      tx.cases.getRevision(f.scope, f.choice.caseRevisionId),
    )
    const selected = await new EnterpriseDecisions(f.dependencies).record(f.context, {
      scope: f.scope,
      caseId: fixedCase!.entityId,
      expectedCaseRevisionId: fixedCase!.id,
      logicalCommandId: randomUUID(),
      evaluationRunId: f.choice.evaluationRunId,
      expectedCurrentDecisionRecordId: null,
      selectionType: 'select',
      selectedAlternativeRevisionId: f.choice.alternativeRevisionId,
      reason: '합성 실행 계획의 고정 선택',
      conditions: [],
    })
    decisionId = selected.id
  })
  afterAll(async () => {
    await f?.database.close()
  })

  async function save(value: DecisionWorkflowRevision) {
    const revision = { ...value, payloadHash: decisionWorkflowRevisionHash(value) }
    const identity = { ...workflowFixture().identity, id: revision.entityId, kind: revision.kind }
    await uow.writeSnapshot(async (tx) => {
      await tx.workflow!.insert(identity)
      await tx.workflow!.appendRevision(f.scope, {
        revision,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    })
    return { identity, revision }
  }

  it('검토·실행·분석을 같은 고정 평가에 연결하고 이전 평가를 바꾸지 않는다', async () => {
    const before = await uow.readSnapshot((tx) =>
      tx.evaluations.getById(f.scope, f.choice.evaluationRunId),
    )
    const original = workflowFixture().revision
    const base = {
      ...original,
      caseRevisionId: f.choice.caseRevisionId,
      evaluationRunId: f.choice.evaluationRunId,
    }
    const values: DecisionWorkflowRevision[] = [
      {
        ...base,
        id: randomUUID(),
        entityId: randomUUID(),
        kind: 'review_request',
        fields: {
          state: 'submitted',
          ownerRole: '검토 담당',
          assigneeUserId: null,
          reason: '고정 대안 검토',
          supersedesRequestId: null,
        },
      },
      {
        ...base,
        id: randomUUID(),
        entityId: randomUUID(),
        kind: 'execution_plan',
        decisionRecordId: decisionId,
        fields: {
          state: 'planned',
          ownerRole: '실행 담당',
          assigneeUserId: null,
          plannedStart: '2026-10-11T00:00:00.000Z',
          plannedEnd: '2026-11-11T00:00:00.000Z',
          targetDescription: '합성 상담 업무',
          successCriteria: ['품질 유지'],
          rollbackCriteria: ['품질 미달'],
          observationRevisionIds: [],
        },
      },
      {
        ...base,
        id: randomUUID(),
        entityId: randomUUID(),
        kind: 'analysis_job',
        evaluationRunId: null,
        fields: {
          state: 'queued',
          analysisKind: 'decision',
          inputManifestHash: before!.document.inputManifestHash,
          engineVersion: before!.document.engineVersion,
          policyVersion: 'workflow-test/1',
          parameters: { axis: 'none', values: [] },
          attempt: 0,
          leaseGeneration: 0,
          leaseOwner: null,
          leaseUntil: null,
          errorCode: null,
        },
      },
    ]
    const job = values.at(-1)!
    if (job.kind === 'analysis_job' && job.schemaVersion === 1)
      values.push({
        ...job,
        id: randomUUID(),
        entityId: randomUUID(),
        fields: {
          ...job.fields,
          analysisKind: 'sensitivity',
          parameters: { axis: 'monthly_demand', values: ['150000', '150001'] },
        },
      })
    for (const value of values) {
      const saved = await save(value)
      const read = await uow.readSnapshot((tx) =>
        tx.workflow!.getRevision(f.scope, saved.revision.id),
      )
      expect(read).toEqual(saved.revision)
    }
    expect(
      await uow.readSnapshot((tx) => tx.evaluations.getById(f.scope, f.choice.evaluationRunId)),
    ).toEqual(before)
  })

  it('다른 조직·mode에 속한 실제 안건 개정을 참조하지 못한다', async () => {
    for (const different of [
      { organizationId: SECOND_ORG_ID },
      { dataMode: 'customer' as const },
    ]) {
      const original = workflowFixture()
      const identity = { ...original.identity, ...different }
      const value = { ...original.revision, ...different, caseRevisionId: f.choice.caseRevisionId }
      const revision = { ...value, payloadHash: decisionWorkflowRevisionHash(value) }
      await expect(
        uow.writeSnapshot(async (tx) => {
          await tx.workflow!.insert(identity)
          await tx.workflow!.appendRevision(identity, {
            revision,
            expectedRevisionId: null,
            expectedGeneration: 0,
          })
        }),
      ).rejects.toThrow()
      expect(await uow.readSnapshot((tx) => tx.workflow!.getById(identity, identity.id))).toBeNull()
    }
  })

  it('hash 오류와 head 없는 개정은 SQL 직접 삽입에서도 거부한다', async () => {
    const original = workflowFixture()
    await uow.writeSnapshot((tx) => tx.workflow!.insert(original.identity))
    const rawInsert = (r: DecisionWorkflowRevision) =>
      f.database.client.query(
        `insert into enterprise_workflow_revisions
      (id,organization_id,data_mode,entity_id,kind,state,revision_no,parent_revision_id,schema_version,payload_hash,payload,case_revision_id,evaluation_run_id,decision_record_id,created_by,created_at)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14,$15,$16)`,
        [
          r.id,
          r.organizationId,
          r.dataMode,
          r.entityId,
          r.kind,
          r.fields.state,
          r.revisionNo,
          r.parentRevisionId,
          r.schemaVersion,
          r.payloadHash,
          JSON.stringify(r),
          r.caseRevisionId,
          r.evaluationRunId,
          r.decisionRecordId,
          r.createdBy,
          r.createdAt,
        ],
      )
    await expect(rawInsert({ ...original.revision, payloadHash: 'f'.repeat(64) })).rejects.toThrow(
      /canonical hash/,
    )
    await expect(rawInsert(original.revision)).rejects.toThrow(/commit together/)
    expect(
      await uow.readSnapshot((tx) => tx.workflow!.getRevision(f.scope, original.revision.id)),
    ).toBeNull()
  })

  it('후속 개정에서 고정 검토 평가를 해제할 수 없다', async () => {
    const value: DecisionWorkflowRevision = {
      ...workflowFixture().revision,
      kind: 'review_request',
      caseRevisionId: f.choice.caseRevisionId,
      evaluationRunId: f.choice.evaluationRunId,
      fields: {
        state: 'submitted',
        ownerRole: '검토 담당',
        assigneeUserId: null,
        reason: '고정 검토',
        supersedesRequestId: null,
      },
    }
    const saved = await save(value)
    const next = {
      ...saved.revision,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: saved.revision.id,
      caseRevisionId: randomUUID(),
    }
    await expect(
      uow.writeSnapshot((tx) =>
        tx.workflow!.appendRevision(f.scope, {
          revision: { ...next, payloadHash: decisionWorkflowRevisionHash(next) },
          expectedRevisionId: saved.revision.id,
          expectedGeneration: 1,
        }),
      ),
    ).rejects.toThrow()
    expect(
      (await uow.readSnapshot((tx) => tx.workflow!.getById(f.scope, saved.identity.id)))
        ?.currentRevisionId,
    ).toBe(saved.revision.id)
  })
})
