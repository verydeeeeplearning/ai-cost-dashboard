import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type {
  PublicEconomicInputReader,
  PublicEconomicCalculationInput,
  PublicEconomicReferenceRequest,
  PublishedPublicEconomicBindingReader,
} from '@/application/enterprise/ports/public-economic-references'
import type { ReviseEnterpriseEvidenceInput } from '@/application/enterprise/use-cases/revise-evidence'
import type { EvidenceRightsReviewInput } from '@/application/enterprise/use-cases/review-source-rights'
import {
  assertPublicEconomicReferenceMetadata,
  type PublicEconomicReferenceMetadata,
} from '@/domain/enterprise/public-economic-reference'
import { priceRevisionOf } from '@/domain/platform/catalog/price-revision'
import { EcosBaseRateReference, prepareEcosBaseRateSource } from './ecos-base-rate-reference'
import { PlatformError } from '@/application/platform/platform-errors'
import { BundledPublicEconomicRegistry } from './bundled-public-economic-registry'
import {
  PinnedBenchmarkEconomicRegistry,
  preparePinnedCapacityBenchmarkSource,
} from './pinned-benchmark-economic-registry'
import { KepcoPublicElectricityLeaf } from './kepco-public-electricity-leaf'
import {
  AwsPublicGpuEconomicRegistry,
  prepareAwsPublicGpuSources,
} from './aws-public-gpu-economic-registry'
import {
  MoelPublishedLaborReference,
  prepareMoelPublishedLaborSource,
} from './moel-published-labor-reference'
import { publishedPublicEconomicSourceMarker } from './published-public-economic-source-marker'
import {
  AwsPriceListGpuRegistry,
  prepareAwsPriceListGpuSource,
} from './aws-price-list-gpu-registry'
export { publishedPublicEconomicSourceMarker } from './published-public-economic-source-marker'
import api from '../reference-data/public-economic/gemini-api-2026-10-11.json'
import {
  ClaudeApiPublicReference,
  prepareClaudeApiPublicSource,
  CLAUDE_API_REVISION_ID,
  claudeApiPublicAttribution,
} from './claude-api-public-reference'
import fx from '../reference-data/public-economic/ecb-fx-2026-10-09.json'
import fxOctober15 from '../reference-data/public-economic/ecb-fx-2026-10-15.json'
import {
  HistoricalKepcoPublicReference,
  prepareHistoricalKepcoPublicSource,
} from './historical-kepco-public-reference'

const hash = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
const documents = [api, fx, fxOctober15] as const
export function publishedPublicEconomicAttribution(metadata: PublicEconomicReferenceMetadata) {
  if (metadata.revisionId === CLAUDE_API_REVISION_ID) return claudeApiPublicAttribution(metadata)
  const doc = documents.find(
    (value) => value.revisionId === metadata.revisionId && value.kind === metadata.kind,
  )
  if (!doc || hash(doc) !== metadata.normalizedHash || metadata.sourceRevisionId === null)
    throw new PlatformError('INTEGRITY_VIOLATION')
  return {
    revisionId: doc.revisionId,
    sourceRevisionId: metadata.sourceRevisionId,
    publisher: doc.publisher,
    sourceLocation: doc.sourceLocation,
    attribution: doc.license.attribution,
    licenseEvidenceLocation: doc.license.evidenceLocation,
    licenseLocation: doc.license.licenseLocation,
    licenseName: doc.license.name,
    observedAt: doc.observedAt,
    retrievedAt: doc.retrievedAt,
    effectivePeriod: null,
    excludedCostComponents: doc.excludedCostComponents,
    restrictions: doc.license.restrictions,
  } as const
}

/** 등록 입력만 준비합니다. 출처·권리·상태의 쓰기는 기존 공개 evidence 명령이 수행합니다. */
export function preparePublishedPublicEconomicSources(): readonly {
  readonly revisionId: string
  readonly normalizedHash: string
  readonly source: ReviseEnterpriseEvidenceInput
  readonly rights: EvidenceRightsReviewInput
}[] {
  const plans = documents.map(
    (doc): ReturnType<typeof preparePublishedPublicEconomicSources>[number] => ({
      revisionId: doc.revisionId,
      normalizedHash: hash(doc),
      source: {
        sourceId: null,
        expected: { revisionId: null, generation: 0 },
        correction: null,
        fields: {
          sourceKind: doc.kind === 'api_price' ? 'official_price' : 'public_statistics',
          publisher: doc.publisher,
          sourceLocation: doc.sourceLocation,
          accessMethod: 'link',
          sourceUnit: doc.unit,
          sourceSchemaVersion: publishedPublicEconomicSourceMarker(doc.revisionId, hash(doc)),
          catalogSourceId: null,
        },
      },
      rights: {
        evidenceLocation: doc.license.evidenceLocation,
        permissions: {
          read: 'allowed',
          store: 'allowed',
          process: 'allowed',
          internal_report: 'allowed',
          external_report: 'allowed',
          redistribute: 'allowed',
        },
        validFrom: null,
        validUntil: null,
        attribution: doc.license.attribution,
        restrictions: doc.license.restrictions,
      },
    }),
  )
  return [
    ...plans,
    prepareMoelPublishedLaborSource(),
    ...prepareAwsPublicGpuSources(),
    prepareAwsPriceListGpuSource(),
    prepareHistoricalKepcoPublicSource(),
    prepareEcosBaseRateSource(),
    prepareClaudeApiPublicSource(),
    preparePinnedCapacityBenchmarkSource(),
  ]
}

/** 기존 배포 파일을 보존하고 새 자료를 합성합니다. DB 등록이 없으면 sourceRevisionId는 null입니다. */
export class PublishedPublicEconomicRegistry implements PublicEconomicInputReader {
  private readonly additions: readonly PublicEconomicInputReader[]
  constructor(
    private readonly bindings: PublishedPublicEconomicBindingReader,
    private readonly legacy: PublicEconomicInputReader = new BundledPublicEconomicRegistry(),
  ) {
    this.additions = [
      new PinnedBenchmarkEconomicRegistry(bindings),
      new ClaudeApiPublicReference(bindings),
      new MoelPublishedLaborReference({ bindings }),
      new KepcoPublicElectricityLeaf(bindings),
      new AwsPublicGpuEconomicRegistry(bindings),
      new AwsPriceListGpuRegistry(bindings),
      new HistoricalKepcoPublicReference(bindings),
      new EcosBaseRateReference(bindings),
    ]
  }
  async list() {
    const inventory = await this.legacy.list()
    const additions = (await Promise.all(this.additions.map((reader) => reader.list()))).flat()
    return inventory.map((row) => {
      const docs = documents.filter((value) => value.kind === row.kind)
      const added = additions.filter((value) => value.kind === row.kind)
      if (!docs.length && !added.length) return row
      return {
        ...row,
        availability: 'fixed_reference' as const,
        revisions: [
          ...row.revisions,
          ...docs.map((doc) => ({
            revisionId: doc.revisionId,
            itemCount: doc.kind === 'api_price' ? api.models.length * 2 : 1,
            normalizedHash: hash(doc),
          })),
          ...added.flatMap((value) => value.revisions),
        ],
        limitations: [
          ...(row.availability === 'fixed_reference' ? row.limitations : []),
          ...added.flatMap((value) => value.limitations),
          '새 공개 snapshot도 DB 출처·현재 권리 등록과 명시적인 기간 가정이 필요합니다.',
        ],
      }
    })
  }
  async listFixedItems(request: Parameters<PublicEconomicInputReader['listFixedItems']>[0]) {
    if (!Number.isSafeInteger(request.limit) || request.limit < 1 || request.limit > 201)
      throw new PlatformError('MALFORMED_REQUEST')
    const doc = documents.find(
      (value) => value.kind === request.kind && value.revisionId === request.revisionId,
    )
    if (!doc) {
      for (const reader of this.additions) {
        const items = await reader.listFixedItems(request)
        if (items.length) return items
      }
      return this.legacy.listFixedItems(request)
    }
    const ids =
      doc.kind === 'api_price'
        ? api.models.flatMap((model) =>
            ['input_token', 'output_token'].map((dimension) => `${model.model}:${dimension}`),
          )
        : [(doc as typeof fx).crossReference.itemId]
    const result: PublicEconomicReferenceRequest[] = []
    for (const itemId of ids.toSorted()) {
      const metadata = await this.readFixed({
        kind: request.kind,
        revisionId: request.revisionId,
        itemId,
      })
      if (
        !metadata ||
        Object.entries(request.conditions).some(
          ([key, value]) => metadata.conditions[key] !== value,
        )
      )
        continue
      result.push({
        kind: request.kind,
        revisionId: request.revisionId,
        itemId,
        expectedNormalizedHash: hash(doc),
      })
      if (result.length === request.limit) break
    }
    return result
  }
  async readFixed(
    request: PublicEconomicReferenceRequest,
  ): Promise<PublicEconomicReferenceMetadata | null> {
    const doc = documents.find(
      (value) => value.kind === request.kind && value.revisionId === request.revisionId,
    )
    if (!doc) {
      for (const reader of this.additions) {
        const value = await reader.readFixed(request)
        if (value) return value
      }
      return this.legacy.readFixed(request)
    }
    const model = api.models.find(
      (value) =>
        request.itemId === `${value.model}:input_token` ||
        request.itemId === `${value.model}:output_token`,
    )
    if (
      doc.kind === 'api_price'
        ? !model
        : request.itemId !== (doc as typeof fx).crossReference.itemId
    )
      return null
    const normalizedHash = hash(doc)
    if (
      request.expectedNormalizedHash !== undefined &&
      request.expectedNormalizedHash !== normalizedHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const sourceRevisionId = await this.bindings.findSourceRevision(
      publishedPublicEconomicSourceMarker(doc.revisionId, normalizedHash),
    )
    const value: PublicEconomicReferenceMetadata = {
      kind: doc.kind === 'api_price' ? 'api_price' : 'exchange_rate',
      revisionId: doc.revisionId,
      itemId: request.itemId,
      sourceRevisionId,
      sourceKind: doc.kind === 'api_price' ? 'official_price' : 'public_statistics',
      publisher: doc.publisher,
      sourceLocation: doc.sourceLocation,
      timestamps: {
        retrievedAt: doc.retrievedAt,
        observedAt: doc.observedAt,
        publishedAt: doc.publishedAt,
      },
      effectivePeriod: null,
      sourcePeriod: null,
      normalizedHash,
      rawBytesHash: null,
      parserVersion: 'official-public-facts/1',
      unit: doc.unit,
      currency: doc.currency,
      syntheticDependency: false,
      coverage: 'partial',
      missingScope: doc.excludedCostComponents,
      conditions:
        doc.kind === 'api_price'
          ? {
              provider: api.provider,
              model: model!.model,
              channel: api.channel,
              billingMode: api.billingMode,
              dimension: request.itemId.endsWith(':input_token') ? 'input_token' : 'output_token',
            }
          : {
              baseCurrency: 'USD',
              quoteCurrency: 'KRW',
              derivation: 'cross_rate_from_EUR_quotes',
              usage: 'information_reference',
            },
    }
    assertPublicEconomicReferenceMetadata(value)
    return value
  }
  async readInput(
    request: PublicEconomicReferenceRequest,
  ): Promise<PublicEconomicCalculationInput | null> {
    const doc = documents.find(
      (value) => value.kind === request.kind && value.revisionId === request.revisionId,
    )
    if (!doc) {
      for (const reader of this.additions) {
        const value = await reader.readInput(request)
        if (value) return value
      }
      return this.legacy.readInput(request)
    }
    const metadata = await this.readFixed(request)
    if (!metadata) return null
    const fixed = {
      revisionId: metadata.revisionId,
      itemId: metadata.itemId,
      normalizedHash: metadata.normalizedHash,
    }
    const id = `${metadata.revisionId}:${metadata.itemId}`
    if (doc.kind === 'exchange_rate') {
      const reference = doc as typeof fx
      return {
        kind: 'exchange_rate',
        fixed,
        reference: {
          id,
          contentHash: hash({
            fixed,
            quotes: reference.quotesAgainstEUR,
            crossReference: reference.crossReference,
          }),
          sourceRef: reference.sourceLocation,
          asOf: reference.observedAt,
          from: 'USD',
          to: 'KRW',
          baseUnits: reference.crossReference.baseUnits,
          quoteAmount: reference.crossReference.quoteAmount,
          syntheticDependency: false,
        },
      }
    }
    const model = api.models.find((value) => value.model === metadata.conditions.model)!
    const dimension =
      metadata.conditions.dimension === 'input_token'
        ? ('input_token' as const)
        : ('output_token' as const)
    const value = {
      id,
      scope: { kind: 'public' as const },
      logicalKey: id,
      modelId: model.model,
      optionId: model.model,
      provider: api.provider,
      channel: api.channel,
      region: null,
      dimension,
      unitQuantity: '1000000',
      rate: model[dimension],
      currency: 'USD',
      conditions: {},
      effectiveFrom: null,
      effectiveUntil: null,
      effectiveDateStatus: 'unknown' as const,
      evidenceIds: [id],
      conversionFxRevisionId: null,
    }
    return {
      kind: 'api_price',
      fixed,
      price: priceRevisionOf({ ...value, contentHash: hash(value) }),
      assumption: {
        policy: 'observed_snapshot/1',
        effectivePeriod: null,
        observedAt: api.observedAt,
        retrievedAt: api.retrievedAt,
        excludedCostComponents: api.excludedCostComponents,
      },
    }
  }
}
