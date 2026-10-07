import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ReviseEnterpriseEvidence } from '@/application/enterprise/use-cases/revise-evidence'
import { ChangeEnterpriseEvidenceState } from '@/application/enterprise/use-cases/change-evidence-state'
import { ReadEnterpriseEvidenceState } from '@/application/enterprise/use-cases/read-evidence-state'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { createEnterpriseEvidenceFlow } from '../../../support/enterprise-evidence-flow'
import { evidenceRights, evidenceId } from '../../../support/enterprise-evidence'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../../support/platform-db'
describe('격리 DB의 근거 명령과 고정 조회', () => {
  let f: Awaited<ReturnType<typeof createEnterpriseEvidenceFlow>>
  beforeEach(async () => {
    f = await createEnterpriseEvidenceFlow()
    await f.seed()
  })
  afterEach(async () => f.database.close())
  const reader = () =>
    new ReadEnterpriseEvidenceState({
      readUow: f.readUow,
      currentAccess: f.currentAccess,
      clock: f.deps.clock,
    })
  it('정정은 과거 고정 binding과 500만 원 예시 결과를 보존하고 이전 근거 신규 채택을 막는다', async () => {
    const before = await reader().execute(f.actor, f.scope, f.query)
    const storedResult = {
      amount: '5000000',
      evidenceRevisionId: f.evidence.id,
      payloadHash: before.fixed.evidence.payloadHash,
    }
    const result = await new ReviseEnterpriseEvidence(f.deps).execute(f.actor, f.context, {
      sourceId: f.source.entityId,
      expected: { revisionId: f.source.id, generation: 1 },
      fields: { ...f.source, publisher: '합성 정정 출처' },
      correction: {
        expected: { revisionId: f.state.id, generation: 1 },
        reasonCode: 'FIXTURE_CORRECTED',
      },
    })
    const after = await reader().execute(f.actor, f.scope, f.query)
    expect(after.fixed).toEqual(before.fixed)
    expect(after.current).toMatchObject({
      state: 'superseded',
      replacementRevisionId: result.source.id,
      newAdoptionAllowed: false,
    })
    expect(storedResult).toEqual({
      amount: '5000000',
      evidenceRevisionId: f.evidence.id,
      payloadHash: before.fixed.evidence.payloadHash,
    })
    expect(
      await f.readUow.readSnapshot((tx) =>
        tx.evidence.getSourceControl(f.context, result.source.id),
      ),
    ).toMatchObject({ state: 'unconfirmed', currentRightsRevisionId: null })
  })
  it('철회·현재 권리 회수 뒤 원문 다운로드 제한과 고정 결과 조회를 구분한다', async () => {
    await new ChangeEnterpriseEvidenceState(f.deps).execute(
      f.actor,
      f.context,
      f.source.id,
      { state: 'withdrawn', reasonCode: 'FIXTURE_WITHDRAWN' },
      { revisionId: f.state.id, generation: 1 },
    )
    const fixed = await reader().execute(f.actor, f.scope, f.query)
    expect(fixed.current).toMatchObject({ state: 'withdrawn', newAdoptionAllowed: false })
    await new ReviewEnterpriseSourceRights(f.deps).execute(
      f.actor,
      f.context,
      f.source.id,
      {
        ...evidenceRights,
        permissions: { ...evidenceRights.permissions, read: 'denied', store: 'denied' },
      },
      { revisionId: evidenceRights.id, generation: 1 },
    )
    expect((await reader().execute(f.actor, f.scope, f.query)).current.reproduction).toBe(
      'restricted',
    )
    await expect(
      f.uow.run((tx) => tx.evidence.readCaptureBytes(f.context, f.capture.id, f.deps.clock.now())),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
  })
  it('쓰기 transaction 후 실패하면 source head·상태·개정이 함께 롤백된다', async () => {
    await expect(
      f.uow.run(async (tx) => {
        await new ReviseEnterpriseEvidence(f.deps).execute(
          f.actor,
          f.context,
          {
            sourceId: f.source.entityId,
            expected: { revisionId: f.source.id, generation: 1 },
            fields: f.source,
            correction: {
              expected: { revisionId: f.state.id, generation: 1 },
              reasonCode: 'FIXTURE_CORRECTED',
            },
          },
          tx,
        )
        throw new Error('원자성 시험 중단')
      }),
    ).rejects.toThrow('원자성 시험 중단')
    expect(
      (
        await f.database.client.query<{ generation: number }>(
          'select generation from enterprise_evidence_sources',
        )
      ).rows[0]?.generation,
    ).toBe(1)
    expect(
      (await f.database.client.query('select id from enterprise_evidence_source_revisions')).rows,
    ).toHaveLength(1)
    expect((await reader().execute(f.actor, f.scope, f.query)).current.state).toBe('available')
  })
  it('head 충돌·다른 조직·현재 역할 회수는 내부 자료를 반환하지 않는다', async () => {
    await expect(
      new ChangeEnterpriseEvidenceState(f.deps).execute(
        f.actor,
        f.context,
        f.source.id,
        { state: 'withdrawn', reasonCode: 'FIXTURE_WITHDRAWN' },
        { revisionId: evidenceId(9999), generation: 1 },
      ),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    await expect(
      reader().execute(
        f.actor,
        { ...f.scope, organizationId: SECOND_ORG_ID },
        { ...f.query, ref: { ...f.query.ref, organizationId: SECOND_ORG_ID } },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    await expect(
      new ChangeEnterpriseEvidenceState(f.deps).execute(
        f.actor,
        f.context,
        f.source.id,
        { state: 'withdrawn', reasonCode: 'FIXTURE_WITHDRAWN' },
        { revisionId: f.state.id, generation: 1 },
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
