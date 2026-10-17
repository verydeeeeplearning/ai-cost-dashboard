import { expect, it, vi } from 'vitest'
import { tcaDecisionInputReferences } from '@/application/tca/decision-input-access'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import type { RequestContext } from '@/application/platform/request-context'
const scope = { organizationId: '00000000-0000-4000-8000-000000000001', dataMode: 'demo' as const }
const boundary = {
  ...scope,
  id: '00000000-0000-4000-8000-000000000002',
} as unknown as CostBoundaryRevision
const lines = [
  {
    sourceDecisionFact: { policyVersion: 'decision-fact-costs/2' },
    tags: ['synthetic-cost-scope:00000000-0000-4000-8000-000000000003'],
  },
] as unknown as CostLineRevision[]
const c = {
  actor: {
    kind: 'user',
    userId: '00000000-0000-4000-8000-000000000004',
    verifiedEmail: null,
    memberships: [],
    platformRoles: [],
  },
  requestId: 'scope',
  now: new Date('2026-10-12T00:00:00Z'),
} as RequestContext
const refs = [
  {
    kind: 'organization' as const,
    organizationId: scope.organizationId,
    dataKind: 'billing' as const,
  },
]
function fixture(snapshot: unknown = null) {
  const inspect = vi.fn(async () => ({
      references: refs,
      source: {
        context: { scope: 'organization' as const, ...scope },
        sourceRevisionId: boundary.id,
        captureRevisionId: boundary.id,
      },
    })),
    requireFixedAccess = vi.fn(async () => refs)
  const tx = {
    costLedgers: { validateDecisionFactInputs: async () => [] },
    inputSnapshots: { getByBoundary: async () => snapshot, requiredReferences: async () => refs },
    costScopeBindings: { inspect, requireFixedAccess },
  } as unknown as EnterpriseReadPorts
  return { tx, inspect, requireFixedAccess }
}
it('원래 v2 snapshot이 없으면 전용 proof 포트 없이 허용하지 않습니다', async () => {
  const f = fixture()
  await expect(
    tcaDecisionInputReferences(
      { ...f.tx, costScopeBindings: undefined },
      boundary,
      lines,
      c,
      'process',
    ),
  ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
})
it('새 처리·내부 보고는 실제 현재 context와 각각의 purpose를 전용 proof에 전달합니다', async () => {
  const f = fixture()
  await expect(tcaDecisionInputReferences(f.tx, boundary, lines, c, 'process')).resolves.toEqual(
    refs,
  )
  expect(f.requireFixedAccess).toHaveBeenLastCalledWith(c, boundary, lines, 'process')
  await tcaDecisionInputReferences(f.tx, boundary, lines, c, 'internal_report')
  expect(f.requireFixedAccess).toHaveBeenLastCalledWith(c, boundary, lines, 'internal_report')
  expect(f.inspect).not.toHaveBeenCalled()
})
it('문서 검사 경로는 무결성 inspect만 수행하고 반환한 원천을 보고의 후속 권리 검사에 남깁니다', async () => {
  const f = fixture()
  await expect(tcaDecisionInputReferences(f.tx, boundary, lines)).resolves.toEqual(refs)
  expect(f.inspect).toHaveBeenCalledWith(boundary, lines)
  expect(f.requireFixedAccess).not.toHaveBeenCalled()
})
it('기존 snapshot의 boundary 불일치는 새 proof로 덮거나 대체하지 않습니다', async () => {
  const f = fixture({ ...scope, boundaryRevisionId: 'wrong', sourceFingerprint: 'original' })
  await expect(tcaDecisionInputReferences(f.tx, boundary, lines, c)).rejects.toMatchObject({
    code: 'INTEGRITY_VIOLATION',
  })
  expect(f.inspect).not.toHaveBeenCalled()
  expect(f.requireFixedAccess).not.toHaveBeenCalled()
})
