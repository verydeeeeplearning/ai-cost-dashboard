import type { SyntheticDecisionMonitorFeed } from '@/application/enterprise/ports/decision-monitor-registration'
import type { DecisionMonitorSpecification } from '@/application/enterprise/dtos/decision-monitor-samples'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { PlatformError } from '@/application/platform/platform-errors'
import { decisionMonitorSchema } from '@/infrastructure/persistence/decision-monitor-schema'
/** 서버가 배포한 버전 고정 운영 설정만 사용합니다. 첫 comparison이나 latest 자료에서 cohort를 고르지 않습니다. */
export class FixedSyntheticDecisionMonitorFeed implements SyntheticDecisionMonitorFeed {
  private readonly entries: readonly {
    feedId: string
    specifications: readonly DecisionMonitorSpecification[]
  }[]
  constructor(
    entries: readonly { feedId: string; specifications: readonly DecisionMonitorSpecification[] }[],
  ) {
    this.entries = structuredClone(entries)
    const fixedPolicies = new Set<string>()
    for (const entry of this.entries)
      for (const specification of entry.specifications) {
        const key = `${specification.organizationId}:${specification.dataMode}:${specification.conditionRevisionId}:${specification.policy.payloadHash}`
        if (fixedPolicies.has(key)) throw new PlatformError('INTEGRITY_VIOLATION')
        fixedPolicies.add(key)
        if (
          !decisionMonitorSchema.safeParse(specification).success ||
          specification.dataMode !== 'demo'
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
      }
  }
  async get(scope: EnterpriseScope, feedId: string) {
    const candidates = this.entries
      .filter((e) => e.feedId === feedId)
      .flatMap((e) => e.specifications)
      .filter((s) => s.organizationId === scope.organizationId && s.dataMode === scope.dataMode)
    if (!candidates.length) throw new PlatformError('NOT_FOUND')
    return structuredClone(candidates)
  }
}
