import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ChangeSetDto } from '@/application/platform/dtos/change-sets'
import { AppendChangeSetRevision } from '@/application/platform/use-cases/publication/append-change-set-revision'
import { ApproveChangeSet } from '@/application/platform/use-cases/publication/approve-change-set'
import { CreateChangeSet } from '@/application/platform/use-cases/publication/create-change-set'
import { RejectChangeSet } from '@/application/platform/use-cases/publication/reject-change-set'
import { SubmitChangeSet } from '@/application/platform/use-cases/publication/submit-change-set'
import { ValidateChangeSet } from '@/application/platform/use-cases/publication/validate-change-set'
import type { Actor } from '@/domain/platform/access/authorize'
import { warningKeyOf } from '@/domain/platform/publication/change-set'
import {
  changeSetContext,
  createChangeSetFixture,
  EDITOR,
  FakeCompiler,
  INCOMPLETE_IMPACT,
  PUBLISHER,
  type ChangeSetFixture,
} from '../../../support/change-set-fixture'
import { ORG_ID, SECOND_USER_ID } from '../../../support/platform-db'

const SECOND_PUBLISHER: Actor = { ...EDITOR, platformRoles: ['price_publisher'] }

describe('변경 세트 승인과 반려(UC09~UC10)', () => {
  let fixture: ChangeSetFixture
  let reviewed: ChangeSetDto

  beforeEach(async () => {
    fixture = await createChangeSetFixture()
    const created = await new CreateChangeSet(fixture.deps()).execute(changeSetContext(), {
      scope: { kind: 'public' },
      baseReleaseId: '2026-06-workbook',
      changes: [fixture.candidateInput(0), fixture.candidateInput(1)],
    })
    const validator = new ValidateChangeSet({
      ...fixture.deps(),
      compiler: new FakeCompiler(),
      estimator: INCOMPLETE_IMPACT,
    })
    const validated = await validator.execute(
      changeSetContext(),
      await validator.prepare(changeSetContext(), {
        changeSetId: created.id,
        expectedRevisionId: created.revision.id,
      }),
    )
    reviewed = await new SubmitChangeSet(fixture.deps()).execute(changeSetContext(), {
      changeSetId: created.id,
      expectedRevisionId: validated.revision.id,
    })
  })
  afterEach(async () => fixture.database.close())

  const approvalOf = (dto: ChangeSetDto = reviewed) => ({
    changeSetId: dto.id,
    expectedRevisionId: dto.revision.id,
    contentHash: dto.revision.contentHash,
    validationHash: dto.revision.validation!.validationHash,
    acknowledgedWarnings: dto.revision.validation!.issues.map(warningKeyOf),
    comment: '공식 가격표와 대조했다.',
  })
  const approve = (
    actor: Actor = PUBLISHER,
    request = approvalOf(),
    requireSeparateApprover = false,
  ) =>
    new ApproveChangeSet({ ...fixture.deps(), requireSeparateApprover }).execute(
      changeSetContext(actor),
      request,
    )
  const reject = (actor: Actor = PUBLISHER, reason = '근거 날짜가 오래되었다.') =>
    new RejectChangeSet(fixture.deps()).execute(changeSetContext(actor), {
      changeSetId: reviewed.id,
      expectedRevisionId: reviewed.revision.id,
      reason,
    })

  it('가격 게시 역할이 모든 경고를 확인하면, 승인 해시를 기록하고 승인 상태로 바꾼다', async () => {
    // Act
    const approved = await approve()

    // Assert
    expect(approved).toMatchObject({
      status: 'approved',
      approval: { approverId: PUBLISHER.userId },
    })
    const rows = await fixture.database.client.query<{
      content_hash: string
      validation_hash: string
      acknowledged_warnings: string[]
      comment: string
    }>(
      'select content_hash, validation_hash, acknowledged_warnings, comment from catalog_approvals',
    )
    expect(rows.rows).toEqual([
      {
        content_hash: reviewed.revision.contentHash,
        validation_hash: reviewed.revision.validation!.validationHash,
        acknowledged_warnings: [...approvalOf().acknowledgedWarnings].sort(),
        comment: '공식 가격표와 대조했다.',
      },
    ])
    const audit = await fixture.database.client.query<{ details: { revisionNumber: number } }>(
      "select details from audit_events where action='catalog.approved'",
    )
    expect(audit.rows[0]!.details).toMatchObject({ revisionNumber: 2 })
  })

  it('같은 승인 요청을 다시 보내면 승인을 새로 만들지 않고 같은 결과를 반환한다', async () => {
    // Act
    const first = await approve()
    const second = await approve()

    // Assert
    expect(second.approval).toEqual(first.approval)
    const count = await fixture.database.client.query<{ count: number }>(
      'select count(*)::int as count from catalog_approvals',
    )
    expect(count.rows[0]!.count).toBe(1)
  })

  it('가격 게시 역할이 없거나 회수되었으면 승인할 수 없다', async () => {
    // Act and Assert
    await expect(approve(EDITOR)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const revoked: Actor = { ...PUBLISHER, platformRoles: [] }
    await expect(approve(revoked)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const editorOnly: Actor = { ...EDITOR, platformRoles: ['price_publisher'] }
    await expect(approve(editorOnly)).resolves.toMatchObject({ status: 'approved' })
  })

  it('경고를 모두 확인하지 않았거나, 본 내용이 현재 개정과 다르면 승인하지 않는다', async () => {
    // Act and Assert
    await expect(
      approve(PUBLISHER, { ...approvalOf(), acknowledgedWarnings: [] }),
    ).rejects.toMatchObject({
      code: 'WARNING_ACKNOWLEDGEMENT_REQUIRED',
    })
    await expect(
      approve(PUBLISHER, { ...approvalOf(), validationHash: 'c'.repeat(64) }),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
  })

  it('작성자 분리를 선택하면 작성자의 승인을 거부하고, 다른 게시자의 승인은 허용한다', async () => {
    // Act and Assert
    await expect(approve(PUBLISHER, approvalOf(), true)).rejects.toMatchObject({
      code: 'SEPARATE_APPROVER_REQUIRED',
    })
    await expect(approve(SECOND_PUBLISHER, approvalOf(), true)).resolves.toMatchObject({
      approval: { approverId: SECOND_USER_ID },
    })
  })

  it('반려는 사유를 기록하고, 이미 반려한 변경 세트는 감사 기록을 다시 남기지 않으며, 반려 뒤에는 승인할 수 없다', async () => {
    // Act
    const rejected = await reject()
    const again = await reject()

    // Assert
    expect(rejected.status).toBe('rejected')
    expect(again.status).toBe('rejected')
    const audit = await fixture.database.client.query<{ details: object }>(
      "select details from audit_events where action='catalog.rejected'",
    )
    expect(audit.rows).toEqual([
      { details: { revisionNumber: 2, reason: '근거 날짜가 오래되었다.' } },
    ])
    await expect(approve()).rejects.toMatchObject({ code: 'INVALID_CHANGE_SET_TRANSITION' })
    await expect(reject(PUBLISHER, ' ')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })

  it('승인 뒤 새 개정을 만들면 이전 승인은 남고 새 개정의 발행에는 사용할 수 없다', async () => {
    // Arrange
    const approved = await approve()

    // Act
    const next = await new AppendChangeSetRevision(fixture.deps()).execute(changeSetContext(), {
      changeSetId: approved.id,
      expectedRevisionId: approved.revision.id,
      changes: [fixture.candidateInput(0)],
    })

    // Assert
    expect(next).toMatchObject({ status: 'draft', approval: null })
    const approvals = await fixture.database.client.query<{ change_set_revision_id: string }>(
      'select change_set_revision_id from catalog_approvals',
    )
    expect(approvals.rows).toEqual([{ change_set_revision_id: approved.revision.id }])
  })

  it('조직 계약 변경 세트는 조직 관리자가 승인하며, 가격 게시 역할만으로는 승인할 수 없다', async () => {
    // Arrange
    const created = await new CreateChangeSet(fixture.deps()).execute(changeSetContext(), {
      scope: { kind: 'organization', organizationId: ORG_ID },
      baseReleaseId: '2026-06-workbook',
      contractPolicy: 'contract_required',
      changes: [{ kind: 'remove', logicalKey: 'x', reason: '제외' }],
    })
    const outsiderPublisher: Actor = { ...PUBLISHER, memberships: [] }

    // Act and Assert
    await expect(
      new ApproveChangeSet({ ...fixture.deps(), requireSeparateApprover: false }).execute(
        changeSetContext(outsiderPublisher),
        {
          changeSetId: created.id,
          expectedRevisionId: created.revision.id,
          contentHash: created.revision.contentHash,
          validationHash: 'a'.repeat(64),
          acknowledgedWarnings: [],
        },
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})
