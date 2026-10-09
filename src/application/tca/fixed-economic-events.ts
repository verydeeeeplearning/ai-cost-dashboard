import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import {
  billingEconomicEventIdentity,
  type BillingEconomicEventInput,
} from '@/domain/tca/source-event-identity'
import { stableProjectionEventUuid } from './build-legacy-plan-projection'

/** 과거 원장 ID는 다시 쓰지 않는다. 새 표현의 서버 저장 전에 고정 참조/명시 alias를 해석한다. */
export async function resolveBillingEconomicEvent(
  input: BillingEconomicEventInput,
  hasher: Hasher,
) {
  const identity = billingEconomicEventIdentity(input)
  const economicEventId =
    identity.kind === 'fixed_cost_line'
      ? identity.declaredEvent
      : stableProjectionEventUuid(await hasher.sha256Hex(canonicalJson(identity)))
  return { economicEventId, identity }
}
