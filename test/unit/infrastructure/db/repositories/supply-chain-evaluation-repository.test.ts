import { afterEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { createSupplyChainComparison } from '@/application/enterprise/supply-chain-comparison'
import { createSupplyChainDraftInput } from '@/application/enterprise/supply-chain-draft'
import { SUPPLY_CHAIN_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/supply-chain-engine-artifact'
import type { SupplyChainAnalysisJobResult } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import { DrizzleEnterpriseEvaluationRepository } from '@/infrastructure/db/repositories/enterprise-evaluation-repository'
import { DrizzleDecisionCaseRepository } from '@/infrastructure/db/repositories/decision-case-repository'
import { DrizzleDecisionAnalysisJobRepository } from '@/infrastructure/db/repositories/decision-analysis-job-repository'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import { caseRevision, makeAlternative, uid } from '../../../domain/enterprise/decision-fixtures'

afterEach(() => vi.restoreAllMocks())
const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}
const sha = (value: unknown) => hasher.sha256Hex(canonicalJson(value))

/** 저장 parser와 실제 등록 엔진은 재사용하며, 검증된 case reader의 반환 경계만 격리합니다. */
async function fixture() {
  const alternatives: readonly AlternativeRevision[] = [makeAlternative(6), makeAlternative(8)]
  const source = {
    contractVersion: 'token-supply-chain/1' as const,
    caseRevision,
    alternatives,
    evidence: [],
    publicEvidence: [],
    observationCosts: [],
    registeredResults: [],
    capacity: null,
    contractCash: null,
  }
  const input = await createSupplyChainDraftInput(hasher, source, {
    engineArtifactHash: SUPPLY_CHAIN_ENGINE_ARTIFACT_HASH,
    scenarioIds: [],
    scenarioSelection: 'explicit',
  })
  const comparison = await createSupplyChainComparison(hasher, source)
  const output = { analysisKind: 'supply_chain_comparison' as const, document: comparison }
  const resultBody: Omit<SupplyChainAnalysisJobResult, 'payloadHash'> = {
    organizationId: input.organizationId,
    dataMode: input.dataMode,
    format: 'ai-cost-dashboard/decision-analysis-job-result',
    version: 2,
    id: uid(901),
    jobId: uid(902),
    inputHash: await sha(input),
    engineArtifactHash: input.engineArtifactHash,
    analysisKind: 'supply_chain_comparison',
    output,
    resultHash: await sha(output),
    createdBy: uid(101),
    createdAt: '2026-10-13T00:00:00.000Z',
  }
  const result: SupplyChainAnalysisJobResult = {
    ...resultBody,
    payloadHash: await sha(resultBody),
  }
  const inputManifest = {
    input,
    receipt: {
      jobId: result.jobId,
      resultId: result.id,
      resultPayloadHash: result.payloadHash,
      inputHash: result.inputHash,
      resultHash: result.resultHash,
      projectionHash: comparison.projectionHash,
      sourceManifestHash: comparison.sourceManifestHash,
      engineArtifactHash: input.engineArtifactHash,
    },
  }
  const inputManifestHash = await sha(inputManifest),
    resultHash = await sha(comparison)
  const stored: StoredSupplyChainEvaluation = {
    organizationId: input.organizationId,
    dataMode: input.dataMode,
    id: uid(903),
    caseRevisionId: input.caseRevisionId,
    createdAt: result.createdAt,
    createdBy: result.createdBy,
    document: {
      format: 'ai-cost-dashboard/token-supply-chain-evaluation',
      version: 1,
      engineVersion: 'token-supply-chain/1',
      engineArtifactHash: input.engineArtifactHash,
      inputManifest,
      inputManifestHash,
      resultHash,
      fingerprint: await sha({
        engineVersion: 'token-supply-chain/1',
        inputManifestHash,
        resultHash,
      }),
      reviewOnly: comparison.rows.some((row) => !row.executionEligible),
      result: comparison,
    },
  }
  const row = {
    id: stored.id,
    organization_id: stored.organizationId,
    data_mode: stored.dataMode,
    case_revision_id: stored.caseRevisionId,
    baseline_alternative_revision_id: caseRevision.baselineAlternativeRevisionId,
    version: stored.document.version,
    engine_version: stored.document.engineVersion,
    fingerprint: stored.document.fingerprint,
    input_manifest_hash: stored.document.inputManifestHash,
    result_hash: stored.document.resultHash,
    payload: stored.document,
    created_at: stored.createdAt,
    created_by: stored.createdBy,
  }
  const database = { execute: vi.fn(async () => ({ rows: [row] })) } as unknown as PlatformDatabase
  vi.spyOn(DrizzleDecisionCaseRepository.prototype, 'getRevision').mockResolvedValue(caseRevision)
  const individual = vi
    .spyOn(DrizzleDecisionCaseRepository.prototype, 'getAlternativeRevision')
    .mockImplementation(async (_scope, id) => alternatives.find((value) => value.id === id) ?? null)
  const batch = vi
    .spyOn(DrizzleDecisionCaseRepository.prototype, 'listAlternativeRevisions')
    .mockResolvedValue(alternatives)
  const receipt = vi
    .spyOn(DrizzleDecisionAnalysisJobRepository.prototype, 'getResult')
    .mockResolvedValue(result)
  return {
    stored,
    alternatives,
    individual,
    batch,
    receipt,
    result,
    read: () =>
      new DrizzleEnterpriseEvaluationRepository(database).getSupplyChainById(stored, stored.id),
  }
}

describe('공급망 고정 평가의 검증된 일괄 대안 대사', () => {
  it('같은 안건의 두 대안을 기존 일괄 reader로 대사하고 원 receipt·fingerprint를 보존합니다', async () => {
    const f = await fixture()
    expect(await f.read()).toEqual(f.stored)
    expect(f.batch).toHaveBeenCalledExactlyOnceWith(f.stored, f.stored.caseRevisionId)
    expect(f.individual).not.toHaveBeenCalled()
    expect(f.receipt).toHaveBeenCalledExactlyOnceWith(
      f.stored,
      f.stored.document.inputManifest.receipt.jobId,
    )
  })

  it('일괄 reader의 반환 순서가 고정 입력과 달라도 같은 ID의 전체 DTO를 대사합니다', async () => {
    const f = await fixture()
    f.batch.mockResolvedValue([...f.alternatives].reverse())
    expect(await f.read()).toEqual(f.stored)
    expect(f.batch).toHaveBeenCalledExactlyOnceWith(f.stored, f.stored.caseRevisionId)
    expect(f.individual).not.toHaveBeenCalled()
  })

  it.each([
    {
      name: '두 번째 대안 누락',
      rows: (rows: readonly AlternativeRevision[]) => rows.slice(0, 1),
    },
    {
      name: '고정 입력에 없는 추가 대안',
      rows: (rows: readonly AlternativeRevision[]) => [...rows, makeAlternative(10)],
    },
    {
      name: '동일 ID 중복',
      rows: (rows: readonly AlternativeRevision[]) => [rows[0]!, rows[0]!],
    },
    {
      name: '다른 안건 revision의 대안',
      rows: (rows: readonly AlternativeRevision[]) => [
        rows[0]!,
        { ...rows[1]!, caseRevisionId: uid(904) },
      ],
    },
    {
      name: 'ID·주장 hash를 유지한 본문 변경',
      rows: (rows: readonly AlternativeRevision[]) => [
        rows[0]!,
        { ...rows[1]!, name: '변조한 대안 이름' },
      ],
    },
  ])('일괄 결과의 원천 불일치를 거부합니다: $name', async ({ rows }) => {
    const f = await fixture()
    f.batch.mockResolvedValue(rows(f.alternatives))
    await expect(f.read()).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(f.receipt).not.toHaveBeenCalled()
  })

  it('대안 대사가 정상이어도 원 receipt의 payload hash가 다르면 계속 거부합니다', async () => {
    const f = await fixture()
    f.receipt.mockResolvedValue({ ...f.result, payloadHash: '0'.repeat(64) })
    await expect(f.read()).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
})
