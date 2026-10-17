import 'server-only'
import type { DecisionCommercialDependencies } from '@/application/enterprise/use-cases/read-decision-commercial-plan'
import type { ManageSyntheticCommercialBinding } from '@/application/enterprise/use-cases/manage-synthetic-commercial-binding'
import { createPreparedSyntheticCommercialFeedResolver } from '@/application/enterprise/prepared-commercial-feed'
/** 고정 plan의 정확한 범위로 불변 E02 mapping을 읽습니다. 조회 중 prepare는 하지 않습니다. */
export function createSyntheticCompanyCommercialResolver(deps: {
  bindings: Pick<ManageSyntheticCommercialBinding, 'read'>
}): NonNullable<DecisionCommercialDependencies['resolveSyntheticRevenueBinding']> {
  return async (context, scope, serviceId, tx, pin) => {
    if (scope.dataMode !== 'demo') return null
    const prepared = await deps.bindings.read(
      context,
      {
        scope,
        serviceId,
        definitionRevisionId: pin.definitionRevisionId,
        period: pin.period,
        unit: pin.unit,
      },
      tx,
    )
    return prepared
      ? createPreparedSyntheticCommercialFeedResolver(prepared)(context, scope, serviceId, tx, pin)
      : null
  }
}
