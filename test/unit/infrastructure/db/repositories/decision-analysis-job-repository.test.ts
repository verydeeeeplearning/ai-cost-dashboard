import { randomUUID } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { createDecisionCostGraphs } from '@/application/enterprise/decision-cost-graphs'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { analysisJobHash } from '@/infrastructure/persistence/decision-analysis-job-schema'
import { decisionWorkflowRevisionHash } from '@/infrastructure/persistence/decision-workflow-schema'
import { DrizzleDecisionAnalysisJobRepository } from '@/infrastructure/db/repositories/decision-analysis-job-repository'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type {
  DecisionAnalysisFixedInput,
  DecisionAnalysisJobRevision,
} from '@/domain/enterprise/analysis-job'
import { costGraphsInput } from '../../../../support/decision-analysis-graphs'
import { ORG_ID, USER_ID } from '../../../../support/platform-db'

it('해시를 모두 다시 만든 잘못된 그래프 금액도 실제 보관 엔진 재현에서 거부한다', async () => {
  const hash = { sha256Hex: async (value: string) => analysisJobHash(JSON.parse(value)) }
  const original = await createDecisionCostGraphs(costGraphsInput(), hash)
  const document = structuredClone(original)
  document.result.waterfall.closingKnownPartial = '99999'
  document.resultHash = analysisJobHash(document.result)
  document.fingerprint = analysisJobHash({
    inputManifestHash: document.inputManifestHash,
    resultHash: document.resultHash,
  })
  const scope = { organizationId: ORG_ID, dataMode: 'demo' as const },
    jobId = randomUUID(),
    id = randomUUID(),
    at = '2026-10-10T00:00:00.000Z'
  const fixed: DecisionAnalysisFixedInput = {
    ...scope,
    caseId: randomUUID(),
    caseRevisionId: randomUUID(),
    evaluationRunId: randomUUID(),
    evaluationFingerprint: 'a'.repeat(64),
    comparisonEvaluationRunId: null,
    comparisonEvaluationFingerprint: null,
    sourceManifestHash: 'b'.repeat(64),
    engineArtifactHash: document.engineArtifactHash,
    engineVersion: document.engineVersion,
    policyVersion: document.inputManifest.policyVersion,
    analysisKind: 'cost_graphs',
    parameters: { axis: 'none', values: [], searchResolution: null },
  }
  const inputHash = analysisJobHash(fixed),
    output = { analysisKind: 'cost_graphs' as const, document }
  const body = {
    ...scope,
    format: 'ai-cost-dashboard/decision-analysis-job-result',
    version: 1,
    id,
    jobId,
    inputHash,
    engineArtifactHash: document.engineArtifactHash,
    analysisKind: 'cost_graphs',
    output,
    resultHash: analysisJobHash(output),
    createdBy: USER_ID,
    createdAt: at,
  }
  const result = { ...body, payloadHash: analysisJobHash(body) }
  const revisionBody: DecisionAnalysisJobRevision = {
    ...scope,
    id: randomUUID(),
    entityId: jobId,
    revisionNo: 3,
    parentRevisionId: randomUUID(),
    schemaVersion: 2,
    payloadHash: '0'.repeat(64),
    createdAt: at,
    createdBy: USER_ID,
    kind: 'analysis_job',
    caseRevisionId: fixed.caseRevisionId,
    evaluationRunId: fixed.evaluationRunId,
    decisionRecordId: null,
    syntheticDependency: true,
    fields: {
      state: 'completed',
      commandId: randomUUID(),
      requestedBy: USER_ID,
      requestHash: analysisJobHash({ input: fixed, requestedBy: USER_ID }),
      inputHash,
      input: fixed,
      jobPolicyVersion: 'decision-analysis-jobs/1',
      attempt: 1,
      maxAttempts: 3,
      availableAt: at,
      leaseOwner: null,
      leaseUntil: null,
      leaseGeneration: 1,
      errorCode: null,
      completionLeaseOwner: randomUUID(),
      resultRef: { id, payloadHash: result.payloadHash },
    },
  }
  const revision: DecisionAnalysisJobRevision = {
    ...revisionBody,
    payloadHash: decisionWorkflowRevisionHash(revisionBody),
  }
  const execute = vi
    .fn()
    .mockResolvedValueOnce({
      rows: [
        {
          job_id: jobId,
          id,
          organization_id: ORG_ID,
          data_mode: 'demo',
          kind: 'analysis_job',
          completed_revision_id: revision.id,
          input_hash: inputHash,
          payload_hash: result.payloadHash,
          document: result,
          created_by: USER_ID,
          created_at: at,
        },
      ],
    })
    .mockResolvedValueOnce({
      rows: [
        {
          id: revision.id,
          organization_id: ORG_ID,
          data_mode: 'demo',
          entity_id: jobId,
          kind: 'analysis_job',
          state: 'completed',
          revision_no: 3,
          parent_revision_id: revision.parentRevisionId,
          schema_version: 2,
          payload_hash: revision.payloadHash,
          payload: revision,
          case_revision_id: fixed.caseRevisionId,
          evaluation_run_id: fixed.evaluationRunId,
          decision_record_id: null,
          created_by: USER_ID,
          created_at: at,
        },
      ],
    })
  expect(analysisJobHash(document.result)).toBe(document.resultHash)
  expect(canonicalJson(document.result)).not.toBe(canonicalJson(original.result))
  await expect(
    new DrizzleDecisionAnalysisJobRepository({ execute } as unknown as PlatformDatabase).getResult(
      scope,
      jobId,
    ),
  ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  expect(execute).toHaveBeenCalledTimes(1)
})
