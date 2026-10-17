import { afterEach, describe, expect, it, vi } from 'vitest'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type {
  EnterpriseReadPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { evaluatePortfolioReview } from '@/application/enterprise/use-cases/evaluate-portfolio'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { supplyChainReviewFixture } from '../../../support/supply-chain-review'
import { portfolioFixture } from '../../domain/enterprise/portfolio-fixtures'
import { makeAlternative } from '../../domain/enterprise/decision-fixtures'
afterEach(() => vi.restoreAllMocks())

async function fixture() {
  const f = await supplyChainReviewFixture()
  const original = portfolioFixture([0])
  const choice = {
    ...original.choices[0]!,
    caseRevisionId: f.stored.caseRevisionId,
    alternativeRevisionId: makeAlternative(6).id,
    evaluationRunId: f.stored.id,
    evaluationFingerprint: f.stored.document.fingerprint,
  }
  return {
    ...f,
    input: {
      portfolio: {
        ...original,
        choices: [choice],
        selectedChoiceIds: [choice.id],
        constraints: [],
      },
      alternatives: [makeAlternative(6)],
      resources: [],
      usages: [],
      decisionDocuments: [{ evaluationRunId: f.stored.id, document: f.stored.document }],
    },
  }
}
describe('기존 X01의 명시 공급망 고정 참조', () => {
  it('실제 portfolio read는 새 고정 getter와 현재 권리 wrapper까지 연결한다', async () => {
    const f = await fixture()
    const portfolio = f.input.portfolio
    const tx = {
      currentAccess: { requireReadAccess: vi.fn() },
      portfolios: {
        getById: async () => ({ id: portfolio.entityId }),
        getRevision: async () => portfolio,
      },
      cases: {
        getAlternativeRevision: async () => makeAlternative(6),
        listAlternativeRevisions: async () => [makeAlternative(6), makeAlternative(8)],
        getRevision: async () => f.stored.document.inputManifest.input.canonicalInput.caseRevision,
      },
      evaluations: {
        getById: async () => null,
        getWorkflowById: async () => null,
        getSupplyChainById: async () => f.stored,
      },
    } as unknown as EnterpriseReadPorts
    const unitOfWork = {} as EnterpriseUnitOfWork
    const service = new EnterpriseInvestments({
      unitOfWork,
      hasher: new NodeSha256Hasher(),
      ids: { next: () => f.stored.id },
      capabilities: enterpriseCapabilities(),
    })
    const context = {
      actor: { kind: 'anonymous' as const },
      now: new Date('2026-10-13T01:00:00Z'),
      requestId: 'portfolio-read',
    }
    const checked = vi
      .spyOn(EnterpriseDecisions.prototype, 'readSupplyChainEvaluationInSnapshot')
      .mockResolvedValue(f.stored)
    await expect(
      service.readPortfolioInSnapshot(
        context,
        { scope: f.scope, portfolioId: portfolio.entityId, revisionId: portfolio.id },
        tx,
      ),
    ).resolves.toEqual(portfolio)
    expect(checked).toHaveBeenCalledWith(
      context,
      {
        scope: f.scope,
        caseId: f.stored.document.inputManifest.input.caseId,
        evaluationRunId: f.stored.id,
      },
      tx,
      'read',
    )
    checked.mockRejectedValue(new PlatformError('EVIDENCE_ACCESS_REVOKED'))
    await expect(
      service.readPortfolioInSnapshot(
        context,
        { scope: f.scope, portfolioId: portfolio.entityId, revisionId: portfolio.id },
        tx,
      ),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
  })
  it('새 문서를 구형으로 바꾸지 않고 참조하되 전체 TCA pin 없는 제공원가는 미확인으로 둔다', async () => {
    const f = await fixture()
    const before = JSON.stringify(f.stored.document)
    const value = await evaluatePortfolioReview(f.input, new NodeSha256Hasher())
    expect(value.result.costs.period_cost.status).toBe('unknown')
    expect(value.result.costScope).toBe('unknown')
    expect(value.result.inputManifest.workflowCostOverlays).toHaveLength(1)
    expect(value.result.inputManifest.workflowCostOverlays[0]?.tcaInputs).toEqual([])
    expect(JSON.stringify(f.stored.document)).toBe(before)
  })
  it('다른 대안 hash나 평가 fingerprint는 새 형식에서도 참조로 허용하지 않는다', async () => {
    const f = await fixture()
    await expect(
      evaluatePortfolioReview(
        {
          ...f.input,
          alternatives: [{ ...f.input.alternatives[0]!, payloadHash: '0'.repeat(64) }],
        },
        new NodeSha256Hasher(),
      ),
    ).rejects.toThrow()
    await expect(
      evaluatePortfolioReview(
        {
          ...f.input,
          portfolio: {
            ...f.input.portfolio,
            choices: f.input.portfolio.choices.map((choice) => ({
              ...choice,
              evaluationFingerprint: '0'.repeat(64),
            })),
          },
        },
        new NodeSha256Hasher(),
      ),
    ).rejects.toThrow()
  })
})
