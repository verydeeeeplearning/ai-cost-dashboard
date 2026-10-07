import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { ReviseEnterpriseEvidence } from '@/application/enterprise/use-cases/revise-evidence'
import { ChangeEnterpriseEvidenceState } from '@/application/enterprise/use-cases/change-evidence-state'
import { ReadEnterpriseEvidenceState } from '@/application/enterprise/use-cases/read-evidence-state'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseEvidenceRepository } from '@/application/enterprise/ports/evidence-repository'
import type { EnterpriseEvidenceUnitOfWork } from '@/application/enterprise/ports/evidence-unit-of-work'
import {
  evidenceSource,
  evidenceContext,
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
function setup() {
  let id = 3000
  const repo = {
    getSource: vi.fn(async () => ({
      id: evidenceSource.entityId,
      currentRevisionId: evidenceSource.id,
      generation: 1,
    })),
    getSourceRevision: vi.fn(async () => evidenceSource),
    getSourceControl: vi.fn(async () => ({
      state: 'available',
      currentRightsRevisionId: evidenceRights.id,
      currentStateRevisionId: null,
      stateGeneration: 0,
    })),
    getRightsRevision: vi.fn(async () => evidenceRights),
    getSourceState: vi.fn(async () => null),
    insertSource: vi.fn(),
    saveSourceRevision: vi.fn(async () => true),
    saveSourceState: vi.fn(async () => true),
  }
  const access = { requireEvidenceWrite: vi.fn(async () => actor) }
  const uow: EnterpriseEvidenceUnitOfWork = {
    run: (work) =>
      work({ evidence: repo as unknown as EnterpriseEvidenceRepository, evidenceAccess: access }),
  }
  const deps = {
    uow,
    clock: { now: () => EVIDENCE_TIME },
    ids: { next: () => evidenceId(id++) },
    hasher: {
      sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
    },
  }
  return { repo, access, deps }
}
describe('근거 개정과 현재 상태의 서버 명령', () => {
  it('출처 정정은 후속 개정을 저장하고 이전 개정을 같은 transaction에서 대체 상태로 기록한다', async () => {
    const { repo, deps } = setup()
    const result = await new ReviseEnterpriseEvidence(deps).execute(actor, evidenceContext, {
      sourceId: evidenceSource.entityId,
      expected: { revisionId: evidenceSource.id, generation: 1 },
      fields: { ...evidenceSource, publisher: '합성 정정 작성자' },
      correction: {
        expected: { revisionId: null, generation: 0 },
        reasonCode: 'FIXTURE_CORRECTED',
      },
    })
    expect(result.source).toMatchObject({
      parentRevisionId: evidenceSource.id,
      revisionNo: 2,
      createdBy: USER_ID,
    })
    expect(result.superseded).toMatchObject({
      sourceRevisionId: evidenceSource.id,
      replacementRevisionId: result.source.id,
      state: 'superseded',
    })
    expect(repo.saveSourceRevision).toHaveBeenCalledOnce()
    expect(repo.saveSourceState).toHaveBeenCalledOnce()
    expect(evidenceSource.publisher).toBe('합성 시험 작성자')
  })
  it('오래된 head에는 새 개정이나 철회를 저장하지 않는다', async () => {
    const { repo, deps } = setup()
    await expect(
      new ReviseEnterpriseEvidence(deps).execute(actor, evidenceContext, {
        sourceId: evidenceSource.entityId,
        expected: { revisionId: evidenceId(999), generation: 1 },
        fields: evidenceSource,
        correction: null,
      }),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    expect(repo.saveSourceRevision).not.toHaveBeenCalled()
  })
  it('회수된 쓰기 권한은 클라이언트 관리자 라벨과 무관하게 거부한다', async () => {
    const { repo, access, deps } = setup()
    access.requireEvidenceWrite.mockRejectedValue(new PlatformError('FORBIDDEN'))
    await expect(
      new ChangeEnterpriseEvidenceState(deps).execute(
        actor,
        evidenceContext,
        evidenceSource.id,
        { state: 'withdrawn', reasonCode: 'FIXTURE_WITHDRAWN' },
        { revisionId: null, generation: 0 },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(repo.getSourceControl).not.toHaveBeenCalled()
  })
  it('고정 조회 클래스는 별도 읽기 계약으로 제공한다', () => {
    expect(ReadEnterpriseEvidenceState).toBeTypeOf('function')
  })
})
