import { expect, it, vi } from 'vitest'
import { ReadDecisionMacroInvestment } from '@/application/enterprise/use-cases/read-decision-macro-investment'
import { PrepareSyntheticMacroDiscountPolicy } from '@/application/enterprise/use-cases/prepare-synthetic-macro-discount-policy'
import type { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import type { PreparePublicMacroReference } from '@/application/enterprise/use-cases/prepare-public-macro-reference'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type {
  EnterpriseObservationUnitOfWork,
  ObservationTransactionalPorts,
} from '@/application/enterprise/ports/observation-unit-of-work'
import type { EnterpriseEvidenceCommandDependencies } from '@/application/enterprise/evidence-command'
import type { PublicMacroReferencePolicy } from '@/application/enterprise/public-macro-reference'
import type { RequestContext } from '@/application/platform/request-context'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const input = {
  organizationId: id(1),
  dataMode: 'demo' as const,
  caseId: id(2),
  evaluationRunId: id(3),
  evaluationFingerprint: 'a'.repeat(64),
  alternativeRevisionId: id(4),
}
const context: RequestContext = {
  actor: {
    kind: 'user',
    userId: id(10),
    verifiedEmail: 'demo@example.com',
    memberships: [],
    platformRoles: [],
  },
  requestId: id(11),
  now: new Date('2026-10-12T00:00:00Z'),
}
function fixture(archived = false) {
  const read = vi.fn().mockResolvedValue({
    caseRevisionId: id(5),
    document: { fingerprint: input.evaluationFingerprint },
  })
  const sourceRead = vi.fn().mockResolvedValue(null)
  const currentRead = vi.fn()
  const deps = {
    unitOfWork: {} as EnterpriseObservationUnitOfWork,
    decisions: { readWorkflowEvaluationInSnapshot: read } as unknown as EnterpriseDecisions,
    source: { readInSnapshot: sourceRead } as unknown as PreparePublicMacroReference,
    reference: { reportedValue: '3' } as PublicMacroReferencePolicy,
    hasher: { sha256Hex: vi.fn() },
    codec: { parse: vi.fn() },
    requestNow: () => context.now,
  }
  const tx = {
    cases: {
      getRevision: async () => ({
        id: id(5),
        entityId: input.caseId,
        targets: [{ type: 'service', serviceId: id(8), serviceRevisionId: id(9) }],
      }),
      getById: async () => ({
        id: input.caseId,
        currentRevisionId: id(6),
        archivedAt: archived ? context.now.toISOString() : null,
      }),
      getAlternativeRevision: async () => ({
        id: input.alternativeRevisionId,
        caseRevisionId: id(5),
      }),
    },
    currentAccess: { requireReadAccess: currentRead, requireWriteAccess: vi.fn() },
    publicSourceProfiles: {
      listFixed: vi.fn().mockResolvedValue({ candidates: [], limitReached: false }),
    },
  } as unknown as EnterpriseReadPorts
  return { deps, tx, read, sourceRead, currentRead, reader: new ReadDecisionMacroInvestment(deps) }
}
it('현재 안건이 새 개정이어도 정확한 과거 평가의 정책 읽기를 현재 권한으로 수행합니다', async () => {
  const f = fixture()
  const result = await f.reader.readInSnapshot(context, input, f.tx)
  expect(result).toMatchObject({
    ...input,
    selectedPolicyId: null,
    npv: { status: 'unknown' },
    financeConfirmed: false,
  })
  expect(f.read.mock.calls[0]?.[1]).toMatchObject({ evaluationRunId: input.evaluationRunId })
  expect(f.read.mock.calls[0]?.[4]).toBe('read')
  expect(f.currentRead).toHaveBeenCalledWith(expect.objectContaining({ action: 'enterprise.read' }))
  expect(f.sourceRead).toHaveBeenCalledWith(expect.anything(), f.tx, 'read')
})
it('현재 안건이 바뀐 과거 평가로 회사 정책을 새로 저장하지 않습니다', async () => {
  const f = fixture(),
    cashFlow = vi.fn()
  const writer = new PrepareSyntheticMacroDiscountPolicy({
    ...f.deps,
    reader: f.reader,
    cashFlow,
    evidence: {} as EnterpriseEvidenceCommandDependencies,
  })
  await expect(
    writer.execute(context, input, f.tx as ObservationTransactionalPorts),
  ).rejects.toMatchObject({ code: 'STALE_REVISION' })
  expect(f.read.mock.calls[0]?.[4]).toBe('process')
  expect(cashFlow).not.toHaveBeenCalled()
  expect(f.sourceRead).not.toHaveBeenCalled()
})
it('현재 안건이 보관됐으면 과거 정책을 읽기 전에도 거부합니다', async () => {
  const f = fixture(true)
  await expect(f.reader.readInSnapshot(context, input, f.tx)).rejects.toMatchObject({
    code: 'STALE_REVISION',
  })
  expect(f.sourceRead).not.toHaveBeenCalled()
})
