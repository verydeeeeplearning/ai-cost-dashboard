import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterprisePeriod,
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  type EnterprisePeriod,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import type { CostLineRevision } from './cost-line'

export const ECONOMIC_EVENT_IDENTITY_POLICY = 'mapped-economic-event/1' as const
export interface BillingEconomicEventInput {
  readonly scope: EnterpriseScope
  readonly serviceId: string
  readonly provider: string
  readonly externalAccountId: string
  readonly period: EnterprisePeriod
  readonly component: 'charge' | 'tax' | 'credit' | 'refund'
  readonly mappedEconomicEventId: string
  readonly planLines: readonly CostLineRevision[]
}
export interface EconomicEventIdentity {
  readonly policyVersion: typeof ECONOMIC_EVENT_IDENTITY_POLICY
  readonly kind: 'fixed_cost_line' | 'declared_billing_alias'
  readonly organizationId: string
  readonly dataMode: EnterpriseScope['dataMode']
  readonly serviceId: string
  readonly provider: string
  readonly externalAccountId: string
  readonly period: EnterprisePeriod
  readonly component: BillingEconomicEventInput['component']
  readonly declaredEvent: string
  readonly references: readonly { readonly id: string; readonly payloadHash: string }[]
}
function text(value: string, field: string) {
  if (value.length === 0 || value.length > 200 || value !== value.trim())
    throw new InvalidInputError(field, '경제 사건 식별자는 명시한 원천 범위와 함께 기록한다.')
}
/** 금액·원문 유사성을 사용하지 않는다. UUID는 현재 선택한 고정 행을 가리켜야 한다. */
export function billingEconomicEventIdentity(
  input: BillingEconomicEventInput,
): EconomicEventIdentity {
  assertEnterpriseScope(input.scope)
  assertEnterpriseUuid(input.serviceId, 'serviceId')
  assertEnterprisePeriod(input.period)
  text(input.provider, 'provider')
  text(input.externalAccountId, 'externalAccountId')
  text(input.mappedEconomicEventId, 'mappedEconomicEventId')
  if (!['charge', 'tax', 'credit', 'refund'].includes(input.component))
    throw new InvalidInputError('component', '청구 성분을 구분해야 한다.')
  let fixedReference = true
  try {
    assertEnterpriseUuid(input.mappedEconomicEventId)
  } catch {
    fixedReference = false
  }
  const references: { id: string; payloadHash: string }[] = []
  if (fixedReference) {
    const matches = input.planLines.filter(
      (line) => line.economicEventId.toLowerCase() === input.mappedEconomicEventId.toLowerCase(),
    )
    if (matches.length === 0)
      throw new InvalidInputError('mappedEconomicEventId', '선택한 고정 원장에 해당 사건이 없다.')
    for (const line of matches) {
      assertSameEnterpriseScope(input.scope, line)
      if (
        line.chargeType !== input.component ||
        Date.parse(line.servicePeriod.start) !== Date.parse(input.period.start) ||
        Date.parse(line.servicePeriod.end) !== Date.parse(input.period.end) ||
        line.servicePeriod.timeZone !== input.period.timeZone
      )
        throw new InvalidInputError('mappedEconomicEventId', '고정 사건의 기간·청구 성분이 다르다.')
      assertEnterpriseUuid(line.id, 'lineRevisionId')
      if (!/^[a-f0-9]{64}$/.test(line.payloadHash))
        throw new InvalidInputError('payloadHash', '고정 행의 해시가 필요하다.')
      references.push({ id: line.id.toLowerCase(), payloadHash: line.payloadHash })
    }
    if (new Set(references.map((ref) => ref.id)).size !== references.length)
      throw new InvalidInputError('lineRevisionId', '고정 행을 중복 참조할 수 없다.')
    references.sort((a, b) => a.id.localeCompare(b.id))
  }
  return {
    policyVersion: ECONOMIC_EVENT_IDENTITY_POLICY,
    kind: fixedReference ? 'fixed_cost_line' : 'declared_billing_alias',
    organizationId: input.scope.organizationId.toLowerCase(),
    dataMode: input.scope.dataMode,
    serviceId: input.serviceId.toLowerCase(),
    provider: input.provider,
    externalAccountId: input.externalAccountId,
    period: {
      start: new Date(input.period.start).toISOString(),
      end: new Date(input.period.end).toISOString(),
      timeZone: input.period.timeZone,
    },
    component: input.component,
    declaredEvent: fixedReference
      ? input.mappedEconomicEventId.toLowerCase()
      : input.mappedEconomicEventId,
    references,
  }
}
