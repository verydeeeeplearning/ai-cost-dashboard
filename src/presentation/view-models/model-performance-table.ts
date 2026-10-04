import type {
  ModelPerformancePointDto,
  ApiApplicationDto,
  ModelPerformanceViewDto,
  SelfHostPerformanceDto,
} from '@/application/dtos/model-performance-view'
import type { CatalogAliasDto } from '@/application/dtos/model-catalog'
import type { ObservedModelPriceDto } from '@/application/dtos/model-catalog'
import type { ModelsSort } from './models-screen-state'
import { matchesModel } from './catalog-list'
import { COPY } from '@/presentation/copy'
import { formatMoneyFull, formatSpeed, groupDigits } from './format'

export type ModelPerformanceTableRow = Pick<
  ModelPerformancePointDto,
  'modelId' | 'name' | 'company' | 'weights' | 'qualityTier'
> &
  Partial<ModelPerformancePointDto> & {
    readonly aliases: readonly CatalogAliasDto[]
    readonly externalIds?: readonly string[]
    readonly application?: ApiApplicationDto
    readonly reasons: readonly string[]
    readonly observedPrices?: readonly ObservedModelPriceDto[]
  }

export const MODEL_PERFORMANCE_SORTERS: Readonly<
  Record<
    ModelsSort,
    (left: Partial<ModelPerformancePointDto>, right: Partial<ModelPerformancePointDto>) => number
  >
> = {
  score: (a, b) => amount(b.score?.value, -Infinity) - amount(a.score?.value, -Infinity),
  blended: (a, b) =>
    amount(a.blendedPricePerMillion?.amount, Infinity) -
    amount(b.blendedPricePerMillion?.amount, Infinity),
  requestCost: (a, b) =>
    amount(a.requestCost?.amount, Infinity) - amount(b.requestCost?.amount, Infinity),
  qualityPerCost: (a, b) =>
    amount(b.qualityPerCost, -Infinity) - amount(a.qualityPerCost, -Infinity),
}

function amount(value: string | undefined, fallback: number): number {
  return value === undefined ? fallback : Number(value)
}

/** 전체 후보를 실제 값으로 정렬한다. 누락 값을 0으로 바꾸거나 검색으로 계산 입력을 바꾸지 않는다. */
export function modelPerformanceRows(
  view: ModelPerformanceViewDto,
  search: string,
  sort: ModelsSort,
): readonly ModelPerformanceTableRow[] {
  const points = new Map(view.points.map((point) => [point.modelId, point]))
  const rows =
    view.candidates?.map((model) => ({
      modelId: model.id,
      name: model.name,
      company: model.company,
      weights: model.weights,
      qualityTier: model.qualityTier,
      aliases: model.aliases,
      ...(model.externalIds === undefined ? {} : { externalIds: model.externalIds }),
      ...(model.benchmarkModelKey === undefined
        ? {}
        : { benchmarkModelKey: model.benchmarkModelKey }),
      reasons: model.reasons,
      ...(model.application === undefined ? {} : { application: model.application }),
      ...(model.observedPrices === undefined ? {} : { observedPrices: model.observedPrices }),
      ...(model.modelRevisionId === undefined ? {} : { modelRevisionId: model.modelRevisionId }),
      ...(model.applicableOptions === undefined
        ? {}
        : { applicableOptions: model.applicableOptions }),
      ...(model.score === undefined ? {} : { score: model.score }),
      ...(model.price === undefined ? {} : { price: model.price }),
      ...points.get(model.id),
    })) ?? view.points.map((point) => ({ ...point, aliases: [], reasons: [] }))
  return rows
    .filter((row) => matchesModel({ ...row, id: row.modelId }, search))
    .toSorted(MODEL_PERFORMANCE_SORTERS[sort])
}

/** 표의 자체 운영 열의 표시다. 100만 토큰당 비용, 하드웨어와 운영점, 지수 대비 비용 순서다. */
export function selfHostText(selfHost: SelfHostPerformanceDto | undefined): string {
  if (selfHost === undefined) {
    return '-'
  }
  return COPY.modelsPage.table.selfHostValue(
    formatMoneyFull(selfHost.costPerMillion),
    selfHost.hardwareName,
    formatSpeed(selfHost.operatingPoint),
    selfHost.qualityPerCost === undefined
      ? '-'
      : groupDigits(Math.round(Number(selfHost.qualityPerCost)).toString()),
  )
}
