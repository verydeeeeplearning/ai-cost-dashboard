import { describe, expect, it, vi } from 'vitest'
import { ReadEnterpriseEvidenceState } from '@/application/enterprise/use-cases/read-evidence-state'
import { ListEnterpriseRequiredEvidence } from '@/application/enterprise/use-cases/list-required-evidence'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseEvidenceReadContext } from '@/application/enterprise/ports/evidence-read-unit-of-work'
import {
  evidenceSource,
  evidenceRevision,
  evidenceCapture,
  evidenceRights,
  evidenceId,
  EVIDENCE_TIME,
} from '../../../support/enterprise-evidence'
import { ORG_ID, USER_ID } from '../../../support/platform-db'
const actor = {
  kind: 'user' as const,
  userId: USER_ID,
  verifiedEmail: null,
  memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
  platformRoles: [],
}
const scope = { organizationId: ORG_ID, dataMode: 'customer' as const }
const query = {
  ref: {
    scope: 'organization' as const,
    ...scope,
    dataType: 'telemetry' as const,
    revisionId: evidenceRevision.id,
    applicabilityRevisionId: evidenceId(4001),
  },
  targetRevisionId: evidenceId(4002),
  applicabilityScope: 'organization' as const,
}
function setup() {
  const binding = {
    source: evidenceSource,
    evidence: evidenceRevision,
    capture: evidenceCapture,
    rights: evidenceRights,
    applicability: { id: evidenceId(4001), status: 'exact' },
  }
  const repo = {
    readFixedEvidenceBinding: vi.fn(async () => binding),
    getSourceControl: vi.fn(async () => ({
      state: 'available',
      currentRightsRevisionId: evidenceRights.id,
      currentStateRevisionId: null,
    })),
    getRightsRevision: vi.fn(async () => evidenceRights),
    getSourceState: vi.fn(),
  }
  const access = { requireReadAccess: vi.fn(async () => actor) },
    currentAccess = { requireReadAccess: vi.fn(async () => actor) }
  const reader = new ReadEnterpriseEvidenceState({
    readUow: {
      readSnapshot: (work) =>
        work({ evidence: repo, currentAccess: access } as unknown as EnterpriseEvidenceReadContext),
    },
    currentAccess,
    clock: { now: () => EVIDENCE_TIME },
  })
  return { repo, access, currentAccess, reader, binding }
}
describe('고정 본문과 현재 이용 제한의 별도 응답', () => {
  it('철회 뒤에도 저장된 근거의 hash와 본문은 같고 새 채택만 제한한다', async () => {
    const { repo, reader, binding } = setup()
    const original = JSON.stringify(binding)
    const before = await reader.execute(actor, scope, query)
    repo.getSourceControl.mockResolvedValue({
      state: 'withdrawn',
      currentRightsRevisionId: evidenceRights.id,
      currentStateRevisionId: null,
    })
    const after = await reader.execute(actor, scope, query)
    expect(before.current.newAdoptionAllowed).toBe(true)
    expect(after.current.newAdoptionAllowed).toBe(false)
    expect(after.fixed).toEqual(before.fixed)
    expect(JSON.stringify(binding)).toBe(original)
    expect(after.syntheticDependency).toBe(true)
  })
  it('현재 권리 회수는 저장 당시 allowed 라벨을 유지하되 현재 응답에서 제한한다', async () => {
    const { repo, reader } = setup()
    repo.getRightsRevision.mockResolvedValue({
      ...evidenceRights,
      permissions: { ...evidenceRights.permissions, read: 'denied', process: 'denied' },
    })
    const view = await reader.execute(actor, scope, query)
    expect(view.fixed.rights.permissions.read).toBe('allowed')
    expect(view.current.uses.read).toEqual({ allowed: false, reason: 'denied' })
    expect(view.current.newAdoptionAllowed).toBe(false)
    expect(view.current.reproduction).toBe('restricted')
  })
  it('조회 중 권한을 회수하면 응답 직전 새 확인이 실패한다', async () => {
    const { reader, currentAccess } = setup()
    currentAccess.requireReadAccess.mockRejectedValue(new PlatformError('FORBIDDEN'))
    await expect(reader.execute(actor, scope, query)).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
  it('현재 출처 상태 장애가 고정 결과 조회를 중단하지 않는다', async () => {
    const { reader, repo } = setup()
    repo.getSourceControl.mockRejectedValue(new PlatformError('STORAGE_UNAVAILABLE'))
    expect(await reader.execute(actor, scope, query)).toMatchObject({
      fixed: { evidence: evidenceRevision },
      current: { state: 'unavailable', newAdoptionAllowed: false, reproduction: 'unavailable' },
    })
  })
  it('조직과 자료 모드가 다른 내부 참조는 저장소 접근 전에 거부한다', async () => {
    const { reader, repo } = setup()
    await expect(
      reader.execute(actor, scope, { ...query, ref: { ...query.ref, dataMode: 'demo' } }),
    ).rejects.toThrow()
    expect(repo.readFixedEvidenceBinding).not.toHaveBeenCalled()
  })
  it('필요 자료는 미입수·권한 제한·비해당·근거 있는 0을 구분하며 제한된 금액을 반환하지 않는다', async () => {
    const { reader, currentAccess } = setup()
    const needs = new ListEnterpriseRequiredEvidence({ evidence: reader, currentAccess })
    const row = {
      key: 'quality',
      question: '품질 자료가 있나요?',
      ownerRole: '업무 책임자',
      missingReason: '미입수',
      requiredFields: ['population'],
      fixed: query,
      disposition: 'required' as const,
    }
    expect(
      await needs.execute(actor, scope, [
        { ...row, fixed: null },
        { ...row, key: 'none', disposition: 'not_applicable' },
        { ...row, key: 'zero', supportedZero: true },
      ]),
    ).toMatchObject([
      { status: 'missing', supportedZero: false },
      { status: 'not_applicable' },
      { supportedZero: false },
    ])
    const restricted = new ListEnterpriseRequiredEvidence({
      evidence: {
        execute: async () => {
          throw new PlatformError('FORBIDDEN')
        },
      } as unknown as ReadEnterpriseEvidenceState,
      currentAccess,
    })
    const result = await restricted.execute(actor, scope, [row])
    expect(result).toMatchObject([{ status: 'restricted', reference: null }])
    expect(JSON.stringify(result)).not.toMatch(/amount|difference|rank|5000000/)
  })
  it('완전한 고정 근거가 현재 채택 가능할 때만 근거 있는 0을 표시한다', async () => {
    const { reader, repo, currentAccess, binding } = setup()
    repo.readFixedEvidenceBinding.mockResolvedValue({
      ...binding,
      evidence: { ...evidenceRevision, completeness: 'complete' },
    })
    const needs = new ListEnterpriseRequiredEvidence({ evidence: reader, currentAccess })
    const requirement = {
      key: 'measured_zero',
      question: '관측한 0인가요?',
      ownerRole: '운영 책임자',
      missingReason: '관측 미확인',
      requiredFields: ['observation'],
      fixed: query,
      disposition: 'required' as const,
      supportedZero: true,
    }
    expect(await needs.execute(actor, scope, [requirement])).toMatchObject([
      { status: 'available', supportedZero: true },
    ])
    repo.getRightsRevision.mockResolvedValue({
      ...evidenceRights,
      permissions: { ...evidenceRights.permissions, process: 'denied' },
    })
    expect(await needs.execute(actor, scope, [requirement])).toMatchObject([
      { status: 'unknown', supportedZero: false },
    ])
  })
})
