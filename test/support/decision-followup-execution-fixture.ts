import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createWorkSignalFixture } from './decision-work-signal-store'
import { makeDecisionFact } from './decision-facts'
import { USER_ID } from './platform-db'
import { ManageDecisionExecution } from '@/application/enterprise/use-cases/manage-decision-execution'
import { IngestDecisionFacts } from '@/application/enterprise/use-cases/ingest-decision-facts'
import { parseDecisionFact } from '@/infrastructure/persistence/decision-fact-schema'

/** 정상 명령으로 선택·부분 적용·execution fact를 저장합니다. 실제 고객 적용을 뜻하지 않습니다. */
export async function createDecisionFollowupExecutionFixture() {
  const f = await createWorkSignalFixture('evidence')
  try {
    assert.ok(f.planning)
    const { scope, caseId, evaluationRunId } = f.bootstrap
    const evaluation = await f.unitOfWork.readSnapshot((tx) =>
      tx.evaluations.getWorkflowById(scope, evaluationRunId),
    )
    assert.ok(evaluation)
    const caseRevision = await f.unitOfWork.readSnapshot((tx) =>
      tx.cases.getRevision(scope, evaluation.caseRevisionId),
    )
    assert.ok(caseRevision)
    const period = caseRevision.period,
      actualAppliedAt = period.start
    const decision = await f.decisions.record(f.getContext(), {
      scope,
      caseId,
      expectedCaseRevisionId: caseRevision.id,
      logicalCommandId: randomUUID(),
      evaluationRunId,
      expectedCurrentDecisionRecordId: null,
      selectionType: 'select',
      selectedAlternativeRevisionId: caseRevision.alternativeRevisionIds[0]!,
      reason: '합성 기업의 고정 부분 적용안 선택',
      conditions: [],
    })
    const executions = new ManageDecisionExecution({ ...f.deps, decisions: f.decisions })
    let execution = await executions.create(f.getContext(), {
      scope,
      caseId,
      decisionRecordId: decision.id,
      evaluationFingerprint: evaluation.document.fingerprint,
      fields: {
        ownerRole: 'admin',
        assigneeUserId: USER_ID,
        plannedStart: period.start,
        plannedEnd: period.end,
        targetDescription: '합성 대상 100건 중 60건 적용',
        successCriteria: ['고정 cohort 관측 완료'],
        rollbackCriteria: ['실행 실패 또는 원천 정정'],
      },
    })
    execution = await executions.transition(f.getContext(), {
      scope,
      caseId,
      planId: execution.planId,
      expectedRevisionId: execution.revisionId,
      expectedGeneration: execution.generation,
      state: 'in_progress',
    })
    execution = await executions.recordObservation(f.getContext(), {
      scope,
      caseId,
      planId: execution.planId,
      expectedRevisionId: execution.revisionId,
      expectedGeneration: execution.generation,
      observation: {
        occurredAt: actualAppliedAt,
        outcome: 'partial',
        description: '합성 대상 100건 중 60건에 실제 적용한 시연 관측',
        correctsObservationRevisionId: null,
      },
    })
    const observation = execution.observations.at(-1)!
    const sourceId = `followup-execution-${caseId}`,
      sourceRecordKey = `plan:${execution.planId}`,
      sourceRevision = '1'
    const fact = makeDecisionFact({
      ...scope,
      sourceId,
      sourceRecordKey,
      sourceRevision,
      serviceKey: 'customer-support',
      kind: 'execution',
      eventTime: actualAppliedAt,
      observedAt: f.getContext().now.toISOString(),
      effectivePeriod: period,
      data: {
        executionKey: execution.planId,
        decisionExternalKey: decision.id,
        configurationKey: evaluation.document.fingerprint,
        state: 'applied',
        appliedAt: actualAppliedAt,
        coverage: '0.6',
      },
    })
    const collector = new IngestDecisionFacts({
      unitOfWork: f.evidenceUnitOfWork,
      ids: { next: randomUUID },
      hasher: f.deps.hasher,
      codec: { parse: parseDecisionFact },
      clock: { now: () => f.getContext().now.toISOString() },
      delay: { wait: async () => {} },
      feed: {
        adapterKind: 'synthetic',
        describe: async () => ({
          source: { id: sourceId, connectionId: sourceId, factKinds: ['execution'] },
          connection: {
            id: sourceId,
            adapterKind: 'synthetic',
            availability: 'available',
            effort: null,
          },
        }),
        readBatch: async () => {
          throw new Error('격리 push fixture입니다.')
        },
      },
    })
    const ingestion = await collector.ingestBatch(f.getContext(), {
      scope,
      sourceId,
      batch: {
        format: 'ai-cost-dashboard/decision-fact-batch',
        version: 1,
        scope,
        sourceId,
        cursor: null,
        nextCursor: randomUUID(),
        watermark: fact.observedAt,
        dataThrough: actualAppliedAt,
        records: [fact],
        hasMore: false,
      },
    })
    assert.equal(ingestion.receipt.status, 'applied')
    assert.equal(ingestion.receipt.acceptedCount, 1)
    const captured = await f.evidenceUnitOfWork.readSnapshot((tx) =>
      tx.facts!.getFact(scope, sourceId, { sourceRecordKey, sourceRevision }),
    )
    assert.ok(captured)
    return {
      ...f,
      planning: f.planning,
      scope,
      caseId,
      caseRevision,
      evaluationRunId,
      evaluation,
      decision,
      executions,
      execution,
      observation,
      period,
      actualAppliedAt,
      appliedCount: '60',
      targetCount: '100',
      sourceId,
      sourceRecordKey,
      sourceRevision,
      fact,
      captured,
      sourceFactRevisionId: captured.id,
      sourceFactPayloadHash: fact.payloadHash,
      rightsSourceRevisionId: f.planning.privateSource.source.id,
    }
  } catch (error) {
    await f.close()
    throw error
  }
}
