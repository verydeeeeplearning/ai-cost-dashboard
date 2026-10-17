import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import {
  createSupplyChainFollowup,
  type SupplyChainFollowupMappingInput,
} from '@/application/enterprise/supply-chain-followup'
import { createSupplyChainComparison } from '@/application/enterprise/supply-chain-comparison'
import { alternativeToDto } from '@/application/enterprise/mappers/alternative'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  evaluateSupplyChainFollowup,
  type SupplyChainFollowupProjection,
} from '@/domain/enterprise/supply-chain-followup'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import type { RegisteredWorkloadResultPacket } from '@/domain/enterprise/workload-result-binding'
import type { DecisionSupplyChainDraftInput } from '@/domain/enterprise/analysis-job'
import { caseRevision, makeAlternative, uid } from '../../domain/enterprise/decision-fixtures'
import { decisionFollowupFixture } from '../../../support/decision-followup-fixture'

vi.mock('@/domain/enterprise/supply-chain-followup', () => ({
  evaluateSupplyChainFollowup: vi.fn((input) => ({
    expected: input.expected,
    requiresCurrentAccessCheck: true,
  })),
}))
const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}
async function fixture(): Promise<
  SupplyChainFollowupMappingInput & {
    readonly observation: NonNullable<SupplyChainFollowupMappingInput['observation']>
  }
> {
  const alternatives = [makeAlternative(6), makeAlternative(8)]
  const packet: RegisteredWorkloadResultPacket = {
    binding: null,
    applicability: 'unknown',
    metadata: null,
    quality: { status: 'unknown', reasonCode: 'METADATA_MISSING' },
    counts: null,
    checks: [],
    missingConditions: ['metadata'],
    reasonCodes: ['METADATA_MISSING'],
    provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
  }
  const source = {
    contractVersion: 'token-supply-chain/1' as const,
    caseRevision,
    alternatives,
    evidence: [],
    publicEvidence: [],
    observationCosts: [],
    registeredResults: [{ alternativeRevisionId: alternatives[0]!.id, packet }],
    capacity: null,
    contractCash: null,
  }
  const comparison = await createSupplyChainComparison(hasher, source)
  const input: DecisionSupplyChainDraftInput = {
    organizationId: caseRevision.organizationId,
    dataMode: caseRevision.dataMode,
    format: 'token-supply-chain-draft',
    version: 1,
    caseId: caseRevision.entityId,
    caseRevisionId: caseRevision.id,
    evaluationRunId: null,
    evaluationFingerprint: null,
    comparisonEvaluationRunId: null,
    comparisonEvaluationFingerprint: null,
    sourceManifestHash: comparison.sourceManifestHash,
    engineArtifactHash: 'a'.repeat(64),
    engineVersion: 'token-supply-chain/1' as const,
    policyVersion: 'token-supply-chain/1' as const,
    analysisKind: 'supply_chain_comparison' as const,
    parameters: { axis: 'none' as const, values: [], searchResolution: null },
    scenarioIds: [],
    scenarioSelection: 'explicit',
    canonicalInput: { ...source, alternatives: alternatives.map(alternativeToDto) },
  }
  const stored: StoredSupplyChainEvaluation = {
    organizationId: caseRevision.organizationId,
    dataMode: caseRevision.dataMode,
    id: uid(900),
    caseRevisionId: caseRevision.id,
    createdAt: '2026-10-13T00:00:00Z',
    createdBy: uid(101),
    document: {
      format: 'ai-cost-dashboard/token-supply-chain-evaluation',
      version: 1,
      engineVersion: 'token-supply-chain/1',
      engineArtifactHash: input.engineArtifactHash,
      inputManifest: {
        input,
        receipt: {
          jobId: uid(901),
          resultId: uid(902),
          resultPayloadHash: 'b'.repeat(64),
          inputHash: 'c'.repeat(64),
          resultHash: 'd'.repeat(64),
          projectionHash: comparison.projectionHash,
          sourceManifestHash: comparison.sourceManifestHash,
          engineArtifactHash: input.engineArtifactHash,
        },
      },
      inputManifestHash: 'e'.repeat(64),
      resultHash: 'd'.repeat(64),
      fingerprint: 'f'.repeat(64),
      reviewOnly: true,
      result: comparison,
    },
  }
  const followup = decisionFollowupFixture()
  followup.basis.organizationId = stored.organizationId
  followup.originalPlan.evaluationRunId = stored.id
  followup.originalPlan.fingerprint = stored.document.fingerprint
  followup.originalPlan.caseRevisionId = stored.caseRevisionId
  followup.originalPlan.alternativeRevisionId = alternatives[0]!.id
  return {
    expectedEvaluation: stored,
    alternativeRevisionId: alternatives[0]!.id,
    observation: {
      followup,
      actualResult: null,
      actualProvidedCosts: null,
      appliedConfiguration: null,
      billing: { closed: null, allPaidAttemptsConfirmed: null, observedAt: null },
      cash: null,
    },
  }
}

describe('고정 공급망 예상 문서의 관측 투영', () => {
  it('고정 canonical 등록 packet을 그대로 domain에 전달하며 UI 비용·품질을 다시 계산하지 않습니다', async () => {
    const f = await fixture()
    const view = createSupplyChainFollowup(f)
    expect(vi.mocked(evaluateSupplyChainFollowup).mock.lastCall?.[0]).toMatchObject({
      expected: {
        result:
          f.expectedEvaluation.document.inputManifest.input.canonicalInput.registeredResults[0]!
            .packet,
        providedCosts: null,
      },
    })
    expect(view).toMatchObject({
      format: 'ai-cost-dashboard/token-supply-chain-followup-view',
      version: 1,
      alternativeRevisionId: f.alternativeRevisionId,
      requiresCurrentAccessCheck: true,
    })
  })
  it('원래 receipt·고정 입력·결과·source manifest를 보존하며 후속 정정은 예상값을 바꾸지 않습니다', async () => {
    const f = await fixture()
    const expected = structuredClone(f.expectedEvaluation)
    const view = createSupplyChainFollowup(f)
    expect(view.expectedEvaluation).toEqual(expected)
    Object.assign(
      f.expectedEvaluation.document.inputManifest.input.canonicalInput.registeredResults[0]!.packet,
      { missingConditions: ['metadata', 'later'] },
    )
    expect(view.expectedEvaluation).toEqual(expected)
  })
  it('다른 고정 평가·안건·선택 대안의 연결을 거부합니다', async () => {
    for (const key of [
      'evaluationRunId',
      'caseRevisionId',
      'alternativeRevisionId',
      'fingerprint',
    ] as const) {
      const f = await fixture()
      const changed = {
        ...f,
        observation: {
          ...f.observation,
          followup: {
            ...f.observation.followup,
            originalPlan: {
              ...f.observation.followup.originalPlan,
              [key]: key === 'fingerprint' ? '0'.repeat(64) : uid(999),
            },
          },
        },
      }
      expect(() => createSupplyChainFollowup(changed)).toThrow()
    }
  })
  it('선택 대안이 고정 비교표에 없으면 임의 기본행으로 바꾸지 않습니다', async () => {
    const f = await fixture()
    const bad = { ...f, alternativeRevisionId: uid(999) }
    expect(() => createSupplyChainFollowup(bad)).toThrow()
  })
  it('조직·자료 모드가 다른 관측을 거부하고 현재 권리를 확인했다는 표시를 만들지 않습니다', async () => {
    const f = await fixture()
    const changed = {
      ...f,
      observation: {
        ...f.observation,
        followup: {
          ...f.observation.followup,
          basis: { ...f.observation.followup.basis, dataMode: 'customer' as const },
        },
      },
    }
    expect(() => createSupplyChainFollowup(changed)).toThrow()
    const allowed = createSupplyChainFollowup(await fixture())
    expect(allowed.requiresCurrentAccessCheck).toBe(true)
    expect(allowed).not.toHaveProperty('currentRightsConfirmed')
  })
  it('등록 metadata 없는 예상 품질과 관측 없는 비용을 0으로 보완하지 않습니다', async () => {
    const f = await fixture()
    const view = createSupplyChainFollowup(f)
    const projection = view.result as SupplyChainFollowupProjection
    expect(projection.expected.result?.quality).toEqual({
      status: 'unknown',
      reasonCode: 'METADATA_MISSING',
    })
    expect(projection.expected.providedCosts).toBeNull()
  })
})
