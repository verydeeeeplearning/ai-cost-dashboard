import type {
  CatalogTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  listingFreshness,
  providerPathKey,
  providerPathState,
  modelDataCoverage,
  type ObservedProviderPath,
} from '@/domain/platform/catalog/model-data-health'
import { requireCatalogManager } from '../publication/catalog-queries'
import { requireOrganization } from '../organizations/require-organization'

/** 마지막 관측·완전 성공·등록·가격 확인·평가를 구분한다. 부족한 근거를 최신이나 0점으로 바꾸지 않는다. */
export class ModelSourceHealth {
  constructor(private readonly unitOfWork: UnitOfWork<CatalogTransactionalPorts>) {}
  async execute(context: RequestContext, sourceId: string) {
    return this.unitOfWork.run(async (tx) => {
      const source = await tx.ingestion.findSource(sourceId)
      if (source === null) throw new PlatformError('NOT_FOUND')
      if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
      if (source.scope.kind === 'organization')
        await requireOrganization(tx, context, source.scope.organizationId, 'contract.manage')
      else
        requireCatalogManager(
          {
            ...context,
            actor: {
              ...context.actor,
              platformRoles: (await tx.platformRoles.listByUser(context.actor.userId)).map(
                (row) => row.role,
              ),
            },
          },
          source.scope,
        )
      const { catalog, runs, registeredAt } = await tx.modelSourceHealth.read(
        source,
        context.actor.userId,
      )
      const complete = runs.filter(
        (run) =>
          run.status === 'completed' &&
          run.cursor === null &&
          run.lastErrorCode === null &&
          run.finishedAt !== null,
      )
      const modelRuns = complete
        .filter((run) => run.hasModelListing)
        .toSorted((a, b) => b.finishedAt!.localeCompare(a.finishedAt!))
      const readContext =
        source.scope.kind === 'public'
          ? { kind: 'public' as const }
          : {
              kind: 'organization' as const,
              organizationId: source.scope.organizationId,
              actorUserId: context.actor.userId,
            }
      const mappings = await tx.ingestion.modelMappings(
        sourceId,
        catalog.releaseId,
        readContext,
        source.modelMappingAliasIds,
      )
      const resolveObservation = (row: (typeof runs)[number]['observations'][number]) => ({
        ...row,
        modelId:
          row.modelId ??
          mappings.find(
            (mapping) =>
              mapping.sourceId === sourceId &&
              mapping.providerModelId === row.providerModelId &&
              mapping.channel === row.channel &&
              mapping.region === row.region,
          )?.modelId ??
          null,
      })
      const observations = runs.flatMap((run) => run.observations.map(resolveObservation)),
        latestTime = (values: readonly string[]) =>
          values.length === 0 ? null : values.toSorted().at(-1)!
      const paths = new Map<
        string,
        ObservedProviderPath & {
          modelId: string | null
          firstObservedAt: string
          lastObservedAt: string
        }
      >()
      for (const row of observations.filter((row) => row.kind === 'model')) {
        if (row.providerModelId === null || row.channel === null) continue
        const path = {
          sourceId,
          providerModelId: row.providerModelId,
          channel: row.channel,
          region: row.region,
        }
        const key = providerPathKey(path),
          before = paths.get(key)
        paths.set(key, {
          ...path,
          modelId: before?.modelId ?? row.modelId,
          firstObservedAt:
            before !== undefined && before.firstObservedAt < row.observedAt
              ? before.firstObservedAt
              : row.observedAt,
          lastObservedAt:
            before !== undefined && before.lastObservedAt > row.observedAt
              ? before.lastObservedAt
              : row.observedAt,
        })
      }
      const lastCompleteAt = latestTime(modelRuns.map((run) => run.finishedAt!))
      const previousCompleteAt = modelRuns[1]?.finishedAt ?? null
      const heads = await tx.modelPerformance.currentHeads(source.scope)
      const publicationId = heads.find((row) => row.sourceId === sourceId)?.publicationId ?? null
      const performance =
        publicationId === null ? null : await tx.modelPerformance.find(source.scope, publicationId)
      const models = Array.isArray(performance?.payload.models)
        ? (performance.payload.models as {
            subject: { catalogModelId?: string }
            scores: { metric: string; conditions?: Record<string, string> }[]
          }[])
        : []
      const metrics = Array.isArray(performance?.payload.metrics)
        ? (performance.payload.metrics as { id: string }[])
        : []
      const identities = await tx.publications.releaseModelIdentities(catalog.releaseId)
      const scores = models.flatMap((row) =>
        row.scores.map((score) => ({
          modelId: row.subject.catalogModelId ?? '',
          metricId: score.metric,
        })),
      )
      const linkedPrices = catalog.priceRecords
        .filter(
          (row) =>
            row.recordPurpose === 'calculation' &&
            row.priceRevisionId != null &&
            row.outputPriceRevisionId != null,
        )
        .flatMap((row) => (row.modelId === undefined ? [] : [row.modelId]))
      return {
        sourceId,
        modelReleaseId: catalog.releaseId,
        performanceHead: heads.find((row) => row.sourceId === sourceId) ?? null,
        scope: source.scope,
        lastObservedAt: latestTime([
          ...observations.map((row) => row.observedAt),
          ...runs.flatMap((run) => (run.observedAt == null ? [] : [run.observedAt])),
        ]),
        lastCompleteAt,
        freshness: listingFreshness(
          lastCompleteAt === null ? null : new Date(lastCompleteAt),
          context.now,
        ),
        registrationsSincePreviousComplete:
          previousCompleteAt === null || lastCompleteAt === null
            ? null
            : catalog.models.filter(
                (row) =>
                  [...paths.values()].some((path) => path.modelId === row.id) &&
                  registeredAt[row.id] !== undefined &&
                  registeredAt[row.id]! > previousCompleteAt &&
                  registeredAt[row.id]! <= lastCompleteAt,
              ).length,
        registrationPending: [...paths.values()].filter(
          (row) => !catalog.models.some((model) => model.id === row.modelId),
        ).length,
        coverage: modelDataCoverage(
          catalog.models.map((row) => row.id),
          linkedPrices,
          scores,
          metrics.map((row) => row.id),
        ),
        models: catalog.models.map((row) => ({
          modelId: row.id,
          name: row.name,
          modelRevisionId: identities.models.find((model) => model.model.id === row.id)?.id ?? null,
          releasedAt: row.releasedAt ?? null,
          registeredAt: registeredAt[row.id] ?? null,
          firstObservedAt:
            observations
              .filter((item) => item.kind === 'model' && item.modelId === row.id)
              .map((item) => item.observedAt)
              .toSorted()[0] ?? null,
          priceCheckedAt: latestTime(
            complete.flatMap((run) =>
              run.observations
                .map(resolveObservation)
                .filter((item) => item.kind === 'price' && item.modelId === row.id)
                .map((item) => item.observedAt),
            ),
          ),
          performanceEvaluatedAt: latestTime(
            observations
              .filter(
                (item) =>
                  item.kind === 'model_performance' &&
                  item.modelId === row.id &&
                  item.evaluatedAt !== null,
              )
              .map((item) => item.evaluatedAt!),
          ),
        })),
        paths: [...paths.values()].map((path) => {
          const retirement = observations
            .filter(
              (row) =>
                row.kind === 'model' &&
                row.state === 'included' &&
                row.providerModelId === path.providerModelId &&
                row.channel === path.channel &&
                row.region === path.region,
            )
            .toSorted((a, b) => b.observedAt.localeCompare(a.observedAt))[0]
          return {
            ...path,
            aliasId:
              mappings.find((mapping) => providerPathKey(mapping) === providerPathKey(path))
                ?.aliasId ?? null,
            ...providerPathState(
              path,
              modelRuns
                .filter((run) => run.finishedAt! >= path.firstObservedAt)
                .map((run) => ({
                  ...run,
                  paths: run.observations
                    .filter(
                      (row) =>
                        row.kind === 'model' &&
                        row.providerModelId !== null &&
                        row.channel !== null,
                    )
                    .map((row) => ({
                      sourceId,
                      providerModelId: row.providerModelId!,
                      channel: row.channel!,
                      region: row.region,
                    })),
                })),
              retirement?.retirementAt != null && retirement.retirementSourceRef != null
                ? {
                    effectiveDate: retirement.retirementAt,
                    sourceRef: retirement.retirementSourceRef,
                    today: context.now.toISOString().slice(0, 10),
                  }
                : undefined,
            ),
          }
        }),
        publishedAt: performance?.publishedAt.toISOString() ?? null,
      }
    })
  }
}

export type ModelSourceHealthDto = Awaited<ReturnType<ModelSourceHealth['execute']>>
