import { describe, expect, it } from 'vitest'
import {
  assertPublishable,
  planWithdrawal,
  type PublicationCheck,
  type WithdrawalCheck,
} from '@/domain/platform/publication/release-pointer'

const codeOf = (action: () => unknown) => {
  try {
    action()
    return null
  } catch (error) {
    return (error as { code: string }).code
  }
}

describe('발행 규칙', () => {
  const check = (overrides: Partial<PublicationCheck> = {}): PublicationCheck => ({
    status: 'approved',
    approvalMatchesRevision: true,
    approverStillAuthorized: true,
    currentHeadReleaseId: 'release-1',
    expectedCurrentReleaseId: 'release-1',
    editBaseReleaseId: 'release-1',
    ...overrides,
  })

  it('승인한 현재 개정이고, 요청이 기대한 현재 버전과 편집 기반이 같은 범위의 현재 버전이면 발행한다', () => {
    // Act and Assert
    expect(codeOf(() => assertPublishable(check()))).toBeNull()
    expect(
      codeOf(() =>
        assertPublishable(
          check({
            currentHeadReleaseId: null,
            expectedCurrentReleaseId: null,
            editBaseReleaseId: null,
          }),
        ),
      ),
    ).toBeNull()
  })

  it('다른 발행이 먼저 현재 버전을 바꿨으면 새 기반으로 다시 검토하도록 BASE_RELEASE_CHANGED로 거부한다', () => {
    // Act and Assert
    expect(codeOf(() => assertPublishable(check({ currentHeadReleaseId: 'release-2' })))).toBe(
      'BASE_RELEASE_CHANGED',
    )
    expect(codeOf(() => assertPublishable(check({ editBaseReleaseId: 'release-0' })))).toBe(
      'BASE_RELEASE_CHANGED',
    )
  })

  it('승인하지 않았거나, 승인이 현재 개정과 다르거나, 승인자의 권한이 회수되었으면 발행하지 않는다', () => {
    // Act and Assert
    expect(codeOf(() => assertPublishable(check({ status: 'in_review' })))).toBe(
      'INVALID_CHANGE_SET_TRANSITION',
    )
    expect(codeOf(() => assertPublishable(check({ approvalMatchesRevision: false })))).toBe(
      'REVISION_CONFLICT',
    )
    expect(codeOf(() => assertPublishable(check({ approverStillAuthorized: false })))).toBe(
      'APPROVAL_REVOKED',
    )
  })
})

describe('철회 규칙', () => {
  const check = (overrides: Partial<WithdrawalCheck> = {}): WithdrawalCheck => ({
    releaseId: 'release-2',
    replacementReleaseId: 'release-1',
    currentHeadReleaseId: 'release-2',
    alreadyWithdrawn: false,
    replacementExists: true,
    replacementWithdrawn: false,
    ...overrides,
  })

  it('현재 버전을 철회하면 현재 포인터를 대체 버전으로 옮기고, 다른 버전은 포인터를 바꾸지 않는다', () => {
    // Act and Assert
    expect(planWithdrawal(check())).toEqual({ kind: 'withdraw', moveHead: true })
    expect(planWithdrawal(check({ currentHeadReleaseId: 'release-3' }))).toEqual({
      kind: 'withdraw',
      moveHead: false,
    })
  })

  it('이미 철회한 버전은 같은 결과로 보고, 기록을 다시 만들지 않는다', () => {
    // Act and Assert
    expect(planWithdrawal(check({ alreadyWithdrawn: true }))).toEqual({ kind: 'already_withdrawn' })
  })

  it('대체 버전이 없거나, 철회했거나, 철회 대상과 같으면 거부한다', () => {
    // Act and Assert
    for (const overrides of [
      { replacementExists: false },
      { replacementWithdrawn: true },
      { replacementReleaseId: 'release-2' },
    ])
      expect(codeOf(() => planWithdrawal(check(overrides)))).toBe('VALIDATION_FAILED')
  })
})
