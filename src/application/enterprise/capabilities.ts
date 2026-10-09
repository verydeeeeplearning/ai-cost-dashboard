import { PlatformError } from '@/application/platform/platform-errors'

export const ENTERPRISE_FEATURES = [
  'services',
  'decisions',
  'decision_evaluations',
  'resources',
  'commercial_contracts',
  'portfolios',
  'measurements',
  'values',
  'revenue',
  'tca',
  'operations',
  'workload_mappings',
  'billing_scope',
  'provider_offerings',
] as const
export type EnterpriseFeature = (typeof ENTERPRISE_FEATURES)[number]
export type EnterpriseCapabilities = Readonly<Record<EnterpriseFeature, boolean>>

/** reader는 이 설정과 독립적이다. 새 저장은 실제 지원하는 자료군만 명시적으로 활성화한다. */
export function enterpriseCapabilities(
  enabled: Partial<EnterpriseCapabilities> = {},
): EnterpriseCapabilities {
  return Object.freeze(
    Object.fromEntries(
      ENTERPRISE_FEATURES.map((feature) => [feature, enabled[feature] === true]),
    ) as Record<EnterpriseFeature, boolean>,
  )
}

export function assertEnterpriseWriterEnabled(
  capabilities: EnterpriseCapabilities,
  feature: EnterpriseFeature,
): void {
  if (capabilities[feature] !== true) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
}
