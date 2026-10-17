import { z } from 'zod'
import { ApplicationError, failure } from '@/application/errors'
import { createContainer } from '@/infrastructure/config/container'
import { LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID } from '@/infrastructure/reference-data/bundled-benchmarks'
import { type JsonFetcher } from '@/infrastructure/reference-data/http-reference-data'
import type { ModelPerformanceServices } from '@/presentation/components/model-performance-screen'
import type { HardwareComparisonServices } from '@/presentation/components/hardware-comparison-screen'
import type { CatalogServices } from '@/presentation/components/catalog-screen'

export type PublicPerformanceSource = 'epoch' | 'artificial-analysis'
const connectorTypes = {
  epoch: 'epoch-model-performance',
  'artificial-analysis': 'artificial-analysis-free',
} as const
const publicHeads = z.object({
  scope: z.object({ kind: z.literal('public') }),
  heads: z.array(
    z.object({
      sourceId: z.string(),
      connectorType: z.string(),
      snapshotId: z.string().nullable(),
    }),
  ),
})
const publicGetPath =
  /^\/api\/(?:reference-data\/(?:current|snapshots\/[A-Za-z0-9-]+)|catalog\/(?:current|releases(?:\?limit=100&includeWithdrawn=true|\/[A-Za-z0-9][A-Za-z0-9._-]*\/(?:data|prices)))|benchmarks\/snapshots\/[A-Za-z0-9][A-Za-z0-9._-]*|gpu-prices\/[A-Za-z0-9][A-Za-z0-9._-]*|model-performance\/(?:current|snapshots\/[A-Za-z0-9][A-Za-z0-9._-]*(?:\/status)?))$/

/** 공개 분석은 조직 주소와 조직 성능 원문을 조회하지 않습니다. */
export function createPublicReferenceFetcher(fetchJson: JsonFetcher): JsonFetcher {
  return async (path) => {
    if (!publicGetPath.test(path))
      throw new ApplicationError(
        'REFERENCE_DATA_UNAVAILABLE',
        '공개 기준자료만 조회할 수 있습니다.',
      )
    const response = await fetchJson(path)
    if (
      response.status === 200 &&
      /^\/api\/model-performance\/snapshots\/[^/]+\/status$/.test(path)
    ) {
      const parsed = z
        .object({ scope: z.object({ kind: z.literal('public') }) })
        .safeParse(response.body)
      if (!parsed.success)
        throw new ApplicationError(
          'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND',
          '공개 발행 성능 자료가 아닙니다.',
        )
    }
    return response
  }
}

const anonymousPublicFetcher: JsonFetcher = async (path) => {
  const response = await fetch(path, {
    credentials: 'omit',
    headers: { Accept: 'application/json' },
  })
  return { status: response.status, body: await response.json().catch(() => null) }
}

export function createPublicAnalysisServices(
  fetchJson: JsonFetcher = anonymousPublicFetcher,
  catalogMode: 'bundled' | 'http' = process.env.NEXT_PUBLIC_CATALOG_MODE === 'http'
    ? 'http'
    : 'bundled',
) {
  const read = createPublicReferenceFetcher(fetchJson)
  const base = createContainer({
    useReferencePipeline: true,
    catalogMode,
    fetchJson: read,
    performanceContext: () => undefined,
  })
  const published = createContainer({
    useReferencePipeline: true,
    catalogMode: 'http',
    fetchJson: read,
    performanceContext: () => undefined,
  })
  const catalogServices: CatalogServices = {
    listModelCatalog: (query) => base.listModelCatalog.execute(query),
  }
  const hardwareServices: HardwareComparisonServices = {
    compareHardware: (input, settings) => base.compareHardware.execute(input, settings),
  }
  return {
    initialScenario: () => base.createDefaultScenario.execute(),
    readWorkloads: (input: Parameters<typeof base.readDecisionWorkloads.execute>[0]) =>
      base.readDecisionWorkloads.execute(input),
    catalogServices,
    hardwareServices,
    async readSource(source: PublicPerformanceSource) {
      let snapshotId: string | undefined
      try {
        if (catalogMode === 'bundled') {
          if (source === 'artificial-analysis')
            throw new ApplicationError(
              'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND',
              '이 환경에는 Artificial Analysis의 공개 발행 자료가 없습니다.',
            )
        } else {
          const response = await read('/api/model-performance/current')
          const heads = publicHeads.safeParse(response.body)
          if (source === 'artificial-analysis' && (response.status !== 200 || !heads.success))
            throw new ApplicationError(
              'REFERENCE_DATA_UNAVAILABLE',
              'Artificial Analysis의 공개 발행 상태를 확인하지 못했습니다. 다시 조회합니다.',
            )
          if (response.status === 200 && heads.success)
            snapshotId =
              heads.data.heads.find(
                (row) => row.connectorType === connectorTypes[source] && row.snapshotId !== null,
              )?.snapshotId ?? undefined
        }
      } catch (error) {
        if (source === 'artificial-analysis') throw error
      }
      if (source === 'artificial-analysis' && snapshotId === undefined)
        throw new ApplicationError(
          'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND',
          'Artificial Analysis의 공개 발행 자료가 없습니다. 발행 상태를 다시 확인할 수 있습니다.',
        )
      const selected = snapshotId === undefined ? base : published
      snapshotId ??= LATEST_MODEL_PERFORMANCE_SNAPSHOT_ID
      const modelServices: ModelPerformanceServices = {
        metrSnapshotId: async (suite) =>
          (
            await (
              await import('@/infrastructure/reference-data/pinned-metr-time-horizon-reader')
            ).getPinnedMetrTimeHorizonDocument(suite)
          ).snapshotId,
        compareVersionedModelPerformance: async (input, settings) => {
          const result = await selected.compareModelPerformance.executeVersioned(input, settings)
          if (
            result.ok &&
            (result.value.source.scope?.kind === 'organization' ||
              (result.value.source.key !== 'metr' &&
                result.value.source.key !== source &&
                !(
                  result.value.source.key === undefined &&
                  result.value.source.name === 'Epoch AI' &&
                  source === 'epoch'
                )))
          )
            return failure(
              new ApplicationError(
                'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND',
                '선택한 공개 출처와 고정 자료가 다릅니다.',
              ),
            )
          return result
        },
        catalog: catalogServices,
        compareModelPerformance: async (input, settings) => {
          const result = await selected.compareModelPerformance.execute(input, settings)
          if (
            result.ok &&
            (result.value.source.scope?.kind === 'organization' ||
              (result.value.source.key ??
                (result.value.source.name === 'Epoch AI'
                  ? 'epoch'
                  : result.value.source.name === 'Artificial Analysis'
                    ? 'artificial-analysis'
                    : undefined)) !== source)
          )
            return failure(
              new ApplicationError(
                'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND',
                '선택한 공개 출처와 고정 성능 자료가 다릅니다. 출처를 다시 선택합니다.',
              ),
            )
          return result
        },
        currentSnapshotId: (metadata) =>
          selected.currentModelPerformance({ ...metadata, scope: { kind: 'public' } }),
      }
      return { snapshotId, modelServices }
    },
  }
}
