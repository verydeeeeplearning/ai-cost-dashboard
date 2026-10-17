import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sql } from 'drizzle-orm'
import { createDecisionCostGraphs } from '@/application/enterprise/decision-cost-graphs'
import type {
  DecisionAnalysisFixedInput,
  DecisionAnalysisJobRevision,
} from '@/domain/enterprise/analysis-job'
import * as schema from '@/infrastructure/persistence/decision-analysis-job-schema'
import * as engine from '@/infrastructure/enterprise/decision-analysis-engine-registry'
import { DrizzleDecisionAnalysisJobRepository } from '@/infrastructure/db/repositories/decision-analysis-job-repository'
import { DrizzleDecisionWorkflowRepository } from '@/infrastructure/db/repositories/decision-workflow-repository'
import { createReadonlyQuerySnapshot } from '@/infrastructure/db/readonly-query-snapshot'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { costGraphsInput } from '../../../../support/decision-analysis-graphs'
import { ORG_ID, USER_ID } from '../../../../support/platform-db'

afterEach(() => vi.restoreAllMocks())

async function fixture() {
  const hash = { sha256Hex: async (value: string) => schema.analysisJobHash(JSON.parse(value)) }
  const document = await createDecisionCostGraphs(costGraphsInput(), hash)
  const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
  const jobId = 'aabbccdd-0000-4000-8000-000000000901',
    resultId = randomUUID(),
    at = '2026-10-10T00:00:00.000Z'
  const input: DecisionAnalysisFixedInput = {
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
  const inputHash = schema.analysisJobHash(input)
  const output = { analysisKind: 'cost_graphs' as const, document }
  const body = {
    ...scope,
    format: 'ai-cost-dashboard/decision-analysis-job-result' as const,
    version: 1 as const,
    id: resultId,
    jobId,
    inputHash,
    engineArtifactHash: document.engineArtifactHash,
    analysisKind: 'cost_graphs' as const,
    output,
    resultHash: schema.analysisJobHash(output),
    createdBy: USER_ID,
    createdAt: at,
  }
  const result = { ...body, payloadHash: schema.analysisJobHash(body) }
  const revision: DecisionAnalysisJobRevision = {
    ...scope,
    id: randomUUID(),
    entityId: jobId,
    revisionNo: 3,
    parentRevisionId: randomUUID(),
    schemaVersion: 2,
    payloadHash: 'c'.repeat(64),
    createdAt: at,
    createdBy: USER_ID,
    kind: 'analysis_job',
    caseRevisionId: input.caseRevisionId,
    evaluationRunId: input.evaluationRunId,
    decisionRecordId: null,
    syntheticDependency: true,
    fields: {
      state: 'completed',
      commandId: randomUUID(),
      requestedBy: USER_ID,
      requestHash: schema.analysisJobHash({ input, requestedBy: USER_ID }),
      inputHash,
      input,
      jobPolicyVersion: 'decision-analysis-jobs/1',
      attempt: 1,
      maxAttempts: 3,
      availableAt: at,
      leaseOwner: null,
      leaseUntil: null,
      leaseGeneration: 1,
      errorCode: null,
      completionLeaseOwner: randomUUID(),
      resultRef: { id: resultId, payloadHash: result.payloadHash },
    },
  }
  const state = {
    present: true,
    row: {
      job_id: jobId,
      id: resultId,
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
  }
  // 실제 결과 parser와 artifact 재현을 사용하며 완료 개정 reader 경계만 격리합니다.
  const workflow = vi
    .spyOn(DrizzleDecisionWorkflowRepository.prototype, 'getRevision')
    .mockImplementation(async () => structuredClone(revision))
  const parse = vi.spyOn(schema, 'parseDecisionAnalysisJobResult')
  const reproduce = vi.spyOn(engine, 'reproduceDecisionCostGraphs')
  const execute = vi.fn(async () => ({ rows: state.present ? [structuredClone(state.row)] : [] }))
  const database = { execute } as unknown as PlatformDatabase
  const snapshot = createReadonlyQuerySnapshot(database)
  const read = (db = snapshot.database, writable = false) =>
    new DrizzleDecisionAnalysisJobRepository(db, writable).getResult(scope, jobId)
  return {
    scope,
    jobId,
    state,
    result,
    revision,
    workflow,
    parse,
    reproduce,
    execute,
    database,
    snapshot,
    read,
  }
}

describe('분석 결과의 같은 RO snapshot 고정 검증 재사용', () => {
  it('동시·반복 조회의 실제 parser·재현·완료 개정 대사를 공유하고 반환값을 분리합니다', async () => {
    const f = await fixture()
    try {
      const [first, second] = await Promise.all([f.read(), f.read()])
      expect(first).toEqual(f.result)
      expect(second).toEqual(f.result)
      if (first?.output.analysisKind !== 'cost_graphs') throw new Error('그래프 결과가 필요합니다.')
      first.output.document.result.waterfall.closingKnownPartial = '99999'
      expect(await f.read()).toEqual(f.result)
      expect(f.execute).toHaveBeenCalledOnce()
      expect(f.parse).toHaveBeenCalledOnce()
      expect(f.reproduce).toHaveBeenCalledOnce()
      expect(f.workflow).toHaveBeenCalledOnce()
    } finally {
      f.snapshot.close()
    }
  })

  it('새 snapshot과 일반·쓰기 DB는 고정 검증을 다시 실행합니다', async () => {
    const f = await fixture()
    await f.read()
    f.snapshot.close()
    const next = createReadonlyQuerySnapshot(f.database)
    try {
      await f.read(next.database)
      await f.read(f.database)
      await f.read(f.database)
      await f.read(f.database, true)
      await f.read(f.database, true)
      expect(f.parse).toHaveBeenCalledTimes(6)
      expect(f.reproduce).toHaveBeenCalledTimes(6)
      expect(f.workflow).toHaveBeenCalledTimes(6)
    } finally {
      next.close()
    }
  })

  it('UUID 표기가 바뀐 호출도 기존 jobId 대사를 유지합니다', async () => {
    const f = await fixture()
    try {
      expect(await f.read()).toEqual(f.result)
      await expect(
        new DrizzleDecisionAnalysisJobRepository(f.snapshot.database).getResult(
          f.scope,
          f.jobId.toUpperCase(),
        ),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
      expect(f.parse).toHaveBeenCalledTimes(2)
    } finally {
      f.snapshot.close()
    }
  })

  it('실패는 재시도하고 session SQL 뒤에는 원문 검증부터 다시 실행합니다', async () => {
    const f = await fixture()
    try {
      f.workflow.mockResolvedValueOnce(null)
      await expect(f.read()).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
      expect(await f.read()).toEqual(f.result)
      expect(await f.read()).toEqual(f.result)
      expect(f.parse).toHaveBeenCalledTimes(2)
      await f.snapshot.database.execute(sql`select set_config('app.scope','changed',true)`)
      expect(await f.read()).toEqual(f.result)
      expect(f.parse).toHaveBeenCalledTimes(3)
      expect(f.reproduce).toHaveBeenCalledTimes(3)
      expect(f.workflow).toHaveBeenCalledTimes(3)
    } finally {
      f.snapshot.close()
    }
    await expect(f.read()).rejects.toThrow('Readonly snapshot closed')
  })

  it('같은 ID·주장 해시라도 새 snapshot의 실제 본문 변조를 거부합니다', async () => {
    const f = await fixture()
    await f.read()
    f.snapshot.close()
    f.state.row.document.output.document.result.waterfall.closingKnownPartial = '99999'
    const next = createReadonlyQuerySnapshot(f.database)
    try {
      await expect(f.read(next.database)).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
      expect(f.parse).toHaveBeenCalledTimes(2)
      expect(f.reproduce).toHaveBeenCalledOnce()
    } finally {
      next.close()
    }
  })

  it('실제 부재는 null이며 새 snapshot은 결과가 생겼는지 다시 읽습니다', async () => {
    const f = await fixture()
    f.state.present = false
    expect(await f.read()).toBeNull()
    expect(await f.read()).toBeNull()
    expect(f.parse).not.toHaveBeenCalled()
    f.snapshot.close()
    f.state.present = true
    const next = createReadonlyQuerySnapshot(f.database)
    try {
      expect(await f.read(next.database)).toEqual(f.result)
      expect(f.parse).toHaveBeenCalledOnce()
    } finally {
      next.close()
    }
  })

  it('snapshot 종료 전에 시작한 검증도 종료 뒤 결과를 반환하지 않습니다', async () => {
    const f = await fixture()
    let release!: () => void
    const paused = new Promise<void>((resolve) => {
      release = resolve
    })
    f.workflow.mockImplementationOnce(async () => {
      await paused
      return structuredClone(f.revision)
    })
    const pending = f.read()
    const rejected = expect(pending).rejects.toThrow('Readonly snapshot closed')
    await vi.waitFor(() => expect(f.workflow).toHaveBeenCalledOnce())
    f.snapshot.close()
    release()
    await rejected
  })
})
