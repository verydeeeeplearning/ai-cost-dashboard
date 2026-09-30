import { PlatformDomainError } from '@/domain/platform/platform-error'
import type { ChangeSetStatus } from './change-set'

/** 발행에 필요한 변경 세트·승인·현재 포인터 정보다. */
export interface PublicationCheck {
  readonly status: ChangeSetStatus
  /** 현재 개정의 승인이 있고, 승인한 내용·검증 해시가 개정과 같은지다. */
  readonly approvalMatchesRevision: boolean
  /** 승인자가 발행 시점에도 발행 권한을 가지고 있는지다. */
  readonly approverStillAuthorized: boolean
  /** 같은 범위의 현재 버전이다. 조직 계약을 처음 발행하면 null이다. */
  readonly currentHeadReleaseId: string | null
  readonly expectedCurrentReleaseId: string | null
  /**
   * 변경 세트가 편집 기반으로 사용한 같은 범위의 버전이다. 공개는 기반 버전, 조직은 이어받은 계약 버전(없으면 null)
   * 이다.
   */
  readonly editBaseReleaseId: string | null
}

/**
 * 발행할 수 있는지 확인한다. 승인한 현재 개정이어야 하고, 승인자의 권한이 유지되어야 하며, 요청이 기대한 현재 버전과
 * 편집 기반이 모두 같은 범위의 현재 버전과 같아야 한다. 다른 발행이 먼저 현재 버전을 바꿨으면, 새 기반으로 다시
 * 검토해야 하므로 BASE_RELEASE_CHANGED다.
 */
export function assertPublishable(check: PublicationCheck): void {
  if (check.status !== 'approved')
    throw new PlatformDomainError(
      'INVALID_CHANGE_SET_TRANSITION',
      '승인한 변경 세트만 발행할 수 있다.',
    )
  if (!check.approvalMatchesRevision)
    throw new PlatformDomainError('REVISION_CONFLICT', '승인한 내용이 현재 개정과 다르다.')
  if (!check.approverStillAuthorized)
    throw new PlatformDomainError(
      'APPROVAL_REVOKED',
      '승인자의 발행 권한이 회수되었다. 현재 권한이 있는 사용자가 다시 승인해야 한다.',
    )
  if (
    check.currentHeadReleaseId !== check.expectedCurrentReleaseId ||
    check.currentHeadReleaseId !== check.editBaseReleaseId
  )
    throw new PlatformDomainError(
      'BASE_RELEASE_CHANGED',
      '다른 발행이 먼저 현재 가격 버전을 바꿨다. 새 버전을 기반으로 다시 검토한다.',
    )
}

/** 철회에 필요한 대상·대체 버전과 현재 포인터 정보다. 두 버전은 같은 범위에서 찾는다. */
export interface WithdrawalCheck {
  readonly releaseId: string
  readonly replacementReleaseId: string
  readonly currentHeadReleaseId: string | null
  readonly alreadyWithdrawn: boolean
  readonly replacementExists: boolean
  readonly replacementWithdrawn: boolean
}

export type WithdrawalPlan =
  { readonly kind: 'withdraw'; readonly moveHead: boolean } | { readonly kind: 'already_withdrawn' }

/**
 * 철회 계획을 정한다. 이미 철회한 버전은 같은 결과로 본다. 대체 버전은 같은 범위의 철회하지 않은 다른 버전이어야
 * 하고, 철회 대상이 현재 버전이면 현재 포인터를 대체 버전으로 옮긴다. 철회한 버전은 과거 결과 조회에 남는다.
 */
export function planWithdrawal(check: WithdrawalCheck): WithdrawalPlan {
  if (check.alreadyWithdrawn) return { kind: 'already_withdrawn' }
  if (
    !check.replacementExists ||
    check.replacementWithdrawn ||
    check.replacementReleaseId === check.releaseId
  )
    throw new PlatformDomainError(
      'VALIDATION_FAILED',
      '같은 범위에서 철회하지 않은 다른 버전을 대체 버전으로 선택한다.',
    )
  return { kind: 'withdraw', moveHead: check.currentHeadReleaseId === check.releaseId }
}
