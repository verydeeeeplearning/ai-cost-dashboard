import { describe, expect, it, vi } from 'vitest'
import { requireEvidenceReferenceAccess } from '@/application/enterprise/evidence-reference-access'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import { assertEnterpriseEvidenceRef } from '@/domain/enterprise/context'
import type { RequestContext } from '@/application/platform/request-context'
import { id } from '../../domain/tca/ledger-fixture'

const scope = { organizationId: id(1), dataMode: 'demo' as const }
const context: RequestContext = {
  requestId: 'unbound-public-catalog',
  now: new Date('2026-10-08T00:00:00Z'),
  actor: { kind: 'user', userId: id(2), verifiedEmail: null, memberships: [], platformRoles: [] },
}
const targets = [{ type: 'business_service' as const, entityId: id(5), revisionId: id(6) }]
function reader() {
  const readFixedEvidenceBinding = vi.fn(async () => null)
  const tx = { evidence: { readFixedEvidenceBinding } } as unknown as Pick<
    EnterpriseReadPorts,
    'evidence'
  >
  return { tx, readFixedEvidenceBinding }
}

describe('공개 catalog ID와 저장된 근거 UUID 입력 경계', () => {
  it('보고 이용권은 처리 거부와 분리하며 보고 거부를 조회 허용으로 우회하지 않습니다', async () => {
    const permissions = {
      read: 'allowed',
      store: 'allowed',
      process: 'denied',
      internal_report: 'allowed',
      external_report: 'denied',
      redistribute: 'denied',
    } as const
    const rights = {
      id: id(21),
      entityId: id(22),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: 'a'.repeat(64),
      createdAt: '2026-10-07T00:00:00Z',
      createdBy: id(2),
      sourceKind: 'synthetic_fixture' as const,
      sourceRevisionId: id(20),
      attribution: null,
      restrictions: [],
      permissions,
      checkedAt: '2026-10-07T00:00:00Z',
      evidenceLocation: 'synthetic-rights',
      validFrom: null,
      validUntil: null,
    }
    const requireCurrentRights = vi.fn(async () => rights)
    const tx = {
      evidence: {
        readFixedEvidenceBinding: vi.fn(async () => ({
          source: {
            context: { scope: 'organization', ...scope },
            id: id(20),
            sourceKind: 'synthetic_fixture',
          },
          applicability: { target: targets[0] },
        })),
        getSourceControl: vi.fn(async () => ({
          state: 'available',
          currentRightsRevisionId: id(21),
        })),
        getRightsRevision: vi.fn(async () => rights),
        requireCurrentRights,
      },
    } as unknown as Pick<EnterpriseReadPorts, 'evidence'>
    const ref: EnterpriseEvidenceRef = {
      ...scope,
      scope: 'organization',
      dataType: 'synthetic_fixture',
      revisionId: id(10),
      applicabilityRevisionId: id(11),
    }
    await requireEvidenceReferenceAccess(tx, context, scope, [ref], targets, 'internal_report')
    expect(requireCurrentRights).toHaveBeenCalledWith(
      expect.anything(),
      id(20),
      ['read', 'internal_report'],
      context.now.toISOString(),
    )
    await expect(
      requireEvidenceReferenceAccess(tx, context, scope, [ref], targets, 'process'),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    const denied = {
      ...rights,
      permissions: { ...permissions, internal_report: 'denied' as const },
    }
    vi.mocked(tx.evidence.getRightsRevision).mockResolvedValue(
      denied as Awaited<ReturnType<typeof tx.evidence.getRightsRevision>>,
    )
    await expect(
      requireEvidenceReferenceAccess(tx, context, scope, [ref], targets, 'read'),
    ).resolves.toBeUndefined()
    await expect(
      requireEvidenceReferenceAccess(tx, context, scope, [ref], targets, 'internal_report'),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
  })
  it.each(['read', 'process'] as const)(
    '%s: catalog ID를 UUID 저장소로 넘기지 않고 미등록 binding으로 거부한다',
    async (purpose) => {
      const ref: EnterpriseEvidenceRef = {
        scope: 'public',
        dataType: 'official_price',
        revisionId: 'gpu-prices-2026-10',
        applicabilityRevisionId: 'manual-fixed-catalog-reference',
      }
      expect(() => assertEnterpriseEvidenceRef(ref, scope)).not.toThrow()
      const r = reader()
      await expect(
        requireEvidenceReferenceAccess(r.tx, context, scope, [ref], targets, purpose),
      ).rejects.toMatchObject({
        code: 'NOT_FOUND',
      })
      expect(r.readFixedEvidenceBinding).not.toHaveBeenCalled()
    },
  )
  it.each([
    { revisionId: id(10), applicabilityRevisionId: 'manual-fixed-catalog-reference' },
    { revisionId: 'gpu-prices-2026-10', applicabilityRevisionId: id(11) },
    { revisionId: 'f'.repeat(36), applicabilityRevisionId: id(11) },
  ])('UUID 형식처럼 보이거나 한쪽만 채택된 참조도 SQL 전에 거부한다: %j', async (partial) => {
    const r = reader()
    await expect(
      requireEvidenceReferenceAccess(
        r.tx,
        context,
        scope,
        [{ scope: 'public', dataType: 'official_price', ...partial }],
        targets,
        'process',
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(r.readFixedEvidenceBinding).not.toHaveBeenCalled()
  })
  it('정확한 두 UUID는 실제 고정 사슬 조회를 생략하지 않는다', async () => {
    const r = reader()
    await expect(
      requireEvidenceReferenceAccess(
        r.tx,
        context,
        scope,
        [
          {
            scope: 'public',
            dataType: 'official_price',
            revisionId: id(10),
            applicabilityRevisionId: id(11),
          },
        ],
        targets,
        'read',
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(r.readFixedEvidenceBinding).toHaveBeenCalledWith(
      { scope: 'organization', ...scope },
      id(10),
      id(11),
      id(6),
    )
  })
  it('기존 명시적 합성 가정의 opaque ID를 실제 공개 권리 사슬로 위장하지 않는다', async () => {
    const r = reader()
    await expect(
      requireEvidenceReferenceAccess(
        r.tx,
        context,
        scope,
        [
          {
            scope: 'public',
            dataType: 'synthetic_fixture',
            revisionId: 'synthetic-calculator-v1',
            applicabilityRevisionId: 'synthetic-assumption',
          },
        ],
        targets,
        'process',
      ),
    ).resolves.toBeUndefined()
    expect(r.readFixedEvidenceBinding).not.toHaveBeenCalled()
  })
})
