import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  PublicEconomicInputReader,
  PublishedPublicEconomicBindingReader,
  PublicEconomicReferenceRequest,
  PublicEconomicCalculationInput,
} from '@/application/enterprise/ports/public-economic-references'
import type { ReviseEnterpriseEvidenceInput } from '@/application/enterprise/use-cases/revise-evidence'
import type { EvidenceRightsReviewInput } from '@/application/enterprise/use-cases/review-source-rights'
import {
  assertPublicEconomicReferenceMetadata,
  type PublicEconomicReferenceMetadata,
} from '@/domain/enterprise/public-economic-reference'
import { priceRevisionOf, type PriceConditions } from '@/domain/platform/catalog/price-revision'
import { Decimal } from '@/domain/value-objects/decimal'
import raw from '../reference-data/public-economic/claude-api-2026-10-16.json'
import { publishedPublicEconomicSourceMarker } from './published-public-economic-source-marker'

const rate = z.string().refine((v) => {
  try {
    return !Decimal.parse(v).isNegative()
  } catch {
    return false
  }
})
const document = z
  .strictObject({
    format: z.literal('official-api-price-facts/1'),
    revisionId: z.string(),
    publisher: z.string(),
    sourceLocation: z.url(),
    retrievedAt: z.iso.datetime(),
    observedAt: z.iso.datetime(),
    effectivePeriod: z.null(),
    currency: z.literal('USD'),
    unitQuantity: z.literal('1000000'),
    provider: z.literal('anthropic'),
    channel: z.literal('direct'),
    region: z.literal('global'),
    models: z
      .array(
        z.strictObject({
          model: z.string(),
          name: z.string(),
          input: rate,
          output: rate,
          cacheRead: rate,
          cacheWrite300: rate,
          cacheWrite3600: rate,
          batchInput: rate,
          batchOutput: rate,
        }),
      )
      .length(2),
    excludedCostComponents: z.array(z.string()),
    attribution: z.string(),
    rightsScope: z.string(),
    restrictions: z.array(z.string()),
  })
  .parse(raw)
const hash = (v: unknown) => createHash('sha256').update(canonicalJson(v)).digest('hex')
export const CLAUDE_API_REVISION_ID = document.revisionId
export const CLAUDE_API_NORMALIZED_HASH = hash(document)

export function claudeApiPublicAttribution(metadata: PublicEconomicReferenceMetadata) {
  if (
    metadata.kind !== 'api_price' ||
    metadata.revisionId !== document.revisionId ||
    metadata.normalizedHash !== CLAUDE_API_NORMALIZED_HASH ||
    metadata.sourceRevisionId === null ||
    metadata.sourceLocation !== document.sourceLocation ||
    metadata.publisher !== document.publisher
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return {
    revisionId: document.revisionId,
    sourceRevisionId: metadata.sourceRevisionId,
    publisher: document.publisher,
    sourceLocation: document.sourceLocation,
    attribution: document.attribution,
    licenseEvidenceLocation: document.sourceLocation,
    licenseLocation: document.sourceLocation,
    licenseName: '공개 가격 수치 참조; 문서 본문 라이선스 미확인',
    observedAt: document.observedAt,
    retrievedAt: document.retrievedAt,
    effectivePeriod: null,
    excludedCostComponents: document.excludedCostComponents,
    restrictions: [document.rightsScope, ...document.restrictions],
  } as const
}

const rates = [
  ['input', 'input_token', false, null],
  ['output', 'output_token', false, null],
  ['cacheRead', 'cache_read', false, null],
  ['cacheWrite300', 'cache_write', false, 300],
  ['cacheWrite3600', 'cache_write', false, 3600],
  ['batchInput', 'input_token', true, null],
  ['batchOutput', 'output_token', true, null],
] as const
const items = document.models.flatMap((model) =>
  rates.map(([field, dimension, batch, ttl]) => ({
    model: model.model,
    modelName: model.name,
    dimension,
    batch,
    ttl,
    rate: model[field],
    itemId: `${model.model}:${dimension}:${batch ? 'batch' : 'standard'}${ttl === null ? '' : `:ttl${ttl}`}`,
  })),
)

export function prepareClaudeApiPublicSource(): {
  revisionId: string
  normalizedHash: string
  source: ReviseEnterpriseEvidenceInput
  rights: EvidenceRightsReviewInput
} {
  return structuredClone({
    revisionId: document.revisionId,
    normalizedHash: CLAUDE_API_NORMALIZED_HASH,
    source: {
      sourceId: null,
      expected: { revisionId: null, generation: 0 },
      correction: null,
      fields: {
        sourceKind: 'official_price',
        publisher: document.publisher,
        sourceLocation: document.sourceLocation,
        accessMethod: 'link',
        sourceUnit: 'USD/1M tokens',
        catalogSourceId: null,
        sourceSchemaVersion: publishedPublicEconomicSourceMarker(
          document.revisionId,
          CLAUDE_API_NORMALIZED_HASH,
        ),
      },
    },
    rights: {
      evidenceLocation: document.sourceLocation,
      permissions: {
        read: 'allowed',
        store: 'allowed',
        process: 'allowed',
        internal_report: 'allowed',
        external_report: 'allowed',
        redistribute: 'unconfirmed',
      },
      validFrom: null,
      validUntil: null,
      attribution: document.attribution,
      restrictions: [document.rightsScope, ...document.restrictions],
    },
  })
}

/** 수치·조건을 읽는 경로입니다. 현재 이용권은 기존 공개 접근 유스케이스에서 검사합니다. */
export class ClaudeApiPublicReference implements PublicEconomicInputReader {
  constructor(private readonly bindings: PublishedPublicEconomicBindingReader) {}
  async list() {
    return [
      {
        kind: 'api_price' as const,
        availability: 'fixed_reference' as const,
        revisions: [
          {
            revisionId: document.revisionId,
            itemCount: items.length,
            normalizedHash: CLAUDE_API_NORMALIZED_HASH,
          },
        ],
        limitations: [...document.excludedCostComponents, ...document.restrictions],
      },
    ]
  }
  async readFixed(
    request: PublicEconomicReferenceRequest,
  ): Promise<PublicEconomicReferenceMetadata | null> {
    if (request.kind !== 'api_price' || request.revisionId !== document.revisionId) return null
    const item = items.find((v) => v.itemId === request.itemId)
    if (!item) return null
    if (
      request.expectedNormalizedHash !== undefined &&
      request.expectedNormalizedHash !== CLAUDE_API_NORMALIZED_HASH
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const value: PublicEconomicReferenceMetadata = {
      kind: 'api_price',
      revisionId: document.revisionId,
      itemId: item.itemId,
      sourceRevisionId: await this.bindings.findSourceRevision(
        publishedPublicEconomicSourceMarker(document.revisionId, CLAUDE_API_NORMALIZED_HASH),
      ),
      sourceKind: 'official_price',
      publisher: document.publisher,
      sourceLocation: document.sourceLocation,
      timestamps: {
        retrievedAt: document.retrievedAt,
        observedAt: document.observedAt,
        publishedAt: null,
      },
      effectivePeriod: null,
      sourcePeriod: null,
      normalizedHash: CLAUDE_API_NORMALIZED_HASH,
      rawBytesHash: null,
      parserVersion: 'official-api-price-facts/1',
      unit: 'USD/1M tokens',
      currency: document.currency,
      syntheticDependency: false,
      coverage: 'partial',
      missingScope: document.excludedCostComponents,
      conditions: {
        provider: document.provider,
        channel: document.channel,
        region: document.region,
        model: item.model,
        modelName: item.modelName,
        dimension: item.dimension,
        billingMode: item.batch
          ? 'batch_paid_text'
          : item.dimension.startsWith('cache_')
            ? 'prompt_caching'
            : 'standard_paid_text',
        batch: String(item.batch),
        cacheTtlSeconds: item.ttl === null ? 'not_applicable' : String(item.ttl),
      },
    }
    assertPublicEconomicReferenceMetadata(value)
    return structuredClone(value)
  }
  async listFixedItems(request: Parameters<PublicEconomicInputReader['listFixedItems']>[0]) {
    if (!Number.isSafeInteger(request.limit) || request.limit < 1 || request.limit > 201)
      throw new PlatformError('MALFORMED_REQUEST')
    if (request.kind !== 'api_price' || request.revisionId !== document.revisionId) return []
    const result: PublicEconomicReferenceRequest[] = []
    for (const item of items.toSorted((a, b) => a.itemId.localeCompare(b.itemId))) {
      const metadata = await this.readFixed({ ...request, itemId: item.itemId })
      if (
        !metadata ||
        Object.entries(request.conditions).some(
          ([key, value]) => metadata.conditions[key] !== value,
        )
      )
        continue
      result.push({
        kind: 'api_price',
        revisionId: document.revisionId,
        itemId: item.itemId,
        expectedNormalizedHash: CLAUDE_API_NORMALIZED_HASH,
      })
      if (result.length === request.limit) break
    }
    return result
  }
  async readInput(
    request: PublicEconomicReferenceRequest,
  ): Promise<PublicEconomicCalculationInput | null> {
    const metadata = await this.readFixed(request)
    if (!metadata) return null
    const item = items.find((row) => row.itemId === metadata.itemId)!
    const id = `${document.revisionId}:${item.itemId}`
    const conditions: PriceConditions = {
      batch: item.batch,
      ...(item.ttl === null ? {} : { cacheTtlSeconds: item.ttl }),
    }
    const price = {
      id,
      logicalKey: id,
      scope: { kind: 'public' as const },
      modelId: item.model,
      optionId: item.model,
      provider: document.provider,
      channel: document.channel,
      region: null,
      dimension: item.dimension,
      unitQuantity: document.unitQuantity,
      rate: item.rate,
      currency: document.currency,
      conditions,
      effectiveFrom: null,
      effectiveUntil: null,
      effectiveDateStatus: 'unknown' as const,
      evidenceIds: [id],
      conversionFxRevisionId: null,
    }
    return {
      kind: 'api_price',
      fixed: {
        revisionId: document.revisionId,
        itemId: item.itemId,
        normalizedHash: CLAUDE_API_NORMALIZED_HASH,
      },
      price: priceRevisionOf({ ...price, contentHash: hash(price) }),
      assumption: {
        policy: 'observed_snapshot/1',
        effectivePeriod: null,
        observedAt: document.observedAt,
        retrievedAt: document.retrievedAt,
        excludedCostComponents: document.excludedCostComponents,
      },
    }
  }
}
