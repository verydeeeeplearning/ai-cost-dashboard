import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
export function enterpriseId(value: string): string {
  if (!UUID.test(value)) throw new TypeError('유효한 대상 식별자가 필요합니다.')
  return value.toLowerCase()
}
export function enterprisePath(
  scope: EnterpriseScopeDto,
  family: 'services' | 'decision-cases' | 'views/decision-cases' | 'analysis-jobs',
): string {
  if (!['demo', 'customer'].includes(scope.dataMode))
    throw new TypeError('자료 모드를 선택해야 합니다.')
  return `/api/organizations/${enterpriseId(scope.organizationId)}/enterprise/${family}`
}
export const enterpriseCancellation = (signal: AbortSignal | undefined) =>
  signal === undefined ? {} : { signal }
