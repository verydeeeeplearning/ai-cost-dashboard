import { expect, it, vi } from 'vitest'
import { ResolveDecisionAnalysisJob } from '@/application/enterprise/use-cases/resolve-decision-analysis-job'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { DecisionAnalysisFixedInput } from '@/domain/enterprise/analysis-job'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { PlatformError } from '@/application/platform/platform-errors'
import { id } from '../../domain/tca/ledger-fixture'

function fixture() {
  const input: DecisionAnalysisFixedInput = {
    organizationId: id(1),
    dataMode: 'demo',
    caseId: id(2),
    caseRevisionId: id(3),
    evaluationRunId: id(4),
    evaluationFingerprint: 'a'.repeat(64),
    comparisonEvaluationRunId: id(5),
    comparisonEvaluationFingerprint: 'b'.repeat(64),
    sourceManifestHash: 'c'.repeat(64),
    engineArtifactHash: 'd'.repeat(64),
    engineVersion: 'decision-cost-graphs/1',
    policyVersion: 'decision-cost-drivers/sequential-api/1',
    analysisKind: 'cost_graphs',
    parameters: { axis: 'none', values: [], searchResolution: null },
  }
  const models = [input.evaluationRunId, input.comparisonEvaluationRunId!].map(
    (evaluationRunId) =>
      ({ id: evaluationRunId, selection: { evaluationRunId } }) as unknown as DecisionAnalysisModel,
  )
  const requireFixedAccess = vi.fn(
    async (
      _context: RequestContext,
      model: DecisionAnalysisModel,
      _tx: EnterpriseReadPorts,
      purpose: 'read' | 'process',
    ) => {
      if (purpose === 'process') throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      return model
    },
  )
  const read = vi.fn(async (_context: RequestContext, selection: { evaluationRunId: string }) => ({
    id: selection.evaluationRunId,
    caseRevisionId: input.caseRevisionId,
    document: {
      fingerprint:
        selection.evaluationRunId === input.evaluationRunId
          ? input.evaluationFingerprint
          : input.comparisonEvaluationFingerprint,
    },
  }))
  const resolver = new ResolveDecisionAnalysisJob({
    decisions: { readWorkflowEvaluationInSnapshot: read },
    costGraphs: {},
    sensitivity: { requireFixedAccess },
  } as unknown as ConstructorParameters<typeof ResolveDecisionAnalysisJob>[0])
  const tx = {
    analysisModels: {
      getByEvaluation: vi.fn(
        async (_scope: EnterpriseScope, evaluationRunId: string) =>
          models.find((m) => m.id === evaluationRunId) ?? null,
      ),
    },
  } as unknown as EnterpriseReadPorts
  const context = {
    actor: {},
    requestId: 'model-purpose',
    now: new Date('2026-10-12T00:00:00Z'),
  } as RequestContext
  return { input, models, requireFixedAccess, read, resolver, tx, context }
}
it('G02 read는 모델 보고 권리를 요구하지 않으며 process가 거부된 원천은 실행에 사용할 수 없습니다', async () => {
  const f = fixture()
  await f.resolver.requireAccess(f.context, f.input, f.tx, 'read')
  expect(f.requireFixedAccess.mock.calls.map((call) => [call[1].id, call[3]])).toEqual([
    [f.models[0]!.id, 'read'],
    [f.models[1]!.id, 'read'],
  ])
  await expect(f.resolver.requireAccess(f.context, f.input, f.tx, 'process')).rejects.toMatchObject(
    { code: 'EVIDENCE_ACCESS_REVOKED' },
  )
})
it('주 평가 process가 허용돼도 비교 평가 모델 process 회수는 실행을 막습니다', async () => {
  const f = fixture()
  f.requireFixedAccess.mockImplementation(async (_context, model, _tx, purpose) => {
    if (model.id === f.models[1]!.id && purpose === 'process')
      throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    return model
  })
  await expect(f.resolver.requireAccess(f.context, f.input, f.tx, 'process')).rejects.toMatchObject(
    { code: 'EVIDENCE_ACCESS_REVOKED' },
  )
  expect(f.requireFixedAccess.mock.calls.map((call) => call[1].id)).toEqual(
    f.models.map((m) => m.id),
  )
})
it('고정 모델이 없는 기존 workflow는 기존 원천 재인가와 같은 hash 입력을 유지합니다', async () => {
  const f = fixture()
  const tx = {} as EnterpriseReadPorts
  await f.resolver.requireAccess(f.context, f.input, tx, 'process')
  expect(f.read).toHaveBeenCalledTimes(2)
  expect(f.requireFixedAccess).not.toHaveBeenCalled()
  expect(f.input.sourceManifestHash).toBe('c'.repeat(64))
})
