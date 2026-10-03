import type { MoneyDto } from '@/application/dtos/common'
import {
  SUPPLY_CHANNELS,
  type CatalogModelDto,
  type CatalogOptionRefDto,
  type GpuPriceDto,
  type ModelCatalogDto,
  type ModelCatalogQuery,
  type ObservedModelPriceDto,
  type ModelMetricDto,
  type ModelProfileDto,
  type SelfHostCandidateDto,
  type SeatPriceDto,
  type SupplyChannel,
  type TokenPriceDto,
  type UnlinkedNameDto,
} from '@/application/dtos/model-catalog'
import type { Result } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import type { BenchmarkRepository } from '@/application/ports/benchmark-repository'
import type { Clock } from '@/application/ports/clock'
import type { ModelCatalogRepository } from '@/application/ports/model-catalog-repository'
import type { SelfHostCandidateRepository } from '@/application/ports/self-host-candidate-repository'
import type { BenchmarkSummary } from '@/application/reference-data/benchmark-snapshot'
import type { SelfHostCandidate } from '@/application/reference-data/self-host-candidate'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import type {
  CatalogAlias,
  CatalogMetric,
  CatalogModel,
  CatalogPriceRecord,
  CatalogProfile,
  ModelCatalog,
  PriceRecordSource,
} from '@/application/reference-data/model-catalog'
import type {
  ApiOptionTemplate,
  DeploymentOptionTemplate,
  GpuOptionTemplate,
  ReferenceRelease,
  SeatOptionTemplate,
} from '@/application/reference-data/reference-release'
import { runUseCase } from '@/application/scenario/prepare-scenario'
import type { VendorPriceComparisonDto } from '@/application/dtos/vendor-prices'
import { CompareVendorPrices, type VendorPriceInput } from './compare-vendor-prices'
import { validateModelCatalogPrices } from '@/application/reference-data/validate-model-catalog-prices'
import { observedModelPrices } from './observed-model-prices'
import { ModelNameIndex, priceAgreementOf } from '@/domain/services/model-catalog'
import { Decimal } from '@/domain/value-objects/decimal'
import { resolvePrice } from '@/domain/platform/catalog/resolve-price'
import { resolveGpuAcquisition } from '@/domain/platform/catalog/resolve-gpu-price'
import { commitmentMonthsOf, RENTAL_PRICING_CONDITIONS } from '@/domain/entities/deployment-option'

/** 대안의 모델 표기에서 모델 이름을 구분하는 문자열이다. 예를 들어 'Llama 4 Scout, Nemotron 3 Super'다. */
const MODEL_NAME_SEPARATOR = ', '

/** 워크북 토큰 단가 기록의 표시 순서다. 모델 목록의 기준인 모델 단가표를 먼저 둔다. */
const SOURCE_ORDER: Readonly<Record<PriceRecordSource, number>> = Object.freeze({
  model_price_sheet: 0,
  cost_analysis: 1,
  research: 2,
  published_price: 3,
})

type ToMoney = (amount: Decimal) => MoneyDto

/** 모델 하나에 연결한 기록이다. */
interface ModelRecords {
  readonly workbookPrices: CatalogPriceRecord[]
  readonly optionTokenPrices: TokenPriceDto[]
  readonly gpuPrices: GpuPriceDto[]
  readonly seatPrices: SeatPriceDto[]
  readonly options: CatalogOptionRefDto[]
  readonly metrics: ModelMetricDto[]
  readonly profiles: ModelProfileDto[]
}

/** 모델에 연결하지 않은 이름 하나의 기록이다. */
interface UnlinkedRecords {
  readonly sourceRefs: Set<string>
  readonly workbookPrices: CatalogPriceRecord[]
  readonly options: CatalogOptionRefDto[]
}

/**
 * 기준정보 릴리스의 모델 목록을 조회한다. 워크북 기록과 대시보드 대안의 모델 표기는 이름이 정확히 같거나 별칭으로
 * 등록한 경우에만 모델에 연결하고, 연결하지 않은 이름은 따로 반환한다. 모델 목록은 계산에 사용하지 않는다.
 */
export class ListModelCatalog {
  constructor(
    private readonly dependencies: {
      readonly referenceData: ReferenceDataRepository
      readonly catalogs: ModelCatalogRepository
      /** 저장소 2개를 모두 연결하면, 자체 운영 후보와 모델별 측정 하드웨어 수를 함께 반환한다. */
      readonly benchmarks?: BenchmarkRepository
      readonly candidates?: SelfHostCandidateRepository
      /** 연결하면 가격 확인일의 신선도를 판단하고, 공급업체별 가격 비교 행을 함께 반환한다(2D 6-3). */
      readonly clock?: Clock
    },
  ) {}

  execute(query: ModelCatalogQuery = {}): Promise<Result<ModelCatalogDto>> {
    return runUseCase(async () => {
      const { referenceData, catalogs } = this.dependencies
      const releaseId = query.releaseId ?? (await referenceData.getDefaultReleaseId())
      const [release, catalog, benchmarks] = await Promise.all([
        referenceData.getRelease(releaseId),
        catalogs.getCatalog(releaseId),
        this.benchmarkInputs(),
      ])
      const base = catalogView(release, catalog, query)
      const clock = this.dependencies.clock
      const view =
        clock === undefined ? base : withVendorPrices(base, release, clock.now().slice(0, 10))
      return deepFreeze(benchmarks === undefined ? view : withCandidates(view, catalog, benchmarks))
    })
  }

  private async benchmarkInputs(): Promise<BenchmarkInputs | undefined> {
    const { benchmarks, candidates } = this.dependencies
    if (benchmarks === undefined || candidates === undefined) {
      return undefined
    }
    // 스냅숏 전체는 하드웨어 비교 화면만 사용하므로, 모델 목록은 측정 범위 요약만 조회한다.
    const [summary, list] = await Promise.all([
      benchmarks.getSummary(),
      candidates.listCandidates(),
    ])
    return { summary, candidates: list }
  }
}

interface BenchmarkInputs {
  readonly summary: BenchmarkSummary
  readonly candidates: readonly SelfHostCandidate[]
}

/** 요약에 없는 모델 키의 측정 범위다. */
const NO_COVERAGE = { hardwareIds: [], scenarioIds: [], precisions: [] } as const

/**
 * 자체 운영 후보와 측정 범위를 추가한다. 모델 목록의 모델에는 후보의 catalogModelId가 목록 ID와 정확히 같을 때만
 * 벤치마크 모델 키를 연결하고, 목록에 없는 ID는 연결하지 않는다.
 */
const MILLION = Decimal.fromInteger(1_000_000)

/**
 * 가격 선택 개정 중 기준일에 적용하는 조건 없는 USD 토큰 단가를 공급업체 비교 입력으로 바꾼다. 컨텍스트 구간·배치·
 * 캐시 같은 조건부 단가는 기본 단가와 섞지 않고, 다른 통화의 단가는 환산 근거가 없으므로 제외한다. 확인일은 개정의
 * 적용 시작일이다. 수집 자동화(2D 단계 7)가 원문 조회일을 기록하면 그 날짜로 바꾼다.
 */
function vendorPriceInputs(release: ReferenceRelease, today: string): VendorPriceInput[] {
  const seen = new Set<string>()
  const inputs: VendorPriceInput[] = []
  for (const option of release.options) {
    for (const revision of option.priceSelection?.revisions ?? []) {
      if (seen.has(revision.id)) continue
      seen.add(revision.id)
      if (
        revision.modelId === null ||
        revision.currency !== 'USD' ||
        (revision.dimension !== 'input_token' && revision.dimension !== 'output_token') ||
        Object.keys(revision.conditions).length > 0 ||
        (revision.effectiveFrom !== null && revision.effectiveFrom > today) ||
        (revision.effectiveUntil !== null && revision.effectiveUntil < today)
      )
        continue
      inputs.push({
        priceRevisionId: revision.id,
        modelId: revision.modelId,
        provider: revision.provider,
        region: revision.region,
        ...(revision.market === undefined ? {} : { market: revision.market }),
        dimension: revision.dimension,
        ratePerMillionUsd: Decimal.parse(revision.rate)
          .times(MILLION)
          .dividedBy(Decimal.parse(revision.unitQuantity))
          .toString(),
        checkedOn: revision.effectiveFrom,
      })
    }
  }
  return inputs
}

/** 비교할 단가가 있는 모델에만 공급업체별 비교 행을 붙인다. 현재 계산 가격은 모델의 계산 가격 개정이다. */
function withVendorPrices(
  view: ModelCatalogDto,
  release: ReferenceRelease,
  today: string,
): ModelCatalogDto {
  const inputs = vendorPriceInputs(release, today)
  if (inputs.length === 0) return view
  const compare = new CompareVendorPrices()
  return {
    ...view,
    models: view.models.map((model) => {
      if (!inputs.some((input) => input.modelId === model.id)) return model
      const currentRevisionIds = model.tokenPrices
        .filter((price) => price.recordPurpose === 'calculation')
        .flatMap((price) => [price.priceRevisionId, price.outputPriceRevisionId])
        .filter((id): id is string => typeof id === 'string')
      return {
        ...model,
        vendorPrices: withSelectableOptions(
          compare.execute({ modelId: model.id, prices: inputs, currentRevisionIds, today }),
          release,
        ),
      }
    }),
  }
}

/**
 * 비교 행마다 계산에 선택할 수 있는 API 대안을 붙인다(2D 7-5). 대안의 발행 가격 선택에 행의 개정이 있으면, 행의 개정 중
 * 대안에 있는 첫 개정을 선택 값으로 사용한다. 계산은 그 개정의 공급업체·판매 경로·리전·시장 차원으로 단가를 해석한다.
 */
function withSelectableOptions(
  comparison: VendorPriceComparisonDto,
  release: ReferenceRelease,
): VendorPriceComparisonDto {
  return {
    ...comparison,
    rows: comparison.rows.map((row) => {
      const selectableOptions = release.options.flatMap((option) => {
        if (option.kind !== 'api' || option.priceSelection === undefined) return []
        const ids = new Set(option.priceSelection.revisions.map(({ id }) => id))
        const priceRevisionId = row.revisionIds.find((id) => ids.has(id))
        return priceRevisionId === undefined ? [] : [{ optionId: option.id, priceRevisionId }]
      })
      return selectableOptions.length === 0 ? row : { ...row, selectableOptions }
    }),
  }
}

function withCandidates(
  view: ModelCatalogDto,
  catalog: ModelCatalog,
  { summary, candidates }: BenchmarkInputs,
): ModelCatalogDto {
  const catalogIds = new Set(catalog.models.map(({ id }) => id))
  const coverage = new Map(
    summary.models.map(({ key, hardwareIds, scenarioIds, precisions, latestMeasuredAt }) => [
      key,
      {
        hardwareIds,
        scenarioIds,
        precisions,
        ...(latestMeasuredAt === undefined ? {} : { latestMeasuredAt }),
      },
    ]),
  )
  const selfHostCandidates: SelfHostCandidateDto[] = candidates.map((candidate) => {
    const { catalogModelId } = candidate
    return {
      benchmarkModelKey: candidate.benchmarkModelKey,
      name: candidate.benchmarkModelName,
      company: candidate.company,
      qualityTier: candidate.qualityTier,
      qualityBasis: candidate.qualityBasis,
      ...(catalogModelId !== undefined && catalogIds.has(catalogModelId) ? { catalogModelId } : {}),
      ...(coverage.get(candidate.benchmarkModelKey) ?? NO_COVERAGE),
    }
  })
  const byModelId = new Map(
    selfHostCandidates.flatMap((candidate) =>
      candidate.catalogModelId === undefined
        ? []
        : [[candidate.catalogModelId, candidate] as const],
    ),
  )
  return {
    ...view,
    models: view.models.map((model) => {
      const candidate = byModelId.get(model.id)
      return candidate === undefined
        ? model
        : {
            ...model,
            benchmark: {
              modelKey: candidate.benchmarkModelKey,
              modelName: candidate.name,
              hardwareCount: candidate.hardwareIds.length,
            },
          }
    }),
    benchmarkSource: {
      snapshotId: summary.snapshotId,
      name: summary.source.name,
      retrievedAt: summary.source.retrievedAt,
    },
    selfHostCandidates,
  }
}

function catalogView(
  release: ReferenceRelease,
  catalog: ModelCatalog,
  query: ModelCatalogQuery,
): ModelCatalogDto {
  const index = ModelNameIndex.of(catalog.models, catalog.aliases)
  validateModelCatalogPrices(release, catalog)
  const money: ToMoney = (amount) => ({ amount: amount.toString(), currency: release.currency })
  const linked = new Map<string, ModelRecords>(
    catalog.models.map(({ id }) => [id, emptyModelRecords()]),
  )
  const unlinked = new Map<string, UnlinkedRecords>()
  const linkedOf = (name: string): ModelRecords | undefined => {
    const modelId = index.resolve(name)
    return modelId === undefined ? undefined : linked.get(modelId)
  }
  const unlinkedOf = (name: string): UnlinkedRecords => {
    const known = unlinked.get(name)
    if (known !== undefined) {
      return known
    }
    const created: UnlinkedRecords = { sourceRefs: new Set(), workbookPrices: [], options: [] }
    unlinked.set(name, created)
    return created
  }

  for (const record of catalog.priceRecords) {
    const target = linkedOf(record.modelName)
    if (target === undefined) {
      const names = unlinkedOf(record.modelName)
      names.workbookPrices.push(record)
      names.sourceRefs.add(record.sourceRef)
    } else {
      target.workbookPrices.push(record)
    }
  }
  for (const profile of catalog.profiles) {
    const target = linkedOf(profile.modelName)
    if (target === undefined) {
      unlinkedOf(profile.modelName).sourceRefs.add(profile.sourceRef)
    } else {
      target.profiles.push(profileDto(profile))
    }
  }
  for (const metric of catalog.metrics) {
    const target = linkedOf(metric.modelName)
    if (target === undefined) {
      unlinkedOf(metric.modelName).sourceRefs.add(metric.sourceRef)
    } else {
      target.metrics.push(metricDto(metric))
    }
  }
  for (const option of release.options) {
    const ref: CatalogOptionRefDto = { id: option.id, name: option.name, channel: option.kind }
    for (const name of option.model.split(MODEL_NAME_SEPARATOR)) {
      const target = linkedOf(name)
      if (target === undefined) {
        addOption(unlinkedOf(name).options, ref)
      } else if (addOption(target.options, ref)) {
        addOptionPrices(
          target,
          option,
          ref,
          money,
          catalog.schemaVersion !== undefined,
          index.resolve(name),
        )
      }
    }
  }

  const externalIds = new Map<string, Set<string>>()
  for (const alias of catalog.modelAliases ?? []) {
    const values = externalIds.get(alias.modelId) ?? new Set<string>()
    values.add(alias.providerModelId)
    externalIds.set(alias.modelId, values)
  }
  const models = catalog.models.map((model) => ({
    ...modelDto(
      model,
      linked.get(model.id) ?? emptyModelRecords(),
      catalog.aliases,
      money,
      catalog.schemaVersion !== undefined,
      observedModelPrices(catalog.priceObservations ?? [], model.id),
    ),
    ...(catalog.modelAliases === undefined
      ? {}
      : {
          externalIds: [...(externalIds.get(model.id) ?? [])],
        }),
  }))
  return {
    ...(catalog.schemaVersion === undefined ? {} : { schemaVersion: catalog.schemaVersion }),
    release: {
      releaseId: release.releaseId,
      title: release.title,
      priceAsOf: release.priceAsOf,
      verification: release.verification,
      currency: release.currency,
    },
    sourceNote: catalog.sourceNote,
    totalModels: models.length,
    models: models.filter((model) => matches(model, query)),
    unlinkedNames: [...unlinked].map(([name, records]) =>
      unlinkedNameDto(name, records, catalog, money),
    ),
  }
}

function emptyModelRecords(): ModelRecords {
  return {
    workbookPrices: [],
    optionTokenPrices: [],
    gpuPrices: [],
    seatPrices: [],
    options: [],
    metrics: [],
    profiles: [],
  }
}

/** 대안을 목록에 추가한다. 같은 대안이 모델 표기에 두 번 나오면 한 번만 추가하고 false를 반환한다. */
function addOption(options: CatalogOptionRefDto[], ref: CatalogOptionRefDto): boolean {
  if (options.some(({ id }) => id === ref.id)) {
    return false
  }
  options.push(ref)
  return true
}

function addOptionPrices(
  target: ModelRecords,
  option: DeploymentOptionTemplate,
  ref: CatalogOptionRefDto,
  money: ToMoney,
  modern: boolean,
  modelId: string | undefined,
): void {
  switch (option.kind) {
    case 'api': {
      const price = apiOptionPrice(option, ref, money, modern, modelId)
      if (price !== undefined) {
        target.optionTokenPrices.push(price)
      }
      return
    }
    case 'gpu':
      target.gpuPrices.push(...gpuOptionPrices(option, ref, money))
      return
    case 'seat':
      target.seatPrices.push(...seatOptionPrices(option, ref, money))
  }
}

function modelDto(
  model: CatalogModel,
  records: ModelRecords,
  aliases: readonly CatalogAlias[],
  money: ToMoney,
  modern: boolean,
  observedPrices: readonly ObservedModelPriceDto[],
): CatalogModelDto {
  const workbookPrices = (
    modern ? records.workbookPrices : sortedBySource(records.workbookPrices)
  ).map((record) => workbookPriceDto(record, money))
  const current = records.optionTokenPrices.filter((price) => price.recordPurpose === 'calculation')
  const recordedCalculations = workbookPrices.filter(
    (price) => price.recordPurpose === 'calculation',
  )
  const choices = new Set(
    (current.length === 0 ? recordedCalculations : current).map((price) =>
      JSON.stringify([price.priceRevisionId, price.outputPriceRevisionId]),
    ),
  )
  const listPrice = modern
    ? choices.size === 1
      ? current[0]
      : undefined
    : workbookPrices.find(({ source }) => source === 'model_price_sheet')
  const tokenPrices = [...workbookPrices, ...records.optionTokenPrices]
  const rows: Readonly<Record<SupplyChannel, number>> = {
    api: workbookPrices.length + records.optionTokenPrices.length + observedPrices.length,
    gpu: records.gpuPrices.length,
    seat: records.seatPrices.length,
  }
  return {
    id: model.id,
    name: model.name,
    company: model.company,
    weights: model.weights,
    qualityTier: model.qualityTier,
    ...(model.useCase === undefined ? {} : { useCase: model.useCase }),
    ...(model.capabilities === undefined ? {} : { capabilities: model.capabilities }),
    sourceRef: model.sourceRef,
    ...(model.releasedAt === undefined ? {} : { releasedAt: model.releasedAt }),
    ...(model.firstObservedAt === undefined ? {} : { firstObservedAt: model.firstObservedAt }),
    ...(model.lastVerifiedAt === undefined ? {} : { lastVerifiedAt: model.lastVerifiedAt }),
    aliases: aliases
      .filter(({ modelId }) => modelId === model.id)
      .map((alias) => ({ name: alias.name, ...sourceOf(alias) })),
    channels: SUPPLY_CHANNELS.filter((channel) => rows[channel] > 0),
    ...(listPrice === undefined ? {} : { listPrice }),
    ...(modern
      ? {
          priceSelectionRequired:
            choices.size > 1 || (current.length === 0 && recordedCalculations.length > 0),
        }
      : {}),
    priceAgreement: modern
      ? calculationPriceAgreement(tokenPrices)
      : priceAgreementOf(records.workbookPrices),
    tokenPrices,
    ...(observedPrices.length === 0 ? {} : { observedPrices }),
    gpuPrices: records.gpuPrices,
    seatPrices: records.seatPrices,
    options: records.options,
    metrics: records.metrics,
    profiles: records.profiles,
  }
}

function matches(model: CatalogModelDto, query: ModelCatalogQuery): boolean {
  return (
    (query.qualityTier === undefined || model.qualityTier === query.qualityTier) &&
    (query.channel === undefined || model.channels.includes(query.channel)) &&
    (query.weights === undefined || model.weights === query.weights)
  )
}

function unlinkedNameDto(
  name: string,
  records: UnlinkedRecords,
  catalog: ModelCatalog,
  money: ToMoney,
): UnlinkedNameDto {
  const note = catalog.nameNotes.find((item) => item.name === name)?.note
  return {
    name,
    ...(note === undefined ? {} : { note }),
    sourceRefs: [...records.sourceRefs],
    tokenPrices: (catalog.schemaVersion !== undefined
      ? records.workbookPrices
      : sortedBySource(records.workbookPrices)
    ).map((record) => workbookPriceDto(record, money)),
    options: records.options,
  }
}

function sortedBySource(records: readonly CatalogPriceRecord[]): CatalogPriceRecord[] {
  return [...records].sort((a, b) => SOURCE_ORDER[a.source] - SOURCE_ORDER[b.source])
}

function workbookPriceDto(record: CatalogPriceRecord, money: ToMoney): TokenPriceDto {
  return {
    source: record.source,
    recordedName: record.modelName,
    inputPerMillion: money(record.inputPerMillion),
    outputPerMillion: money(record.outputPerMillion),
    ...(record.recordPurpose === undefined
      ? {}
      : {
          recordPurpose: record.recordPurpose,
          priceRevisionId: record.priceRevisionId ?? null,
          ...(record.outputPriceRevisionId === undefined
            ? {}
            : { outputPriceRevisionId: record.outputPriceRevisionId }),
          ...(record.modelId === undefined ? {} : { modelId: record.modelId }),
        }),
    ...sourceOf(record),
  }
}

/** API 대안의 토큰 단가다. 입력 단가나 출력 단가가 없으면 단가 행을 만들지 않는다. */
function apiOptionPrice(
  option: ApiOptionTemplate,
  ref: CatalogOptionRefDto,
  money: ToMoney,
  modern: boolean,
  modelId: string | undefined,
): TokenPriceDto | undefined {
  if (modern && option.priceSelection !== undefined) {
    if (option.priceSelection.query.modelId !== modelId) return undefined
    const input = resolvePrice(
      { ...option.priceSelection.query, dimension: 'input_token' },
      option.priceSelection.revisions,
    )
    const output = resolvePrice(
      { ...option.priceSelection.query, dimension: 'output_token' },
      option.priceSelection.revisions,
    )
    if (input.status !== 'resolved' || output.status !== 'resolved') return undefined
    return {
      source: 'deployment_option',
      recordedName: option.model,
      recordPurpose: 'calculation',
      modelId,
      inputPerMillion: money(input.rateUsd),
      outputPerMillion: money(output.rateUsd),
      priceRevisionId: input.price.id,
      outputPriceRevisionId: output.price.id,
      sourceRef: input.price.id,
      option: ref,
    }
  }
  const { inputPerMillion, outputPerMillion } = option.pricing
  if (inputPerMillion === undefined || outputPerMillion === undefined) {
    return undefined
  }
  return {
    source: 'deployment_option',
    recordedName: option.model,
    inputPerMillion: money(inputPerMillion),
    outputPerMillion: money(outputPerMillion),
    ...(modern
      ? option.priceReferences !== undefined && option.priceReferences.modelId === modelId
        ? {
            recordPurpose: 'calculation' as const,
            modelId: option.priceReferences.modelId,
            priceRevisionId: option.priceReferences.inputPriceRevisionId,
            outputPriceRevisionId: option.priceReferences.outputPriceRevisionId,
          }
        : { recordPurpose: 'bundle_average' as const, priceRevisionId: null }
      : {}),
    ...sourceOf(option.pricing),
    option: ref,
  }
}

/** 정보용 과거 기록은 비교하지 않고, 같은 입력·출력 개정의 계산 가격만 비교한다. */
function calculationPriceAgreement(
  prices: readonly TokenPriceDto[],
): CatalogModelDto['priceAgreement'] {
  const current = prices.filter((price) => price.recordPurpose === 'calculation')
  if (current.length === 0) return 'none'
  const groups = new Map<string, TokenPriceDto>()
  for (const price of current) {
    const key = JSON.stringify([price.priceRevisionId, price.outputPriceRevisionId])
    const previous = groups.get(key)
    if (
      previous !== undefined &&
      (previous.inputPerMillion.amount !== price.inputPerMillion.amount ||
        previous.outputPerMillion.amount !== price.outputPerMillion.amount ||
        previous.inputPerMillion.currency !== price.inputPerMillion.currency ||
        previous.outputPerMillion.currency !== price.outputPerMillion.currency)
    )
      return 'inconsistent'
    groups.set(key, price)
  }
  return current.length === 1 ? 'single' : 'consistent'
}

/** GPU 대안의 단가다. 임대 대안은 단가 조건마다 행을 만들고, 단가가 없는 조건은 행을 만들지 않는다. */
function gpuOptionPrices(
  option: GpuOptionTemplate,
  ref: CatalogOptionRefDto,
  money: ToMoney,
): GpuPriceDto[] {
  const base = {
    option: ref,
    recordedName: option.model,
    hosting: option.hosting,
    hardware: option.hardware,
    gpusPerUnit: option.gpusPerUnit.value.toString(),
  }
  const { acquisition } = option
  if (acquisition.kind === 'purchase') {
    const purchase =
      option.priceSelection === undefined
        ? acquisition
        : resolveGpuAcquisition(
            acquisition,
            option.gpusPerUnit.value,
            option.priceSelection,
            Decimal.ZERO,
          )
    const unitPrice = unitPriceOf(purchase, money)
    return unitPrice === undefined
      ? []
      : [{ ...base, acquisition: 'purchase', ...unitPrice, ...sourceOf(purchase) }]
  }
  const prices =
    option.priceSelection === undefined
      ? acquisition.prices
      : RENTAL_PRICING_CONDITIONS.map(
          (pricingCondition) =>
            acquisition.prices.find((entry) => entry.pricingCondition === pricingCondition) ?? {
              pricingCondition,
            },
        )
  return prices.flatMap((original) => {
    const resolved =
      option.priceSelection === undefined
        ? undefined
        : resolveGpuAcquisition(
            { kind: 'rental', billingUnit: acquisition.billingUnit, ...original },
            option.gpusPerUnit.value,
            option.priceSelection,
            original.commitmentMonths ?? commitmentMonthsOf(original.pricingCondition),
          )
    const entry = resolved?.kind === 'rental' ? resolved : original
    const unitPrice = unitPriceOf(entry, money)
    return unitPrice === undefined
      ? []
      : [
          {
            ...base,
            acquisition: 'rental' as const,
            billingUnit: acquisition.billingUnit,
            pricingCondition: entry.pricingCondition,
            ...(entry.commitmentMonths === undefined
              ? {}
              : { commitmentMonths: entry.commitmentMonths.toString() }),
            ...(entry.upfrontPerUnit === undefined
              ? {}
              : { upfrontPerUnit: money(entry.upfrontPerUnit) }),
            ...(entry.billedHoursPerMonth === undefined
              ? {}
              : { billedHoursPerMonth: entry.billedHoursPerMonth.toString() }),
            ...unitPrice,
            ...sourceOf(entry),
          },
        ]
  })
}

/** GPU 1개 단가가 있으면 그 단가를, 없으면 구성 단위 단가를 사용한다. */
function unitPriceOf(
  entry: { readonly pricePerGpu?: Decimal; readonly pricePerUnit?: Decimal },
  money: ToMoney,
): Pick<GpuPriceDto, 'per' | 'price'> | undefined {
  if (entry.pricePerGpu !== undefined) {
    return { per: 'gpu', price: money(entry.pricePerGpu) }
  }
  return entry.pricePerUnit === undefined
    ? undefined
    : { per: 'unit', price: money(entry.pricePerUnit) }
}

function seatOptionPrices(
  option: SeatOptionTemplate,
  ref: CatalogOptionRefDto,
  money: ToMoney,
): SeatPriceDto[] {
  const { minimumSeats } = option
  return option.prices.map((entry) => ({
    option: ref,
    recordedName: option.model,
    billing: entry.billing,
    pricePerSeatPerMonth: money(entry.pricePerSeatPerMonth),
    ...(minimumSeats === undefined
      ? {}
      : { minimumSeats: { value: minimumSeats.value.toString(), ...sourceOf(minimumSeats) } }),
    ...sourceOf(entry),
  }))
}

function metricDto(metric: CatalogMetric): ModelMetricDto {
  return {
    kind: metric.kind,
    ...(metric.label === undefined ? {} : { label: metric.label }),
    value: metric.value,
    recordedName: metric.modelName,
    sourceRef: metric.sourceRef,
    ...(metric.measuredAt === undefined ? {} : { measuredAt: metric.measuredAt }),
  }
}

function profileDto({ modelName, ...fields }: CatalogProfile): ModelProfileDto {
  return { recordedName: modelName, ...fields }
}

/** 값이 있는 원본 위치와 설명만 속성으로 만든다. */
function sourceOf(value: { readonly sourceRef?: string; readonly note?: string }): {
  readonly sourceRef?: string
  readonly note?: string
} {
  return {
    ...(value.sourceRef === undefined ? {} : { sourceRef: value.sourceRef }),
    ...(value.note === undefined ? {} : { note: value.note }),
  }
}
