import { ApplicationError, valueOrThrow } from '@/application/errors'
import type { Hasher } from '@/application/ports/hasher'
import { toResultDocument } from '@/application/mappers/result-document'
import { resultSummaryOf } from '@/application/platform/calculation/result-summary'
import type { ImpactSummary } from '@/application/platform/ports/change-sets'
import type {
  CompiledRelease,
  CompileReleaseRequest,
  CompileReleaseResult,
  ImpactEstimator,
  ReleaseCompiler,
  ReleaseDocumentSource,
} from '@/application/platform/ports/release-compiler'
import {
  pinnedPrices,
  validateModelCatalogPrices,
} from '@/application/reference-data/validate-model-catalog-prices'
import type { ReferenceRelease } from '@/application/reference-data/reference-release'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { reportOf } from '@/application/use-cases/build-report'
import { sameMarket } from '@/domain/value-objects/vendor-price-key'
import { resolvePrice, type PriceSelection } from '@/domain/platform/catalog/resolve-price'
import type {
  ModelRegistration,
  ApiOptionUpsert,
} from '@/domain/platform/publication/catalog-changes'
import { CreateDefaultScenario } from '@/application/use-cases/create-default-scenario'
import { DomainError } from '@/domain/errors/domain-error'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import { PlatformDomainError } from '@/domain/platform/platform-error'
import { JsonModelCatalogRepository } from '@/infrastructure/reference-data/json-model-catalog-repository'
import {
  JsonReferenceDataRepository,
  parseReferenceRelease,
} from '@/infrastructure/reference-data/json-reference-data-repository'

type JsonObject = Record<string, unknown>
interface SelectionDocument {
  readonly query: JsonObject
  readonly revisions: readonly PriceRevision[]
}

/** 계산 가격 선택의 개정을 바꿀 때 기존 개정과 같아야 하는 식별 값이다. 금액·조건·적용일만 바꿀 수 있다. */
const IDENTITY_FIELDS = [
  'modelId',
  'optionId',
  'provider',
  'channel',
  'region',
  'dimension',
] as const satisfies readonly (keyof PriceRevision)[]

/** 컴파일을 멈추고 사용자에게 보여 줄 사유다. */
class CompileFailure extends Error {}

function detailOf(error: unknown): string | null {
  if (error instanceof CompileFailure) return error.message
  if (error instanceof ApplicationError) {
    const issues = error.issues
      .slice(0, 3)
      .map((issue) => `${issue.path}: ${issue.message}`)
      .join('; ')
    return issues === '' ? error.message : `${error.message} ${issues}`
  }
  if (error instanceof DomainError || error instanceof PlatformDomainError) return error.message
  return null
}

async function catalogOf(releaseId: string, document: unknown) {
  return new JsonModelCatalogRepository({ [releaseId]: async () => document }).getCatalog(releaseId)
}

/**
 * 기반 릴리스의 원문에 다음 버전의 가격 항목을 반영해 형식 3 문서를 만든다. 배포 대안의 계산 가격 선택은 같은 논리
 * 키의 새 개정으로 바꾸고, 기존 파서와 목록·계산 단가 일치 검사로 확인한다. 계산에 사용하는 항목을 빼면 실패한다.
 */
export class DocumentReleaseCompiler implements ReleaseCompiler {
  constructor(private readonly source: ReleaseDocumentSource) {}

  async knownModelIds(baseReleaseId: string): Promise<ReadonlySet<string>> {
    const documents = await this.source.read(baseReleaseId)
    if (documents === null) return new Set()
    const catalog = await catalogOf(baseReleaseId, documents.modelCatalogDocument)
    return new Set(catalog.models.map((model) => model.id))
  }

  async compile(request: CompileReleaseRequest): Promise<CompileReleaseResult> {
    const documents = await this.source.read(request.baseReleaseId)
    if (documents === null) return { ok: false, detail: '기반 버전을 읽을 수 없다.' }
    try {
      return { ok: true, release: await this.build(request, documents) }
    } catch (error) {
      const detail = detailOf(error)
      if (detail === null) throw error
      return { ok: false, detail }
    }
  }

  private async build(
    request: CompileReleaseRequest,
    documents: { readonly releaseDocument: unknown; readonly modelCatalogDocument: unknown },
  ): Promise<CompiledRelease> {
    let base = documents.releaseDocument as JsonObject & { deploymentOptions: JsonObject[] }
    const definitions = request.definitionChanges ?? []
    const baseCatalog = documents.modelCatalogDocument as JsonObject
    const models = new Map(
      (baseCatalog.models as ModelRegistration[]).map((model) => [model.id, model]),
    )
    let inheritedRecords: JsonObject[] = []
    for (const revision of request.modelIdentity?.models ?? [])
      models.set(revision.model.id, revision.model)
    if (
      request.inheritedDefinitionReleaseId != null &&
      request.inheritedDefinitionReleaseId !== request.baseReleaseId
    ) {
      const inherited = await this.source.read(request.inheritedDefinitionReleaseId)
      if (inherited === null) throw new CompileFailure('이전 계약의 공급 대안을 읽을 수 없다.')
      const options = (inherited.releaseDocument as { deploymentOptions: JsonObject[] })
        .deploymentOptions
      const ids = new Set(base.deploymentOptions.map((option) => option.id))
      inheritedRecords = (
        (inherited.modelCatalogDocument as JsonObject).priceRecords as JsonObject[]
      ).filter((record) => record.recordPurpose === 'calculation' && !ids.has(record.optionId))
      base = {
        ...base,
        deploymentOptions: [
          ...base.deploymentOptions,
          ...options.filter((option) => !ids.has(option.id)),
        ],
      }
    }
    const definedIds = new Set<string>()
    for (const change of definitions) {
      if (definedIds.has(change.logicalKey))
        throw new CompileFailure('모델·공급 대안 ID가 중복되었다.')
      definedIds.add(change.logicalKey)
      if (change.action !== 'upsert_model') continue
      const existing = models.get(change.model.id)
      if (
        existing !== undefined &&
        (existing.name !== change.model.name || existing.company !== change.model.company)
      )
        throw new CompileFailure('기존 모델 ID에 다른 모델 정체성을 등록할 수 없다.')
      models.set(change.model.id, change.model)
    }
    const byKey = new Map(request.prices.map((price) => [price.logicalKey, price]))
    const replaced = new Map<string, PriceRevision>()
    const used = new Set<string>()
    const deploymentOptions = base.deploymentOptions.map((option) => {
      const selection = option.priceSelection as SelectionDocument | undefined
      if (selection === undefined) return option
      const revisions = selection.revisions.map((revision) => {
        const next = byKey.get(revision.logicalKey)
        if (next === undefined)
          throw new CompileFailure(
            `계산에 사용하는 가격 항목(${revision.logicalKey})을 다음 버전에서 뺄 수 없다.`,
          )
        for (const field of IDENTITY_FIELDS)
          if (next[field] !== revision[field])
            throw new CompileFailure(
              `계산 가격(${revision.logicalKey})의 ${field} 값이 기존 개정과 다르다. 새 논리 키로 추가한다.`,
            )
        if (!sameMarket(next.market, revision.market))
          throw new CompileFailure(
            `계산 가격(${revision.logicalKey})의 시장 차원(판매 경로·양자화·서비스 등급·가격 종류)이 기존 개정과 다르다. 새 논리 키로 추가한다.`,
          )
        used.add(revision.logicalKey)
        if (next.id !== revision.id) replaced.set(revision.id, next)
        return next
      })
      const vendorPrices = otherVendorPrices(request.prices, option.id as string, selection)
      for (const price of vendorPrices) used.add(price.logicalKey)
      // 공개 발행의 가격 조회에는 계약 정책이 없고, 조직 발행은 변경 세트의 계약 정책을 모든 조회에 고정한다.
      const query: JsonObject = { ...selection.query, scope: request.scope }
      if (request.contractPolicy === null) delete query.contractPolicy
      else query.contractPolicy = request.contractPolicy
      return { ...option, priceSelection: { query, revisions: [...revisions, ...vendorPrices] } }
    })
    const addedRecords: JsonObject[] = []
    for (const change of definitions) {
      if (change.action !== 'upsert_api_option') continue
      if (deploymentOptions.some(({ id }) => id === change.option.id))
        throw new CompileFailure('기존 대안 ID를 신규 공급 대안에 재사용할 수 없다.')
      const { option, record, revisions } = registeredApiOption(change, models, request)
      deploymentOptions.push(option)
      addedRecords.push(record)
      for (const price of revisions) used.add(price.logicalKey)
    }
    const releaseDocument = {
      ...base,
      schemaVersion: 3,
      releaseId: request.releaseId,
      ...(request.title === undefined ? {} : { title: request.title }),
      ...(request.priceAsOf === undefined ? {} : { priceAsOf: request.priceAsOf }),
      deploymentOptions,
      publication: {
        scope: request.scope,
        basePublicReleaseId: request.basePublicReleaseId,
        contractPolicy: request.contractPolicy,
        referenceRevisionIds: [
          ...request.prices.map((price) => price.id),
          ...(request.carriedRevisionIds ?? []),
        ],
      },
    }
    const release = parseReferenceRelease(releaseDocument)
    const modelCatalogDocument = catalogWithRevisions(
      definitions.length === 0 && (request.modelIdentity?.models.length ?? 0) === 0
        ? baseCatalog
        : {
            ...baseCatalog,
            schemaVersion: 3,
            models: [...models.values()],
            priceRecords: [
              ...(baseCatalog.priceRecords as JsonObject[]).map((record) =>
                baseCatalog.schemaVersion === 1
                  ? { ...record, recordPurpose: 'historical', priceRevisionId: null }
                  : record,
              ),
              ...addedRecords,
              ...inheritedRecords,
            ],
          },
      request.releaseId,
      replaced,
      release,
    )
    const catalog = await catalogOf(request.releaseId, modelCatalogDocument)
    validateModelCatalogPrices(release, catalog)
    return {
      releaseId: request.releaseId,
      releaseDocument,
      modelCatalogDocument,
      usedLogicalKeys: [...used].sort(),
    }
  }
}

/** 신모델의 정확한 입력·출력 개정이 모두 확인된 공급 경로만 계산 대안으로 만든다. */
function registeredApiOption(
  change: ApiOptionUpsert,
  models: ReadonlyMap<string, ModelRegistration>,
  request: CompileReleaseRequest,
) {
  const model = models.get(change.option.modelId)
  if (model === undefined || model.qualityTier === null || model.weights === null)
    throw new CompileFailure('미등록·미분류 모델은 계산 대안으로 생성할 수 없다.')
  const route = change.option
  const revisions = request.prices.filter(
    (price) =>
      price.optionId === route.id &&
      price.modelId === model.id &&
      price.provider === route.provider &&
      price.channel === route.channel &&
      price.region === route.region &&
      sameMarket(price.market, route.market),
  )
  const query: PriceSelection['query'] = {
    scope: request.scope,
    modelId: model.id,
    optionId: route.id,
    provider: route.provider,
    channel: route.channel,
    region: route.region,
    valuationDate: request.valuationDate ?? request.priceAsOf ?? revisions[0]?.effectiveFrom ?? '',
    ...(route.market === undefined ? {} : { market: route.market }),
    ...(request.contractPolicy === null ? {} : { contractPolicy: request.contractPolicy }),
  }
  const input = resolvePrice({ ...query, dimension: 'input_token' }, revisions)
  const output = resolvePrice({ ...query, dimension: 'output_token' }, revisions)
  if (input.status !== 'resolved' || output.status !== 'resolved')
    throw new CompileFailure('신규 공급 대안의 같은 조건 입력·출력 가격 개정을 확인해야 한다.')
  const record = {
    modelName: model.name,
    source: 'published_price',
    recordPurpose: 'calculation',
    modelId: model.id,
    optionId: route.id,
    inputPerMillion: input.rateUsd.toString(),
    outputPerMillion: output.rateUsd.toString(),
    priceRevisionId: input.price.id,
    outputPriceRevisionId: output.price.id,
    sourceRef: input.price.evidenceIds.join(', '),
  }
  const option: JsonObject = {
    id: route.id,
    name: route.name,
    kind: 'api',
    model: model.name,
    qualityTier: model.qualityTier,
    dataEnvironment: 'provider_managed',
    channel: model.weights,
    recurringCosts: [],
    bundledComponents: [],
    pricing: {},
    priceSelection: { query, revisions },
  }
  return { option, record, revisions }
}

/**
 * 같은 대안·모델의 다른 공급업체 가격이다(2D 7-5). 대안 ID가 같고, 가격 선택에 없는 논리 키이며, 공급업체·판매 경로·
 * 리전·시장 차원이 기본 조회 조건과 다른 개정만 추가한다. 기본 조회 조건과 같은 조건의 개정을 추가하면 기본 계산 가격이
 * 모호해지므로 추가하지 않는다. 추가한 개정은 시나리오가 공급업체 가격을 선택할 때만 계산에 사용한다.
 */
function otherVendorPrices(
  prices: readonly PriceRevision[],
  optionId: string,
  selection: SelectionDocument,
): PriceRevision[] {
  const query = selection.query as {
    readonly modelId?: string | null
    readonly provider?: string
    readonly channel?: string
    readonly region?: string | null
    readonly market?: PriceRevision['market']
  }
  const selected = new Set(selection.revisions.map(({ logicalKey }) => logicalKey))
  return prices.filter(
    (price) =>
      price.optionId === optionId &&
      price.modelId === (query.modelId ?? null) &&
      !selected.has(price.logicalKey) &&
      !(
        price.provider === query.provider &&
        price.channel === query.channel &&
        price.region === (query.region ?? null) &&
        sameMarket(price.market, query.market)
      ),
  )
}

/**
 * 모델 목록의 계산 가격 행이 바꾼 개정을 참조하면 새 개정 ID와 계산 단가로 바꾼다. 단가는 계산과 같은 정규화로
 * 구하며, 과거 기록과 묶음 평균은 정보용 기록이므로 그대로 보존한다.
 */
function catalogWithRevisions(
  catalog: JsonObject,
  releaseId: string,
  replaced: ReadonlyMap<string, PriceRevision>,
  release: ReferenceRelease,
): JsonObject {
  const records = catalog.priceRecords as JsonObject[] | undefined
  if (records === undefined) return { ...catalog, releaseId }
  return {
    ...catalog,
    releaseId,
    priceRecords: records.map((record) => {
      const inputId = record.priceRevisionId as string
      const outputId = record.outputPriceRevisionId as string
      if (
        record.recordPurpose !== 'calculation' ||
        (!replaced.has(inputId) && !replaced.has(outputId))
      )
        return record
      const nextInput = replaced.get(inputId)?.id ?? inputId
      const nextOutput = replaced.get(outputId)?.id ?? outputId
      const option = release.options.find((item) => item.id === record.optionId)
      const pair =
        option?.kind === 'api' && option.priceSelection !== undefined
          ? pinnedPrices(option, nextInput, nextOutput)
          : undefined
      if (pair === undefined)
        throw new CompileFailure(
          `목록의 계산 가격(${String(record.modelName)})을 새 개정의 계산 단가로 특정할 수 없다.`,
        )
      return {
        ...record,
        priceRevisionId: nextInput,
        outputPriceRevisionId: nextOutput,
        inputPerMillion: pair.input.toString(),
        outputPerMillion: pair.output.toString(),
      }
    }),
  }
}

/**
 * 기반 버전과 다음 버전으로 같은 기본 예시 시나리오를 계산해 누적 금액을 비교한다. 고객 프로젝트는 열지 않는다.
 * 계산 가격 선택에 연결되지 않은 변경 항목이 있거나 금액을 계산하지 못하면 불완전한 영향이다.
 */
export class EngineImpactEstimator implements ImpactEstimator {
  constructor(
    private readonly source: ReleaseDocumentSource,
    private readonly hasher: Hasher,
  ) {}

  async estimate(input: {
    readonly baseReleaseId: string
    readonly compiled: CompiledRelease
    readonly changedLogicalKeys: readonly string[]
  }): Promise<ImpactSummary> {
    const used = new Set(input.compiled.usedLogicalKeys)
    const uncoveredLogicalKeys = input.changedLogicalKeys.filter((key) => !used.has(key))
    const base = await this.source.read(input.baseReleaseId)
    const before =
      base === null ? null : await this.cumulative(input.baseReleaseId, base.releaseDocument)
    const after = await this.cumulative(input.compiled.releaseId, input.compiled.releaseDocument)
    return {
      complete:
        uncoveredLogicalKeys.length === 0 && before?.amount != null && after?.amount != null,
      scenarios: [
        {
          id: 'default',
          label: '기본 예시 시나리오',
          currency: after?.currency ?? before?.currency ?? '',
          before: before?.amount ?? null,
          after: after?.amount ?? null,
        },
      ],
      uncoveredLogicalKeys,
    }
  }

  private async cumulative(
    releaseId: string,
    document: unknown,
  ): Promise<{ readonly amount: string | null; readonly currency: string } | null> {
    try {
      const referenceData = new JsonReferenceDataRepository([document], releaseId)
      const scenario = valueOrThrow(
        await new CreateDefaultScenario({ referenceData }).execute(releaseId),
      )
      const prepared = await prepareScenario(scenario, { referenceData, hasher: this.hasher })
      const summary = resultSummaryOf(toResultDocument(reportOf(prepared), scenario))
      return { amount: summary.cumulative.amount, currency: summary.calculationCurrency }
    } catch (error) {
      if (detailOf(error) === null) throw error
      return null
    }
  }
}
