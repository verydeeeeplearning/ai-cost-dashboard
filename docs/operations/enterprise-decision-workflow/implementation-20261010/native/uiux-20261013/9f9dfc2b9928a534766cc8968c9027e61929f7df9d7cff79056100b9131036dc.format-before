import { afterEach, expect, it, vi } from 'vitest'
import { DrizzleEnterpriseEvaluationRepository } from '@/infrastructure/db/repositories/enterprise-evaluation-repository'
import { DrizzleDecisionCaseRepository } from '@/infrastructure/db/repositories/decision-case-repository'
import { DrizzleDecisionAnalysisJobRepository } from '@/infrastructure/db/repositories/decision-analysis-job-repository'
import { createReadonlyQuerySnapshot } from '@/infrastructure/db/readonly-query-snapshot'
import * as registry from '@/infrastructure/enterprise/supply-chain-engine-registry'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { SupplyChainAnalysisJobResult } from '@/application/enterprise/dtos/decision-analysis-jobs'
import { supplyChainReviewFixture } from '../../../support/supply-chain-review'
import { makeAlternative } from '../../domain/enterprise/decision-fixtures'

afterEach(() => vi.restoreAllMocks())

async function fixture() {
  const value = await supplyChainReviewFixture()
  const document = value.stored.document
  const receipt = document.inputManifest.receipt
  const row = {
    id: value.stored.id,
    organization_id: value.scope.organizationId,
    data_mode: value.scope.dataMode,
    case_revision_id: value.stored.caseRevisionId,
    version: document.version,
    engine_version: document.engineVersion,
    fingerprint: document.fingerprint,
    input_manifest_hash: document.inputManifestHash,
    result_hash: document.resultHash,
    baseline_alternative_revision_id:
      document.inputManifest.input.canonicalInput.caseRevision.baselineAlternativeRevisionId,
    payload: document,
    created_at: value.stored.createdAt,
    created_by: value.stored.createdBy,
  }
  const execute = vi.fn(async () => ({ rows: [row] }))
  const database = { execute } as unknown as PlatformDatabase
  const snapshot = createReadonlyQuerySnapshot(database)
  const caseRead = vi
    .spyOn(DrizzleDecisionCaseRepository.prototype, 'getRevision')
    .mockResolvedValue(document.inputManifest.input.canonicalInput.caseRevision)
  vi.spyOn(DrizzleDecisionCaseRepository.prototype, 'listAlternativeRevisions').mockImplementation(
    async (scope, caseRevisionId) => {
      expect({ organizationId: scope.organizationId, dataMode: scope.dataMode }).toEqual(
        value.scope,
      )
      expect(caseRevisionId).toBe(value.stored.caseRevisionId)
      return [makeAlternative(6), makeAlternative(8)]
    },
  )
  const result: SupplyChainAnalysisJobResult = {
    ...value.scope,
    format: 'ai-cost-dashboard/decision-analysis-job-result',
    version: 2,
    id: receipt.resultId,
    jobId: receipt.jobId,
    analysisKind: 'supply_chain_comparison',
    inputHash: receipt.inputHash,
    payloadHash: receipt.resultPayloadHash,
    resultHash: receipt.resultHash,
    engineArtifactHash: receipt.engineArtifactHash,
    output: { analysisKind: 'supply_chain_comparison', document: document.result },
    createdBy: value.stored.createdBy,
    createdAt: value.stored.createdAt,
  }
  const resultRead = vi
    .spyOn(DrizzleDecisionAnalysisJobRepository.prototype, 'getResult')
    .mockResolvedValue(result)
  const reproduce = vi
    .spyOn(registry, 'reproduceSupplyChainAtArtifact')
    .mockResolvedValue(document.result)
  return {
    ...value,
    row,
    execute,
    database,
    snapshot,
    caseRead,
    resultRead,
    reproduce,
    repository: new DrizzleEnterpriseEvaluationRepository(snapshot.database),
  }
}

it('공급망의 같은 고정 원문·참조 proof는 같은 RO에서 한 번 확인하고 반환 자료는 분리합니다', async () => {
  const f = await fixture()
  const [first, second] = await Promise.all([
    f.repository.getSupplyChainById(f.scope, f.stored.id),
    f.repository.getSupplyChainById(f.scope, f.stored.id),
  ])
  const expected = { ...f.stored, createdAt: new Date(f.stored.createdAt).toISOString() }
  expect(first).toEqual(expected)
  expect(second).toEqual(expected)
  expect(f.reproduce).toHaveBeenCalledTimes(1)
  expect(f.resultRead).toHaveBeenCalledTimes(1)
  if (!first || !second) throw new Error('고정 문서가 필요합니다.')
  Reflect.set(first.document.result.rows, 'length', 0)
  expect(second.document.result.rows).toHaveLength(f.stored.document.result.rows.length)
  expect(
    (await f.repository.getSupplyChainById(f.scope, f.stored.id))?.document.result.rows,
  ).toHaveLength(f.stored.document.result.rows.length)
  f.snapshot.close()
  const next = createReadonlyQuerySnapshot(f.database)
  await new DrizzleEnterpriseEvaluationRepository(next.database).getSupplyChainById(
    f.scope,
    f.stored.id,
  )
  expect(f.reproduce).toHaveBeenCalledTimes(2)
  next.close()
  await new DrizzleEnterpriseEvaluationRepository(f.database, true).getSupplyChainById(
    f.scope,
    f.stored.id,
  )
  await new DrizzleEnterpriseEvaluationRepository(f.database, true).getSupplyChainById(
    f.scope,
    f.stored.id,
  )
  expect(f.reproduce).toHaveBeenCalledTimes(4)
})

it('실패 proof는 재시도하며 새 snapshot의 같은 ID·주장 hash라도 바뀐 원문은 거부합니다', async () => {
  const f = await fixture()
  f.caseRead.mockResolvedValueOnce(null)
  await expect(f.repository.getSupplyChainById(f.scope, f.stored.id)).rejects.toMatchObject({
    code: 'INTEGRITY_VIOLATION',
  })
  await f.repository.getSupplyChainById(f.scope, f.stored.id)
  await f.repository.getSupplyChainById(f.scope, f.stored.id)
  expect(f.caseRead).toHaveBeenCalledTimes(2)
  f.snapshot.close()
  f.execute.mockResolvedValue({
    rows: [
      {
        ...f.row,
        payload: {
          ...f.row.payload,
          result: { ...f.row.payload.result, syntheticDependency: false },
        },
      },
    ],
  })
  const next = createReadonlyQuerySnapshot(f.database)
  await expect(
    new DrizzleEnterpriseEvaluationRepository(next.database).getSupplyChainById(
      f.scope,
      f.stored.id,
    ),
  ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  next.close()
})
