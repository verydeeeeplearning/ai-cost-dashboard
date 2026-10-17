import 'server-only'
import type { PlatformDatabase } from './repositories/platform-database'
import { DrizzleEnterpriseObservationUnitOfWork } from './enterprise-observation-unit-of-work'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import type { SyntheticDecisionApplicationCoverageFeed } from '@/application/enterprise/ports/decision-application-coverages'
import type { EnterpriseDecisionApiDependencies } from '@/infrastructure/http/routes/enterprise-decisions-api'
import type { EnterpriseObservationApiDependencies } from '@/infrastructure/http/routes/enterprise-observations-api'
import { createDecisionFollowupServices } from '@/infrastructure/enterprise/decision-followup-services'
import { PlatformError } from '@/application/platform/platform-errors'

/** 기존 관측 transaction에 적용 범위·후속 비교 포트를 연결합니다. */
export function createPresentationFollowupDependencies(
  database: PlatformDatabase,
  decisions: EnterpriseDecisionApiDependencies,
  observations: EnterpriseObservationApiDependencies,
  coverageFeed: SyntheticDecisionApplicationCoverageFeed,
) {
  if (!observations.idempotency) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  const dependencies = {
    hasher: decisions.hasher,
    ids: decisions.ids,
    capabilities: decisions.capabilities,
    decisions: new EnterpriseDecisions(decisions),
    coverageFeed,
  }
  const unitOfWork = new DrizzleEnterpriseObservationUnitOfWork(database, dependencies)
  return {
    ...observations,
    unitOfWork,
    idempotency: { ...observations.idempotency, unitOfWork },
    services: createDecisionFollowupServices(unitOfWork, {
      ...dependencies,
      ...(observations.requestNow ? { requestNow: observations.requestNow } : {}),
    }),
  }
}
