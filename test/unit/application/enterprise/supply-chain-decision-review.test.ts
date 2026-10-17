import { afterEach, describe, expect, it, vi } from 'vitest'
import { ReadDecisionReview } from '@/application/enterprise/use-cases/read-decision-review'
import { ManageDecisionReview } from '@/application/enterprise/use-cases/manage-decision-review'
import { ManagePaymentClassification } from '@/application/enterprise/use-cases/manage-payment-classification'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { PlatformError } from '@/application/platform/platform-errors'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { createDecisionReviewViewRoute } from '@/infrastructure/http/routes/enterprise-decision-review-view-api'
import { DecisionReviewViewApiClient } from '@/infrastructure/api-client/decision-review-view-api-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { callRoute } from '../../../support/http'
import type {
  ObservationReadPorts,
  EnterpriseObservationUnitOfWork,
} from '@/application/enterprise/ports/observation-unit-of-work'
import { supplyChainReviewFixture } from '../../../support/supply-chain-review'
import { makeAlternative, uid } from '../../domain/enterprise/decision-fixtures'

afterEach(() => vi.restoreAllMocks())
async function setup() {
  const f = await supplyChainReviewFixture()
  const revision = f.stored.document.inputManifest.input.canonicalInput.caseRevision
  const actor = {
    kind: 'user' as const,
    userId: uid(101),
    verifiedEmail: null,
    memberships: [{ organizationId: f.scope.organizationId, roles: ['admin' as const] }],
    platformRoles: [],
  }
  const context = { actor, now: new Date('2026-10-13T01:00:00Z'), requestId: 'new-review-read' }
  const current = {
    ...f.selection,
    evaluationRunId: f.stored.id,
    evaluationContractVersion: 'token-supply-chain/1' as const,
    selectionType: 'defer' as const,
    selectedAlternativeRevisionId: null,
    reason: '합성 근거 보완을 위해 보류합니다.',
  }
  const tx = {
    currentAccess: { requireReadAccess: vi.fn(async () => actor) },
    cases: {
      getById: async () => ({ currentRevisionId: revision.id, archivedAt: null }),
      getRevision: async () => revision,
      listAlternativeRevisions: async () => [makeAlternative(6), makeAlternative(8)],
    },
    evaluations: {
      getCurrentDecisionRecord: async () => current,
      getSupplyChainById: async () => f.stored,
    },
    portfolios: { listEvaluations: async () => ({ items: [], nextCursor: null }) },
    workflow: { list: async () => [] },
    workItems: { assignees: async () => ({ users: [], roles: [] }) },
    paymentClassifications: { list: async () => [] },
  } as unknown as ObservationReadPorts
  const unitOfWork = {
    readSnapshot: async <T>(work: (ports: ObservationReadPorts) => Promise<T>) => work(tx),
  } as EnterpriseObservationUnitOfWork
  const deps = {
    unitOfWork,
    hasher: new NodeSha256Hasher(),
    ids: { next: () => uid(971) },
    capabilities: enterpriseCapabilities({ decisions: true, portfolios: true }),
    requestNow: () => context.now,
  }
  const legacy = vi
    .spyOn(EnterpriseDecisions.prototype, 'readDecisionEvaluationInSnapshot')
    .mockRejectedValue(new PlatformError('NOT_FOUND'))
  const newReader = vi
    .spyOn(EnterpriseDecisions.prototype, 'readSupplyChainEvaluationInSnapshot')
    .mockResolvedValue(f.stored)
  vi.spyOn(EnterpriseDecisions.prototype, 'readRecordEvaluationInSnapshot').mockResolvedValue(
    f.stored,
  )
  const input = {
    scope: f.scope,
    caseId: revision.entityId,
    evaluationRunId: f.stored.id,
    fingerprint: f.stored.document.fingerprint,
    contractVersion: 'token-supply-chain/1' as const,
  }
  return { ...f, revision, context, current, tx, deps, input, legacy, newReader }
}

describe('새 고정 문서를 기존 D03 검토 흐름으로 읽기', () => {
  it('기존 GET에 명시 새 query를 허용하고 실제 새 typed 평가를 반환한다', async () => {
    const f = await setup()
    const configured = parsePlatformConfig({
      DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable',
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
      CLERK_SECRET_KEY: 'sk_test_fixture',
    })
    if (!configured.ok) throw new Error('격리 HTTP fixture 설정 오류')
    const route = createDecisionReviewViewRoute({
      ...f.deps,
      config: configured.config,
      requestId: () => 'd03-http',
      now: () => 0,
      log: () => {},
      currentActor: { current: async () => f.context.actor },
    })
    const query = new URLSearchParams({
      dataMode: 'demo',
      evaluationRunId: f.stored.id,
      fingerprint: f.stored.document.fingerprint,
      contractVersion: 'token-supply-chain/1',
    })
    const response = await callRoute(
      route,
      new Request(
        `https://example.test/api/organizations/${f.scope.organizationId}/enterprise/views/decision-cases/${f.input.caseId}/review?${query}`,
      ),
      { organizationId: f.scope.organizationId, caseId: f.input.caseId },
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    expect(response.body).toHaveProperty(
      'evaluation.document.format',
      'ai-cost-dashboard/token-supply-chain-evaluation',
    )
  })
  it('인증 client는 새 namespace를 명시 전달하며 구형 호출에는 주입하지 않는다', async () => {
    const f = await setup()
    const api = new PlatformApiClient({ getToken: async () => null })
    api.request = vi.fn().mockResolvedValue({})
    const client = new DecisionReviewViewApiClient(api)
    await Reflect.apply(client.read, client, [
      f.scope,
      f.input.caseId,
      f.stored.id,
      f.stored.document.fingerprint,
      undefined,
      undefined,
      'token-supply-chain/1',
    ])
    expect(
      new URL(
        String(vi.mocked(api.request).mock.calls[0]![0]),
        'https://example.test',
      ).searchParams.get('contractVersion'),
    ).toBe('token-supply-chain/1')
    await client.read(f.scope, f.input.caseId, f.stored.id, f.stored.document.fingerprint)
    expect(
      new URL(
        String(vi.mocked(api.request).mock.calls[1]![0]),
        'https://example.test',
      ).searchParams.has('contractVersion'),
    ).toBe(false)
  })
  it('새 문서 원값·보류·검토 목록을 같은 pin에서 읽고 전체 TCA·지급은 미확인으로 둔다', async () => {
    const f = await setup()
    const before = JSON.stringify(f.stored.document)
    const value = await new ReadDecisionReview(f.deps).execute(f.context, f.input)
    expect(value.evaluation).toEqual(f.stored)
    expect(value.workspace).toBeNull()
    expect(value).toHaveProperty('supplyChain.rows', f.stored.document.result.rows)
    expect(value.currentDecision).toEqual(f.current)
    expect(value.currentDecisionMatchesEvaluation).toBe(true)
    expect(value.reviewRequests.reviewedMeans).toBe('review_only')
    expect(value.g06.sourceLedgers).toEqual([])
    expect(
      value.g06.alternatives.every(
        (row) => row.timeline === null && row.reasonCode === 'FIXED_CONTRACT_SCHEDULE_UNAVAILABLE',
      ),
    ).toBe(true)
    expect(value.g06.initialExpenditure.status).toBe('unknown')
    expect(value.actions.approveInvestment).toEqual({
      allowed: false,
      reasonCode: 'CURRENT_INVESTMENT_SELECTION_REQUIRED',
    })
    expect(value.actions.linkBudget.allowed).toBe(false)
    expect(f.newReader).toHaveBeenCalled()
    expect(f.legacy).not.toHaveBeenCalled()
    expect(JSON.stringify(f.stored.document)).toBe(before)
  })
  it('현재 원천 권리 철회는 기존 검토 목록이나 보류 기록으로 우회하지 않는다', async () => {
    const f = await setup()
    f.newReader.mockRejectedValue(new PlatformError('EVIDENCE_ACCESS_REVOKED'))
    await expect(new ReadDecisionReview(f.deps).execute(f.context, f.input)).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
  })
  it('미확인 QA는 권리 있는 review-only 제출 가능성을 없애지 않는다', async () => {
    const f = await setup()
    const list = await new ManageDecisionReview({
      ...f.deps,
      decisions: new EnterpriseDecisions(f.deps),
    }).list(f.context, f.input)
    expect(list).toMatchObject({
      evaluationRunId: f.stored.id,
      evaluationFingerprint: f.stored.document.fingerprint,
      caseRevisionId: f.stored.caseRevisionId,
      canCreate: true,
      reviewedMeans: 'review_only',
    })
    expect(list.items).toEqual([])
    expect(f.newReader.mock.calls.some((call) => call[3] === 'process')).toBe(true)
  })
  it('같은 새 평가의 실제 계약 분류 목록을 읽으며 계약 없는 금액을 만들지 않는다', async () => {
    const f = await setup()
    const listed = await new ManagePaymentClassification(f.deps).listInSnapshot(
      f.context,
      f.input,
      f.tx,
    )
    expect(listed).toMatchObject({
      caseId: f.input.caseId,
      evaluationRunId: f.stored.id,
      fingerprint: f.stored.document.fingerprint,
      candidates: [],
    })
    expect(f.newReader).toHaveBeenCalled()
    expect(f.legacy).not.toHaveBeenCalled()
  })
})
