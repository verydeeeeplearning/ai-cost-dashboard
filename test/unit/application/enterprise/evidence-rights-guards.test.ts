import { describe, expect, it, vi } from 'vitest'
import { ReadEnterpriseEvidenceState } from '@/application/enterprise/use-cases/read-evidence-state'
import {
  requireTcaEvidenceAccess,
  enterpriseDataKindForSource,
} from '@/application/tca/evidence-access'
import { readTcaEvidenceBindings } from '@/application/tca/fixed-evidence'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseEvidenceReadContext } from '@/application/enterprise/ports/evidence-read-unit-of-work'
import type { EnterpriseEvidenceRepository } from '@/application/enterprise/ports/evidence-repository'
import type { EnterpriseCurrentReadAccessReader } from '@/application/enterprise/ports/current-access-reader'
import type {
  EnterpriseFixedEvidenceBinding,
  EnterpriseSourceControl,
} from '@/domain/enterprise/evidence-source'
import { fixture } from '../../../unit/domain/tca/ledger-fixture'
import {
  evidenceSource,
  evidenceRevision,
  evidenceCapture,
  evidenceRights,
  evidenceId,
  EVIDENCE_TIME,
} from '../../../support/enterprise-evidence'
import { ORG_ID, USER_ID, SECOND_ORG_ID } from '../../../support/platform-db'

/** 포트 장애·잘못된 고정 자료 응답을 주입한다. 정상 저장·복원은 별도 실제 DB 시험이 담당한다. */
function setup() {
  const actor = {
    kind: 'user' as const,
    userId: USER_ID,
    verifiedEmail: null,
    memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
    platformRoles: [],
  }
  const scope = { organizationId: ORG_ID, dataMode: 'customer' as const }
  const target = {
    type: 'business_service' as const,
    entityId: evidenceId(7851),
    revisionId: evidenceId(7852),
  }
  const ref = {
    scope: 'organization' as const,
    ...scope,
    dataType: 'telemetry' as const,
    revisionId: evidenceRevision.id,
    applicabilityRevisionId: evidenceId(7853),
  }
  const binding: EnterpriseFixedEvidenceBinding = {
    source: evidenceSource,
    evidence: evidenceRevision,
    capture: evidenceCapture,
    rights: evidenceRights,
    applicability: {
      id: ref.applicabilityRevisionId,
      entityId: evidenceId(7854),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: 'a'.repeat(64),
      createdAt: EVIDENCE_TIME,
      createdBy: USER_ID,
      context: evidenceSource.context,
      evidenceContext: evidenceSource.context,
      evidenceRevisionId: evidenceRevision.id,
      target,
      status: 'exact',
      reviewedAs: 'general_reference',
      differences: [],
      reason: '합성 고정 적용',
      reviewerId: USER_ID,
      reviewedAt: EVIDENCE_TIME,
    },
  }
  const control: EnterpriseSourceControl = {
    context: evidenceSource.context,
    sourceRevisionId: evidenceSource.id,
    currentRightsRevisionId: evidenceRights.id,
    rightsGeneration: 1,
    currentStateRevisionId: null,
    stateGeneration: 0,
    state: 'available',
  }
  const evidence = {
    getSourceRevision: vi.fn<EnterpriseEvidenceRepository['getSourceRevision']>(
      async () => evidenceSource,
    ),
    readFixedEvidenceBinding: vi.fn<EnterpriseEvidenceRepository['readFixedEvidenceBinding']>(
      async () => binding,
    ),
    getSourceControl: vi.fn<EnterpriseEvidenceRepository['getSourceControl']>(async () => control),
    getRightsRevision: vi.fn<EnterpriseEvidenceRepository['getRightsRevision']>(
      async () => evidenceRights,
    ),
    getSourceState: vi.fn<EnterpriseEvidenceRepository['getSourceState']>(async () => null),
    requireCurrentRights: vi.fn<EnterpriseEvidenceRepository['requireCurrentRights']>(
      async () => evidenceRights,
    ),
  }
  const access = {
    requireReadAccess: vi.fn<EnterpriseCurrentReadAccessReader['requireReadAccess']>(
      async () => actor,
    ),
  }
  const freshAccess = {
    requireReadAccess: vi.fn<EnterpriseCurrentReadAccessReader['requireReadAccess']>(
      async () => actor,
    ),
  }
  const reader = new ReadEnterpriseEvidenceState({
    readUow: {
      readSnapshot: (work) =>
        work({ evidence, currentAccess: access } satisfies EnterpriseEvidenceReadContext),
    },
    currentAccess: freshAccess,
    clock: { now: () => EVIDENCE_TIME },
  })
  const source = fixture()
  const boundary = {
    ...source.boundary,
    ...scope,
    target: {
      type: 'service' as const,
      serviceId: target.entityId,
      serviceRevisionId: target.revisionId,
    },
  }
  const line = { ...source.ledger.lines[0]!, ...scope, evidence: [ref] }
  // 이 guard가 요구하지 않는 공통 포트는 제공하지 않는다. 각 실제 이용 포트에는 정확한 메서드 타입을 둔다.
  const tx = { evidence, currentAccess: access, costLedgers: {} } as unknown as EnterpriseReadPorts
  const context = { actor, requestId: 'e02-rights-guard', now: new Date(EVIDENCE_TIME) }
  const query = {
    ref,
    targetRevisionId: target.revisionId,
    applicabilityScope: 'organization' as const,
  }
  return {
    actor,
    scope,
    ref,
    binding,
    control,
    evidence,
    access,
    freshAccess,
    reader,
    boundary,
    line,
    tx,
    context,
    query,
  }
}

describe('E02 고정 조회의 현재 상태 장애·미확정 경계', () => {
  it('고정 capture는 남아도 현재 권리 head가 없으면 전 용도를 미확정으로 표시한다', async () => {
    const f = setup()
    f.evidence.getSourceControl.mockResolvedValue({
      ...f.control,
      currentRightsRevisionId: null,
      rightsGeneration: 0,
    })
    const original = JSON.stringify(f.binding)
    const view = await f.reader.execute(f.actor, f.scope, f.query)
    expect(view.current).toMatchObject({
      rightsRevisionId: null,
      newAdoptionAllowed: false,
      reproduction: 'restricted',
    })
    expect(Object.values(view.current.uses)).toEqual(
      Array(6).fill({ allowed: false, reason: 'unconfirmed' }),
    )
    expect(view.fixed).toEqual(f.binding)
    expect(JSON.stringify(f.binding)).toBe(original)
    expect(f.evidence.getRightsRevision).not.toHaveBeenCalled()
    expect(f.freshAccess.requireReadAccess).toHaveBeenCalledOnce()
  })
  it('link_only 고정 조회는 원문 hash·시각을 새로 만들지 않는다', async () => {
    const f = setup()
    const binding = {
      ...f.binding,
      capture: {
        ...f.binding.capture,
        capture: {
          mode: 'link_only' as const,
          sourceLocation: f.binding.source.sourceLocation,
          bodyStored: false as const,
          rawBytesHash: null,
          capturedAt: null,
        },
        storage: { kind: 'none' as const },
      },
    }
    f.evidence.readFixedEvidenceBinding.mockResolvedValue(binding)
    expect(await f.reader.execute(f.actor, f.scope, f.query)).toMatchObject({
      fixed: { capture: { capture: { rawBytesHash: null, capturedAt: null } } },
      current: { reproduction: 'link_only' },
    })
  })
  it.each(['control', 'rights', 'state'] as const)(
    '현재 %s가 dangling이면 가용성 장애로 감추지 않는다',
    async (missing) => {
      const f = setup()
      if (missing === 'control') f.evidence.getSourceControl.mockResolvedValue(null)
      if (missing === 'rights') f.evidence.getRightsRevision.mockResolvedValue(null)
      if (missing === 'state')
        f.evidence.getSourceControl.mockResolvedValue({
          ...f.control,
          currentStateRevisionId: evidenceId(7859),
          stateGeneration: 1,
        })
      await expect(f.reader.execute(f.actor, f.scope, f.query)).rejects.toMatchObject({
        code: 'INTEGRITY_VIOLATION',
      })
      expect(f.freshAccess.requireReadAccess).not.toHaveBeenCalled()
    },
  )
  it('고정 참조의 원천 유형 위조는 현재 응답 계산 전에 실패한다', async () => {
    const f = setup()
    f.evidence.readFixedEvidenceBinding.mockResolvedValue({
      ...f.binding,
      evidence: {
        ...f.binding.evidence,
        provenance: { sourceKind: 'labor_record', syntheticDependency: true },
      },
    })
    await expect(f.reader.execute(f.actor, f.scope, f.query)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
    expect(f.evidence.getSourceControl).not.toHaveBeenCalled()
  })
  it.each([new Error('예상 밖 어댑터 오류'), new PlatformError('FORBIDDEN')])(
    '현재 상태의 권한·프로그래밍 오류는 unavailable 응답으로 변환하지 않는다: %s',
    async (error) => {
      const f = setup()
      f.evidence.getSourceControl.mockRejectedValue(error)
      await expect(f.reader.execute(f.actor, f.scope, f.query)).rejects.toBe(error)
    },
  )
  it('원천 상태 EVIDENCE_UNAVAILABLE은 고정 본문을 유지하고 응답 직전 접근을 재확인한다', async () => {
    const f = setup()
    f.evidence.getSourceControl.mockRejectedValue(new PlatformError('EVIDENCE_UNAVAILABLE'))
    const view = await f.reader.execute(f.actor, f.scope, f.query)
    expect(view).toMatchObject({
      fixed: f.binding,
      current: {
        state: 'unavailable',
        reasonCode: 'SOURCE_STATUS_UNAVAILABLE',
        reproduction: 'unavailable',
      },
    })
    expect(f.freshAccess.requireReadAccess).toHaveBeenCalledOnce()
  })
  it('공개 고정 근거와 공개 applicability 조회는 조직 자료 권한을 가져오지 않는다', async () => {
    const f = setup()
    const publicRef = {
      scope: 'public' as const,
      dataType: 'official_price' as const,
      revisionId: f.ref.revisionId,
      applicabilityRevisionId: f.ref.applicabilityRevisionId,
    }
    const publicBinding: EnterpriseFixedEvidenceBinding = {
      ...f.binding,
      source: { ...f.binding.source, context: { scope: 'public' }, sourceKind: 'official_price' },
      capture: { ...f.binding.capture, context: { scope: 'public' } },
      rights: { ...f.binding.rights, sourceKind: 'official_price' },
      evidence: {
        ...f.binding.evidence,
        context: { scope: 'public' },
        provenance: { sourceKind: 'official_price', syntheticDependency: true },
      },
      applicability: {
        ...f.binding.applicability,
        context: { scope: 'public' },
        evidenceContext: { scope: 'public' },
        target: { type: 'catalog_reference', revisionId: f.query.targetRevisionId },
      },
    }
    f.evidence.readFixedEvidenceBinding.mockResolvedValue(publicBinding)
    f.evidence.getSourceControl.mockResolvedValue({ ...f.control, context: { scope: 'public' } })
    f.evidence.getRightsRevision.mockResolvedValue(publicBinding.rights)
    await f.reader.execute(f.actor, f.scope, {
      ...f.query,
      ref: publicRef,
      applicabilityScope: 'public',
    })
    expect(f.evidence.readFixedEvidenceBinding).toHaveBeenCalledWith(
      { scope: 'public' },
      publicRef.revisionId,
      publicRef.applicabilityRevisionId,
      f.query.targetRevisionId,
    )
    expect(f.access.requireReadAccess).toHaveBeenCalledWith(
      expect.objectContaining({ references: [{ kind: 'public' }] }),
    )
  })
})

describe('고정 TC 근거 사슬과 이용 용도 guard', () => {
  it.each([
    ['organization_invoice', 'billing'],
    ['labor_record', 'measurement'],
    ['telemetry', 'measurement'],
    ['commercial_contract', 'commercial_contract'],
    ['official_price', 'organization_reference'],
  ] as const)('%s 원천에는 %s 자료 권한을 사용한다', (kind, expected) => {
    expect(enterpriseDataKindForSource(kind)).toBe(expected)
  })
  it.each([
    ['타 조직', { organizationId: SECOND_ORG_ID }],
    ['다른 mode', { dataMode: 'demo' as const }],
  ] as const)('%s ref는 고정 저장소를 조회하지 않는다', async (_label, change) => {
    const f = setup()
    await expect(
      readTcaEvidenceBindings(f.evidence, f.boundary, [
        { ...f.line, evidence: [{ ...f.ref, ...change }] },
      ]),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(f.evidence.readFixedEvidenceBinding).not.toHaveBeenCalled()
  })
  it('업무 개정이 없는 project 경계와 누락 binding은 현재 포인터로 대체하지 않는다', async () => {
    const f = setup()
    await expect(
      readTcaEvidenceBindings(
        f.evidence,
        {
          ...f.boundary,
          target: { type: 'project', projectId: evidenceId(7860), workloadIds: [] },
        },
        [f.line],
      ),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_SCHEMA_VERSION' })
    f.evidence.readFixedEvidenceBinding.mockResolvedValue(null)
    await expect(readTcaEvidenceBindings(f.evidence, f.boundary, [f.line])).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })
  it('조직 내부 근거를 public_rate_estimate 원천으로 채택할 수 없다', async () => {
    const f = setup()
    await expect(
      readTcaEvidenceBindings(f.evidence, f.boundary, [
        { ...f.line, origin: 'public_rate_estimate' },
      ]),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })
  it('공개 근거의 조직별 적용 판단은 공개 조회 실패 후 정확한 조직에서 읽는다', async () => {
    const f = setup()
    const ref = {
      scope: 'public' as const,
      dataType: 'official_price' as const,
      revisionId: f.ref.revisionId,
      applicabilityRevisionId: f.ref.applicabilityRevisionId,
    }
    const binding: EnterpriseFixedEvidenceBinding = {
      ...f.binding,
      source: { ...f.binding.source, context: { scope: 'public' }, sourceKind: 'official_price' },
      capture: { ...f.binding.capture, context: { scope: 'public' } },
      rights: { ...f.binding.rights, sourceKind: 'official_price' },
      evidence: {
        ...f.binding.evidence,
        context: { scope: 'public' },
        provenance: { sourceKind: 'official_price', syntheticDependency: true },
      },
      applicability: { ...f.binding.applicability, evidenceContext: { scope: 'public' } },
    }
    f.evidence.readFixedEvidenceBinding.mockResolvedValueOnce(null).mockResolvedValue(binding)
    f.evidence.requireCurrentRights.mockResolvedValue(binding.rights)
    const line = { ...f.line, evidence: [ref], origin: 'public_rate_estimate' as const }
    expect(
      await requireTcaEvidenceAccess(f.tx, f.context, f.boundary, [line], 'process'),
    ).toMatchObject([{ binding }])
    expect(
      f.evidence.readFixedEvidenceBinding.mock.calls.slice(0, 2).map((args) => args[0]),
    ).toEqual([{ scope: 'public' }, { scope: 'organization', ...f.scope }])
    expect(f.access.requireReadAccess).not.toHaveBeenCalled()
    await expect(
      readTcaEvidenceBindings(f.evidence, f.boundary, [{ ...line, origin: 'organization_record' }]),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })
  it.each(['read', 'process', 'internal_report'] as const)(
    '%s 명시적 거부는 새 처리에서 회수 오류이며 저장 당시 권리를 바꾸지 않는다',
    async (use) => {
      const f = setup()
      const fixed = JSON.stringify(f.binding)
      f.evidence.requireCurrentRights.mockRejectedValue(new PlatformError('VALIDATION_BLOCKED'))
      f.evidence.getRightsRevision.mockResolvedValue({
        ...evidenceRights,
        permissions: { ...evidenceRights.permissions, [use]: 'denied' },
      })
      await expect(
        requireTcaEvidenceAccess(f.tx, f.context, f.boundary, [f.line], 'process'),
      ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
      expect(JSON.stringify(f.binding)).toBe(fixed)
    },
  )
  it.each(['unconfirmed', 'not_checked'] as const)(
    '%s 새 처리에는 확인 요구를 반환한다',
    async (reason) => {
      const f = setup()
      f.evidence.requireCurrentRights.mockRejectedValue(new PlatformError('VALIDATION_BLOCKED'))
      f.evidence.getRightsRevision.mockResolvedValue(
        reason === 'unconfirmed'
          ? {
              ...evidenceRights,
              permissions: { ...evidenceRights.permissions, internal_report: 'unconfirmed' },
            }
          : { ...evidenceRights, checkedAt: '2026-10-07T01:00:00Z' },
      )
      await expect(
        requireTcaEvidenceAccess(f.tx, f.context, f.boundary, [f.line], 'process'),
      ).rejects.toMatchObject({ code: 'VALIDATION_REQUIRED' })
    },
  )
  it.each([{ validUntil: EVIDENCE_TIME }, { validFrom: '2026-10-07T01:00:00Z' }])(
    '만료 또는 미래 효력은 새 처리의 접근 회수로 구분한다: %j',
    async (window) => {
      const f = setup()
      f.evidence.requireCurrentRights.mockRejectedValue(new PlatformError('VALIDATION_BLOCKED'))
      f.evidence.getRightsRevision.mockResolvedValue({ ...evidenceRights, ...window })
      await expect(
        requireTcaEvidenceAccess(f.tx, f.context, f.boundary, [f.line], 'process'),
      ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    },
  )
  it('access_restricted 원천은 권리 head가 없어도 새 처리 접근을 회수한다', async () => {
    const f = setup()
    f.evidence.requireCurrentRights.mockRejectedValue(new PlatformError('VALIDATION_BLOCKED'))
    f.evidence.getSourceControl.mockResolvedValue({
      ...f.control,
      state: 'access_restricted',
      currentRightsRevisionId: null,
    })
    await expect(
      requireTcaEvidenceAccess(f.tx, f.context, f.boundary, [f.line], 'process'),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
  })
  it('누락 control과 거부권리 없는 철회는 원래 VALIDATION_BLOCKED를 유지한다', async () => {
    const f = setup(),
      original = new PlatformError('VALIDATION_BLOCKED')
    f.evidence.requireCurrentRights.mockRejectedValue(original)
    f.evidence.getSourceControl.mockResolvedValue(null)
    await expect(
      requireTcaEvidenceAccess(f.tx, f.context, f.boundary, [f.line], 'process'),
    ).rejects.toBe(original)
    f.evidence.getSourceControl.mockResolvedValue({ ...f.control, state: 'withdrawn' })
    await expect(
      requireTcaEvidenceAccess(f.tx, f.context, f.boundary, [f.line], 'process'),
    ).rejects.toBe(original)
  })
  it.each([new Error('가공 어댑터 실패'), new PlatformError('STORAGE_UNAVAILABLE')])(
    '가공의 예상 밖 오류는 권리 오류로 치환하지 않는다: %s',
    async (error) => {
      const f = setup()
      f.evidence.requireCurrentRights.mockRejectedValue(error)
      await expect(
        requireTcaEvidenceAccess(f.tx, f.context, f.boundary, [f.line], 'process'),
      ).rejects.toBe(error)
    },
  )
  it('과거 조회는 process/internal_report 회수와 철회에도 read만 허용되면 고정 사슬을 반환한다', async () => {
    const f = setup()
    f.evidence.getSourceControl.mockResolvedValue({ ...f.control, state: 'withdrawn' })
    f.evidence.getRightsRevision.mockResolvedValue({
      ...evidenceRights,
      permissions: { ...evidenceRights.permissions, process: 'denied', internal_report: 'denied' },
    })
    expect(await requireTcaEvidenceAccess(f.tx, f.context, f.boundary, [f.line], 'read')).toEqual([
      { lineRevisionId: f.line.id, ref: f.ref, binding: f.binding },
    ])
    expect(f.evidence.requireCurrentRights).not.toHaveBeenCalled()
  })
  it.each(['control', 'rights', 'read', 'state'] as const)(
    '과거 조회에도 현재 %s 소실은 접근을 회수한다',
    async (reason) => {
      const f = setup()
      if (reason === 'control') f.evidence.getSourceControl.mockResolvedValue(null)
      if (reason === 'rights') f.evidence.getRightsRevision.mockResolvedValue(null)
      if (reason === 'read')
        f.evidence.getRightsRevision.mockResolvedValue({
          ...evidenceRights,
          permissions: { ...evidenceRights.permissions, read: 'denied' },
        })
      if (reason === 'state')
        f.evidence.getSourceControl.mockResolvedValue({ ...f.control, state: 'access_restricted' })
      await expect(
        requireTcaEvidenceAccess(f.tx, f.context, f.boundary, [f.line], 'read'),
      ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    },
  )
})

describe('TC 환율 고정 참조의 자료 접근 경계', () => {
  it('환율 reader 미연결과 누락 고정 참조를 신규 처리에서 구분한다', async () => {
    const f = setup(),
      boundary = { ...f.boundary, fxPolicyRevisionId: evidenceId(7870) }
    await expect(
      requireTcaEvidenceAccess(f.tx, f.context, boundary, [], 'process'),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_SCHEMA_VERSION' })
    const missing = {
      ...f.tx,
      costLedgers: { ...f.tx.costLedgers, readFxReference: async () => null },
    }
    await expect(
      requireTcaEvidenceAccess(missing, f.context, boundary, [], 'process'),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(f.access.requireReadAccess).not.toHaveBeenCalled()
  })
  it.each(['public', 'organization'] as const)(
    '%s 환율은 해당 공개·조직 자료 권한 경계에서 읽는다',
    async (scope) => {
      const f = setup(),
        boundary = { ...f.boundary, fxPolicyRevisionId: evidenceId(7870) }
      const tx = {
        ...f.tx,
        costLedgers: {
          ...f.tx.costLedgers,
          readFxReference: vi.fn(async () => ({
            revisionId: boundary.fxPolicyRevisionId,
            scope,
            organizationId: scope === 'public' ? null : ORG_ID,
            contentHash: 'a'.repeat(64),
            createdAt: EVIDENCE_TIME,
            from: 'USD',
            to: 'KRW',
            rate: '1400',
            asOf: '2026-10-07',
            provider: scope === 'public' ? ('ECB' as const) : ('organization' as const),
          })),
        },
      }
      expect(await requireTcaEvidenceAccess(tx, f.context, boundary, [], 'read')).toEqual([])
      expect(tx.costLedgers.readFxReference).toHaveBeenCalledWith(
        boundary,
        boundary.fxPolicyRevisionId,
      )
      if (scope === 'organization')
        expect(f.access.requireReadAccess).toHaveBeenCalledWith(
          expect.objectContaining({
            references: [
              { kind: 'organization', organizationId: ORG_ID, dataKind: 'organization_reference' },
            ],
          }),
        )
      else expect(f.access.requireReadAccess).not.toHaveBeenCalled()
    },
  )
})
