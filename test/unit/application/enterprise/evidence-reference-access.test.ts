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
  it.each(['read', 'process'] as const)(
    '%s: catalog ID를 UUID 저장소로 넘기지 않고 고정 근거 채택을 요구한다',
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
        code: 'VALIDATION_REQUIRED',
        details: { reasonCode: 'FIXED_EVIDENCE_BINDING_REQUIRED' },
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
    ).rejects.toMatchObject({ code: 'VALIDATION_REQUIRED' })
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
