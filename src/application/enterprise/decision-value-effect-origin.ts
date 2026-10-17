import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertEnterpriseScope, type EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionValueEffectOrigin } from '@/domain/enterprise/decision-value-attribution'
export async function decisionValueEffectOrigin(
  scope: EnterpriseScope,
  events: readonly string[],
  kind: DecisionValueEffectOrigin['kind'],
  hasher: Hasher,
): Promise<DecisionValueEffectOrigin> {
  assertEnterpriseScope(scope)
  if (
    events.length === 0 ||
    events.length > 10000 ||
    events.some((event) => !event.trim() || event.length > 200)
  )
    throw new PlatformError('VALIDATION_REQUIRED', 'VALUE_ECONOMIC_EVENT_MISSING')
  const fixedEvents = [...new Set(events)].sort()
  const h = await hasher.sha256Hex(
    canonicalJson({
      policyVersion: 'decision-value-economic-source/1',
      organizationId: scope.organizationId.toLowerCase(),
      dataMode: scope.dataMode,
      events: fixedEvents,
    }),
  )
  return {
    sourceEntityId: `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`,
    economicEventId: `events:${h}`,
    kind,
  }
}
