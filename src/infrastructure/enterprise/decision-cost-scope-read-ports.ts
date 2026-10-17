import 'server-only'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { Hasher } from '@/application/ports/hasher'
import { ReadDecisionCostScopeBinding } from '@/application/enterprise/use-cases/read-decision-cost-scope-binding'
import { decisionCostScopeBindingCodec } from '@/infrastructure/persistence/decision-cost-scope-binding-schema'
import { syntheticCompanySettingsCodec } from '@/infrastructure/persistence/synthetic-company-settings-schema'
export function createDecisionCostScopeReadPorts(ports: EnterpriseReadPorts, hasher: Hasher) {
  return new ReadDecisionCostScopeBinding(ports, {
    hasher,
    codec: decisionCostScopeBindingCodec,
    settingsCodec: syntheticCompanySettingsCodec,
  })
}
