import { PlatformDomainError } from '@/domain/platform/platform-error'

/** 결정 D6의 조직, 사용자, 개정본 단위 한도다. */
export const QUOTA_LIMITS = Object.freeze({
  projectsPerOrganization: 50,
  scenariosPerProject: 100,
  revisionsPerScenario: 500,
  revisionsPerOrganization: 2_000,
  storageBytesPerOrganization: 50 * 1024 * 1024,
  revisionsPerUser24Hours: 200,
  activeLinksPerRevision: 20,
  pendingInvitationsPerOrganization: 50,
})

export type QuotaName = keyof typeof QUOTA_LIMITS

/** 한도 위반 정보를 반환한다. 사용량과 증가량은 호출자가 같은 트랜잭션에서 확인한다. */
export function quotaViolation(
  quota: QuotaName,
  used: number,
  increment: number,
): { readonly quota: QuotaName; readonly limit: number } | null {
  if (
    !Number.isSafeInteger(used) ||
    used < 0 ||
    !Number.isSafeInteger(increment) ||
    increment < 0
  ) {
    throw new PlatformDomainError('VALIDATION_FAILED', '사용량은 음수가 아닌 정수여야 한다.')
  }
  const limit = QUOTA_LIMITS[quota]
  return used + increment > limit ? { quota, limit } : null
}
