import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { RecordEnterpriseApplicability } from '@/application/enterprise/use-cases/record-applicability'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseEvidenceRepository } from '@/application/enterprise/ports/evidence-repository'
import type {
  EnterpriseEvidenceUnitOfWork,
  EnterpriseEvidenceWriteContext,
} from '@/application/enterprise/ports/evidence-unit-of-work'
import type { EnterpriseCurrentActor } from '@/application/enterprise/ports/current-access-reader'
import {
  evidenceContext,
  evidenceSource,
  evidenceRights,
  evidenceId,
  EVIDENCE_TIME,
} from '../../../support/enterprise-evidence'
import { USER_ID, SECOND_USER_ID, ORG_ID } from '../../../support/platform-db'

function setup() {
  const actor: EnterpriseCurrentActor = {
    kind: 'user',
    userId: USER_ID,
    verifiedEmail: null,
    memberships: [{ organizationId: ORG_ID, roles: ['admin'] }],
    platformRoles: [],
  }
  const repo = {
    getSourceRevision: vi.fn(async () => evidenceSource),
    getSourceControl: vi.fn(async () => ({ currentRightsRevisionId: null, rightsGeneration: 0 })),
    getRightsRevision: vi.fn(),
    saveRightsRevision: vi.fn(async () => true),
    insertApplicability: vi.fn(),
  }
  const access = { requireEvidenceWrite: vi.fn(async () => actor) }
  const ctx: EnterpriseEvidenceWriteContext = {
    evidence: repo as unknown as EnterpriseEvidenceRepository,
    evidenceAccess: access,
  }
  const uow: EnterpriseEvidenceUnitOfWork = { run: (work) => work(ctx) }
  let sequence = 2200
  const deps = {
    uow,
    clock: { now: () => EVIDENCE_TIME },
    ids: { next: () => evidenceId(sequence++) },
    hasher: {
      sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
    },
  }
  return { actor, repo, access, deps }
}
describe('로컬 합성 근거의 서버 검토 기록', () => {
  it('allowed 라벨은 현재 검토 권한이 없으면 저장하지 않는다', async () => {
    const { actor, repo, access, deps } = setup()
    access.requireEvidenceWrite.mockRejectedValue(new PlatformError('FORBIDDEN'))
    await expect(
      new ReviewEnterpriseSourceRights(deps).execute(
        actor,
        evidenceContext,
        evidenceSource.id,
        evidenceRights,
        { revisionId: null, generation: 0 },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(repo.getSourceRevision).not.toHaveBeenCalled()
    expect(repo.saveRightsRevision).not.toHaveBeenCalled()
  })
  it('권리의 source·확인일·작성자를 DB 원천과 현재 actor·서버시각에서 만든다', async () => {
    const { actor, deps } = setup()
    const result = await new ReviewEnterpriseSourceRights(deps).execute(
      { ...actor, userId: SECOND_USER_ID },
      evidenceContext,
      evidenceSource.id,
      {
        ...evidenceRights,
        sourceKind: 'commercial_contract',
        checkedAt: '2000-01-01T00:00:00Z',
        createdBy: SECOND_USER_ID,
      } as typeof evidenceRights,
      { revisionId: null, generation: 0 },
    )
    expect(result).toMatchObject({
      createdBy: USER_ID,
      checkedAt: EVIDENCE_TIME,
      createdAt: EVIDENCE_TIME,
      sourceKind: evidenceSource.sourceKind,
      sourceRevisionId: evidenceSource.id,
    })
  })
  it('적용 판단의 reviewer·시각도 client 라벨을 쓰지 않는다', async () => {
    const { actor, deps } = setup()
    const input = {
      evidenceContext,
      evidenceRevisionId: evidenceId(2301),
      target: {
        type: 'business_service' as const,
        entityId: evidenceId(2302),
        revisionId: evidenceId(2303),
      },
      status: 'unknown' as const,
      reviewedAs: 'general_reference' as const,
      differences: [],
      reason: '합성 참고 검토',
      reviewerId: SECOND_USER_ID,
      reviewedAt: '2000-01-01T00:00:00Z',
    }
    const result = await new RecordEnterpriseApplicability(deps).execute(
      actor,
      evidenceContext,
      input,
    )
    expect(result).toMatchObject({
      createdBy: USER_ID,
      reviewerId: USER_ID,
      reviewedAt: EVIDENCE_TIME,
    })
  })
})
