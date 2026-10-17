import { expect, it, vi } from 'vitest'
import { requireTcaLedgerReadAccess } from '@/application/tca/ledger-read-access'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { LegacyPlanProjectionRecord } from '@/domain/tca/legacy-plan-projection'
import { PlatformError } from '@/application/platform/platform-errors'
import { fixture, id } from '../../domain/tca/ledger-fixture'

it('과거 계획 보고는 고정 자료와 보고 철회를 검사하고 처리 포트를 호출하지 않습니다', async () => {
  const f = fixture(),
    actor = {
      kind: 'user' as const,
      userId: id(2),
      verifiedEmail: null,
      memberships: [],
      platformRoles: [],
    },
    context = { actor, requestId: 'fixed-report', now: new Date('2026-10-12T00:00:00Z') }
  const projection = { id: id(700), createdBy: id(2) } as LegacyPlanProjectionRecord
  const requireCurrentReporting = vi.fn(async () => {}),
    requireCurrentProcessing = vi.fn(async () => {}),
    getById = vi.fn(async () => projection)
  const tx = {
    currentAccess: { requireReadAccess: vi.fn(async () => actor) },
    evidence: { readFixedEvidenceBinding: vi.fn() },
    costLedgers: {},
    legacyPlanProjections: {
      getById,
      requiredAccessReferences: vi.fn(async () => []),
      requireCurrentReporting,
      requireCurrentProcessing,
    },
  } as unknown as EnterpriseReadPorts
  const ledger = {
    ...f.ledger,
    lines: [
      {
        ...f.ledger.lines[0]!,
        sourceProjection: { projectionId: projection.id, rowKey: 'fixed-row' },
      },
    ],
  }
  const hasher = { sha256Hex: async () => 'a'.repeat(64) }
  await requireTcaLedgerReadAccess(tx, context, f.boundary, ledger, hasher, 'internal_report')
  expect(getById).toHaveBeenCalledWith(
    expect.objectContaining({ organizationId: f.boundary.organizationId, dataMode: 'demo' }),
    projection.id,
  )
  expect(requireCurrentReporting).toHaveBeenCalledWith(projection, actor.userId)
  expect(requireCurrentProcessing).not.toHaveBeenCalled()
  requireCurrentReporting.mockRejectedValue(new PlatformError('EVIDENCE_ACCESS_REVOKED'))
  await expect(
    requireTcaLedgerReadAccess(tx, context, f.boundary, ledger, hasher, 'read'),
  ).resolves.toBeUndefined()
  await expect(
    requireTcaLedgerReadAccess(tx, context, f.boundary, ledger, hasher, 'internal_report'),
  ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
})
