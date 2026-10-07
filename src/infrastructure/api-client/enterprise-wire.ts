import type { Money } from '@/domain/value-objects/money'
import type { Decimal } from '@/domain/value-objects/decimal'
/** 서버 직렬화의 타입 변환만 정의한다. 제품 DTO 필드를 복제하지 않는다. */
export type EnterpriseWire<T> = T extends Money
  ? { readonly amount: string; readonly currency: T['currency'] }
  : T extends Decimal
    ? string
    : T extends readonly (infer Item)[]
      ? readonly EnterpriseWire<Item>[]
      : T extends object
        ? { readonly [K in keyof T]: EnterpriseWire<T[K]> }
        : T

import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import { enterpriseId } from './enterprise-path'
export function enterpriseServerPath(scope: EnterpriseScopeDto, segment: string): string {
  if (
    !['demo', 'customer'].includes(scope.dataMode) ||
    !/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/.test(segment)
  )
    throw new TypeError('유효한 서버 조회 범위가 필요합니다.')
  return `/api/organizations/${enterpriseId(scope.organizationId)}/enterprise/${segment}`
}
