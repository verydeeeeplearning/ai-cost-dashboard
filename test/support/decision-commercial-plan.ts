import { createProviderConsumerProduction } from './provider-input-consumer-production'
import { prepareSyntheticCommercialFeed } from '@/application/enterprise/use-cases/prepare-synthetic-commercial-feed'
import { createPreparedSyntheticCommercialFeedResolver } from '@/application/enterprise/prepared-commercial-feed'
import { createDecisionCommercialRoutes } from '@/infrastructure/http/routes/enterprise-decision-commercial-api'
import { callRoute } from './http'

export async function createDecisionCommercialFixture() {
  const f = await createProviderConsumerProduction()
  try {
    const initial = await f.commercial()
    if (initial.revision.recordKind !== 'commercial_plan')
      throw new Error('고정 상품이 필요합니다.')
    const view = await f.observations.revise(f.context, {
      scope: f.scope,
      entityId: initial.revision.entityId,
      expectedRevisionId: initial.revision.id,
      expectedGeneration: initial.generation,
      fields: {
        recordKind: 'commercial_plan',
        serviceId: initial.revision.serviceId,
        segmentRevisionId: initial.revision.segmentRevisionId,
        definitionRevisionId: initial.revision.definitionRevisionId,
        syntheticDependency: true,
        fields: { ...initial.revision.fields, supportCost: '3000' },
      },
    })
    if (view.revision.recordKind !== 'commercial_plan') throw new Error('고정 상품이 필요합니다.')
    const plan = view.revision
    const prepared = await f.consumerUnitOfWork.writeSnapshot((tx) =>
      prepareSyntheticCommercialFeed(
        {
          uow: f.common,
          clock: { now: () => f.context.now.toISOString() },
          ids: f.consumerDeps.ids,
          hasher: f.consumerDeps.hasher,
        },
        f.context,
        {
          scope: f.scope,
          serviceId: plan.serviceId,
          definitionRevisionId: plan.definitionRevisionId,
          period: plan.fields.period,
          unit: plan.fields.unit,
        },
        tx,
      ),
    )
    const deps = {
      ...f.consumerDeps,
      requestNow: () => f.context.now,
      resolveSyntheticRevenueBinding: createPreparedSyntheticCommercialFeedResolver(prepared),
    }
    const routes = createDecisionCommercialRoutes(deps)
    const params = { organizationId: f.scope.organizationId, planRevisionId: plan.id }
    const path = `/api/organizations/${f.scope.organizationId}/enterprise/views/commercial-plans/${plan.id}`
    const read = (revenueRevisionId?: string) =>
      callRoute(
        routes.read,
        f.request(
          `${path}?${new URLSearchParams({ dataMode: 'demo', ...(revenueRevisionId ? { revenueRevisionId } : {}) })}`,
        ),
        params,
      )
    const refresh = (
      feedKey: 'standard' | 'refund',
      dataset?: { entityId: string; id: string; generation: number },
      key?: string,
    ) =>
      callRoute(
        routes.refresh,
        f.request(
          `${path}/synthetic-revenue`,
          'POST',
          {
            dataMode: 'demo',
            feedKey,
            ...(dataset ? { datasetId: dataset.entityId } : {}),
            expectedRevisionId: dataset?.id ?? null,
            expectedGeneration: dataset?.generation ?? 0,
          },
          key,
        ),
        params,
      )
    return { f, plan, prepared, deps, routes, params, path, read, refresh }
  } catch (error) {
    await f.database.close()
    throw error
  }
}
