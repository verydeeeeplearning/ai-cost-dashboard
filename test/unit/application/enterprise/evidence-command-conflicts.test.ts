import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { ReviseEnterpriseEvidence } from '@/application/enterprise/use-cases/revise-evidence'
import { ChangeEnterpriseEvidenceState } from '@/application/enterprise/use-cases/change-evidence-state'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { RecordEnterpriseEvidence } from '@/application/enterprise/use-cases/record-evidence'
import type { EnterpriseEvidenceRepository } from '@/application/enterprise/ports/evidence-repository'
import type {
  EnterpriseEvidenceWriteContext,
  EnterpriseEvidenceUnitOfWork,
} from '@/application/enterprise/ports/evidence-unit-of-work'
import {
  evidenceIdentity,
  evidenceSource,
  evidenceAvailable,
  evidenceCapture,
  evidenceRevision,
  evidenceRights,
  evidenceContext,
  evidenceId,
  EVIDENCE_TIME,
} from '../../../support/enterprise-evidence'
import { ORG_ID, USER_ID } from '../../../support/platform-db'

/** 저장소가 CAS에서 패배하거나 끊긴 참조를 반환하는 경계를 주입한다. SQL 불변 제약을 끄지 않는다. */
function setup() {
  const actor = {
    kind: 'user' as const,
    userId: USER_ID,
    verifiedEmail: null,
    memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
    platformRoles: [],
  }
  const control = {
    context: evidenceContext,
    sourceRevisionId: evidenceSource.id,
    currentRightsRevisionId: evidenceRights.id,
    rightsGeneration: 1,
    currentStateRevisionId: evidenceAvailable.id,
    stateGeneration: 1,
    state: 'available' as const,
  }
  const repo = {
    getSource: vi.fn<EnterpriseEvidenceRepository['getSource']>(async () => ({
      ...evidenceIdentity,
      currentRevisionId: evidenceSource.id,
      generation: 1,
    })),
    getSourceRevision: vi.fn<EnterpriseEvidenceRepository['getSourceRevision']>(
      async () => evidenceSource,
    ),
    getSourceControl: vi.fn<EnterpriseEvidenceRepository['getSourceControl']>(async () => control),
    getSourceState: vi.fn<EnterpriseEvidenceRepository['getSourceState']>(
      async () => evidenceAvailable,
    ),
    getRightsRevision: vi.fn<EnterpriseEvidenceRepository['getRightsRevision']>(
      async () => evidenceRights,
    ),
    saveSourceRevision: vi.fn<EnterpriseEvidenceRepository['saveSourceRevision']>(async () => true),
    saveSourceState: vi.fn<EnterpriseEvidenceRepository['saveSourceState']>(async () => true),
    saveRightsRevision: vi.fn<EnterpriseEvidenceRepository['saveRightsRevision']>(async () => true),
    insertSource: vi.fn<EnterpriseEvidenceRepository['insertSource']>(),
    insertCapture: vi.fn<EnterpriseEvidenceRepository['insertCapture']>(),
    insertEvidence: vi.fn<EnterpriseEvidenceRepository['insertEvidence']>(),
  }
  const tx: EnterpriseEvidenceWriteContext = {
    evidence: repo as unknown as EnterpriseEvidenceRepository,
    evidenceAccess: { requireEvidenceWrite: vi.fn(async () => actor) },
  }
  const run = vi.fn()
  const uow: EnterpriseEvidenceUnitOfWork = {
    run: async (work) => {
      run()
      return work(tx)
    },
  }
  let nextId = 7880
  const deps = {
    uow,
    clock: { now: () => EVIDENCE_TIME },
    ids: { next: () => evidenceId(nextId++) },
    hasher: {
      sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
    },
  }
  const reviseInput = {
    sourceId: evidenceSource.entityId,
    expected: { revisionId: evidenceSource.id, generation: 1 },
    fields: evidenceSource,
    correction: {
      expected: { revisionId: evidenceAvailable.id, generation: 1 },
      reasonCode: 'COVERAGE_CORRECTED',
    },
  }
  const revise = () =>
    new ReviseEnterpriseEvidence(deps).execute(actor, evidenceContext, reviseInput, tx)
  const state = () =>
    new ChangeEnterpriseEvidenceState(deps).execute(
      actor,
      evidenceContext,
      evidenceSource.id,
      { state: 'withdrawn', reasonCode: 'COVERAGE_WITHDRAWN' },
      { revisionId: evidenceAvailable.id, generation: 1 },
      tx,
    )
  const review = () =>
    new ReviewEnterpriseSourceRights(deps).execute(
      actor,
      evidenceContext,
      evidenceSource.id,
      evidenceRights,
      { revisionId: evidenceRights.id, generation: 1 },
      tx,
    )
  return { actor, repo, control, tx, deps, run, reviseInput, revise, state, review }
}
describe('E02 원천 정정·상태·권리 명령의 CAS 및 끊긴 참조 경계', () => {
  it.each(['identity', 'revision', 'control', 'state'] as const)(
    '정정에서 이전 %s 누락은 새 source·상태 쓰기를 시작하지 않는다',
    async (missing) => {
      const f = setup()
      if (missing === 'identity') f.repo.getSource.mockResolvedValue(null)
      if (missing === 'revision') f.repo.getSourceRevision.mockResolvedValue(null)
      if (missing === 'control') f.repo.getSourceControl.mockResolvedValue(null)
      if (missing === 'state') f.repo.getSourceState.mockResolvedValue(null)
      await expect(f.revise()).rejects.toMatchObject({
        code: missing === 'identity' ? 'NOT_FOUND' : 'INTEGRITY_VIOLATION',
      })
      expect(f.repo.saveSourceRevision).not.toHaveBeenCalled()
      expect(f.repo.saveSourceState).not.toHaveBeenCalled()
      expect(f.run).not.toHaveBeenCalled()
    },
  )
  it.each(['no_correction', 'kind', 'reason'] as const)(
    '정정의 %s 입력 오류는 현재 head를 저장하지 않는다',
    async (invalid) => {
      const f = setup()
      const input =
        invalid === 'no_correction'
          ? { ...f.reviseInput, correction: null }
          : invalid === 'kind'
            ? {
                ...f.reviseInput,
                fields: { ...evidenceSource, sourceKind: 'labor_record' as const },
              }
            : {
                ...f.reviseInput,
                correction: { ...f.reviseInput.correction, reasonCode: 'unreviewed' },
              }
      await expect(
        new ReviseEnterpriseEvidence(f.deps).execute(f.actor, evidenceContext, input, f.tx),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
      expect(f.repo.saveSourceRevision).not.toHaveBeenCalled()
    },
  )
  it.each(['generation', 'revision'] as const)(
    '정정 상태 head의 %s 불일치는 현재 source를 바꾸지 않는다',
    async (mismatch) => {
      const f = setup()
      f.repo.getSourceControl.mockResolvedValue(
        mismatch === 'generation'
          ? { ...f.control, stateGeneration: 2 }
          : { ...f.control, currentStateRevisionId: evidenceId(7999) },
      )
      await expect(f.revise()).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
      expect(f.repo.saveSourceRevision).not.toHaveBeenCalled()
    },
  )
  it.each(['source', 'state'] as const)(
    '사전 확인 뒤 %s CAS 패배는 성공을 반환하지 않는다',
    async (lost) => {
      const f = setup()
      if (lost === 'source') f.repo.saveSourceRevision.mockResolvedValue(false)
      else f.repo.saveSourceState.mockResolvedValue(false)
      await expect(f.revise()).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
      expect(f.repo.saveSourceRevision).toHaveBeenCalledOnce()
      if (lost === 'source') expect(f.repo.saveSourceState).not.toHaveBeenCalled()
    },
  )
  it.each(['control', 'previous_state'] as const)(
    '상태 변경의 %s 누락은 새 상태를 쓰지 않는다',
    async (missing) => {
      const f = setup()
      if (missing === 'control') f.repo.getSourceControl.mockResolvedValue(null)
      else f.repo.getSourceState.mockResolvedValue(null)
      await expect(f.state()).rejects.toMatchObject({
        code: missing === 'control' ? 'NOT_FOUND' : 'INTEGRITY_VIOLATION',
      })
      expect(f.repo.saveSourceState).not.toHaveBeenCalled()
    },
  )
  it.each(['none', 'missing', 'denied'] as const)(
    'available 복원에서 read 권리가 %s이면 확인을 요구한다',
    async (rights) => {
      const f = setup()
      if (rights === 'none')
        f.repo.getSourceControl.mockResolvedValue({ ...f.control, currentRightsRevisionId: null })
      if (rights === 'missing') f.repo.getRightsRevision.mockResolvedValue(null)
      if (rights === 'denied')
        f.repo.getRightsRevision.mockResolvedValue({
          ...evidenceRights,
          permissions: { ...evidenceRights.permissions, read: 'denied' },
        })
      await expect(
        new ChangeEnterpriseEvidenceState(f.deps).execute(
          f.actor,
          evidenceContext,
          evidenceSource.id,
          { state: 'available', reasonCode: 'COVERAGE_REOPEN' },
          { revisionId: evidenceAvailable.id, generation: 1 },
          f.tx,
        ),
      ).rejects.toMatchObject({ code: 'VALIDATION_REQUIRED' })
      expect(f.repo.saveSourceState).not.toHaveBeenCalled()
    },
  )
  it('superseded 재개와 상태 CAS 패배는 새 채택 가능 상태를 만들지 않는다', async () => {
    const f = setup()
    f.repo.getSourceControl.mockResolvedValue({ ...f.control, state: 'superseded' })
    await expect(
      new ChangeEnterpriseEvidenceState(f.deps).execute(
        f.actor,
        evidenceContext,
        evidenceSource.id,
        { state: 'available', reasonCode: 'COVERAGE_REOPEN' },
        { revisionId: evidenceAvailable.id, generation: 1 },
        f.tx,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    f.repo.getSourceControl.mockResolvedValue(f.control)
    f.repo.saveSourceState.mockResolvedValue(false)
    await expect(f.state()).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
  })
  it.each([
    { state: 'superseded', reasonCode: 'COVERAGE_REOPEN' },
    { state: 'withdrawn', reasonCode: 'unspecified' },
  ] as const)('상태 enum·reasonCode 위조는 control 조회 이전에 거부한다: %j', async (input) => {
    const f = setup()
    await expect(
      new ChangeEnterpriseEvidenceState(f.deps).execute(
        f.actor,
        evidenceContext,
        evidenceSource.id,
        input as never,
        { revisionId: evidenceAvailable.id, generation: 1 },
        f.tx,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(f.repo.getSourceControl).not.toHaveBeenCalled()
  })
  it.each([
    { revisionId: null, generation: -1 },
    { revisionId: evidenceAvailable.id, generation: 0 },
    { revisionId: null, generation: 1 },
  ])('모순 head는 source 조회 이전에 거부한다: %j', async (expected) => {
    const f = setup()
    await expect(
      new ChangeEnterpriseEvidenceState(f.deps).execute(
        f.actor,
        evidenceContext,
        evidenceSource.id,
        { state: 'withdrawn', reasonCode: 'COVERAGE_WITHDRAWN' },
        expected,
        f.tx,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(f.repo.getSourceControl).not.toHaveBeenCalled()
  })
  it.each(['source', 'control', 'prior'] as const)(
    '권리 검토에서 %s가 없으면 새 허락을 저장하지 않는다',
    async (missing) => {
      const f = setup()
      if (missing === 'source') f.repo.getSourceRevision.mockResolvedValue(null)
      if (missing === 'control') f.repo.getSourceControl.mockResolvedValue(null)
      if (missing === 'prior') f.repo.getRightsRevision.mockResolvedValue(null)
      await expect(f.review()).rejects.toMatchObject({
        code: missing === 'prior' ? 'INTEGRITY_VIOLATION' : 'NOT_FOUND',
      })
      expect(f.repo.saveRightsRevision).not.toHaveBeenCalled()
    },
  )
  it.each(['generation', 'revision', 'cas'] as const)(
    '권리 검토의 %s 충돌은 성공 허락을 반환하지 않는다',
    async (mismatch) => {
      const f = setup()
      if (mismatch === 'generation')
        f.repo.getSourceControl.mockResolvedValue({ ...f.control, rightsGeneration: 2 })
      if (mismatch === 'revision')
        f.repo.getSourceControl.mockResolvedValue({
          ...f.control,
          currentRightsRevisionId: evidenceId(7999),
        })
      if (mismatch === 'cas') f.repo.saveRightsRevision.mockResolvedValue(false)
      await expect(f.review()).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
      if (mismatch !== 'cas') expect(f.repo.saveRightsRevision).not.toHaveBeenCalled()
    },
  )
  it('캡처 대상 control 누락은 바이트와 근거 쓰기를 시작하지 않는다', async () => {
    const f = setup()
    f.repo.getSourceControl.mockResolvedValue(null)
    await expect(
      new RecordEnterpriseEvidence(f.deps).execute(
        f.actor,
        evidenceContext,
        {
          sourceRevisionId: evidenceSource.id,
          rightsRevisionId: evidenceRights.id,
          capture: evidenceCapture.capture,
          storage: evidenceCapture.storage,
          fields: { ...evidenceRevision, syntheticDependency: true },
        },
        null,
        f.tx,
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(f.repo.insertCapture).not.toHaveBeenCalled()
  })
})
