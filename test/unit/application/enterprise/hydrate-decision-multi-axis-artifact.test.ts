import { expect, it, vi } from 'vitest'
import { HydrateDecisionMultiAxisSensitivity } from '@/application/enterprise/use-cases/hydrate-decision-multi-axis-sensitivity'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { LegacyDecisionAnalysisFixedInput } from '@/domain/enterprise/analysis-job'
import type {
  EnterpriseReadPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { ManageDecisionSensitivityAxes } from '@/application/enterprise/use-cases/manage-decision-sensitivity-axes'
import { DECISION_MULTI_AXIS_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/decision-multi-axis-engine-artifact'
import { multiAxisSensitivityDocumentFixture } from '../../../support/decision-multi-axis-sensitivity'
import { sensitivityHasher } from '../../../support/decision-sensitivity'

vi.mock('@/application/enterprise/read-fixed-decision-axis-components', () => ({
  readFixedDecisionAxisComponents: vi.fn(async () => ({
    fixedUsdFxRate: null,
    usdTokenComponents: [],
    gpuAlternativeIds: [],
    gpuCapacity: [],
  })),
}))

async function fixture() {
  const document = await multiAxisSensitivityDocumentFixture()
  const policy = document.inputManifest.fixedPolicy
  const input: LegacyDecisionAnalysisFixedInput = {
    organizationId: policy.document.organizationId,
    dataMode: policy.document.dataMode,
    caseId: policy.document.caseId,
    caseRevisionId: policy.document.caseRevisionId,
    evaluationRunId: policy.document.evaluationRunId,
    evaluationFingerprint: policy.document.evaluationFingerprint,
    comparisonEvaluationRunId: null,
    comparisonEvaluationFingerprint: null,
    sourceManifestHash: document.inputManifest.sourceManifestHash,
    engineArtifactHash: 'a'.repeat(64),
    engineVersion: document.engineVersion,
    policyVersion: policy.document.policyKey,
    analysisKind: 'sensitivity',
    parameters: { axis: 'assumption_scenarios', values: [], searchResolution: null },
    axisPolicyPin: {
      evidenceRevisionId: policy.evidenceRevisionId,
      payloadHash: policy.payloadHash,
      modelSourceManifestHash: policy.document.modelSourceManifestHash,
    },
  }
  const context: RequestContext = {
    actor: {
      kind: 'user',
      userId: policy.document.serviceId,
      verifiedEmail: null,
      memberships: [],
      platformRoles: [],
    },
    requestId: policy.document.caseId,
    now: new Date(policy.adoptedAt),
  }
  const readModelInSnapshot = vi.fn(async () => ({
    sourceManifestHash: policy.document.modelSourceManifestHash,
  }))
  const readInSnapshot = vi.fn(async () => policy)
  const axes = { readModelInSnapshot, readInSnapshot } as unknown as ManageDecisionSensitivityAxes
  const deps = { unitOfWork: {} as EnterpriseUnitOfWork, axes, hasher: sensitivityHasher }
  return {
    input,
    context,
    document,
    deps,
    readModelInSnapshot,
    readInSnapshot,
    tx: {} as EnterpriseReadPorts,
  }
}

it('레지스트리 주입이 없으면 현재 엔진 외의 고정 해시를 읽기 전에 거부합니다', async () => {
  const f = await fixture()
  await expect(
    new HydrateDecisionMultiAxisSensitivity(f.deps).requireAccess(f.context, f.input, f.tx, 'read'),
  ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
  expect(f.readModelInSnapshot).not.toHaveBeenCalled()
})

it('현재 자료 접근을 확인한 뒤 당시 고정 해시로 평가기를 호출합니다', async () => {
  const f = await fixture()
  const evaluateAtArtifact = vi.fn(async () => {
    throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  })
  const useCase = new HydrateDecisionMultiAxisSensitivity({ ...f.deps, evaluateAtArtifact })
  await expect(useCase.requireAccess(f.context, f.input, f.tx, 'process')).rejects.toMatchObject({
    code: 'ENGINE_VERSION_UNAVAILABLE',
  })
  expect(f.readModelInSnapshot).toHaveBeenCalledWith(f.context, expect.anything(), f.tx, 'process')
  expect(f.readInSnapshot).toHaveBeenCalledWith(f.context, expect.anything(), f.tx, 'process')
  expect(evaluateAtArtifact).toHaveBeenCalledWith(
    f.input.engineArtifactHash,
    expect.anything(),
    f.document.inputManifest.fixedPolicy,
    expect.anything(),
    f.input.parameters,
    sensitivityHasher,
  )
})

it('주입된 평가기가 다른 엔진 문서를 반환하면 고정 해시 검사를 통과하지 못합니다', async () => {
  const f = await fixture()
  const evaluateAtArtifact = vi.fn(async () => ({
    ...f.document,
    engineArtifactHash: DECISION_MULTI_AXIS_ENGINE_ARTIFACT_HASH,
  }))
  const useCase = new HydrateDecisionMultiAxisSensitivity({ ...f.deps, evaluateAtArtifact })
  await expect(useCase.requireAccess(f.context, f.input, f.tx, 'read')).rejects.toMatchObject({
    code: 'INTEGRITY_VIOLATION',
  })
})
