import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  PublicEconomicInputReader,
  PublicEconomicReferenceRequest,
  PublicEconomicCalculationInput,
  PublishedPublicEconomicBindingReader,
} from '@/application/enterprise/ports/public-economic-references'
import type { ReviseEnterpriseEvidenceInput } from '@/application/enterprise/use-cases/revise-evidence'
import type { EvidenceRightsReviewInput } from '@/application/enterprise/use-cases/review-source-rights'
import {
  assertPublicEconomicReferenceMetadata,
  type PublicEconomicReferenceMetadata,
} from '@/domain/enterprise/public-economic-reference'
import { priceRevisionOf } from '@/domain/platform/catalog/price-revision'
import { Decimal } from '@/domain/value-objects/decimal'
import raw from '../reference-data/public-economic/aws-ec2-tokyo-gpu-2026-10-11.json'
import { parseAwsGpuSnapshot } from '../persistence/aws-public-gpu-snapshot-schema'
import { publishedPublicEconomicSourceMarker } from './published-public-economic-source-marker'

const document = parseAwsGpuSnapshot(raw)
const hash = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
const normalizedHash = hash(document)
export function prepareAwsPublicGpuSources(): readonly {
  readonly revisionId: string
  readonly normalizedHash: string
  readonly source: ReviseEnterpriseEvidenceInput
  readonly rights: EvidenceRightsReviewInput
}[] {
  return [
    {
      revisionId: document.revisionId,
      normalizedHash,
      source: {
        sourceId: null,
        expected: { revisionId: null, generation: 0 },
        correction: null,
        fields: {
          sourceKind: 'official_price',
          publisher: document.publisher,
          sourceLocation: document.sourceLocation,
          accessMethod: 'link',
          sourceUnit: document.unit,
          sourceSchemaVersion: publishedPublicEconomicSourceMarker(
            document.revisionId,
            normalizedHash,
          ),
          catalogSourceId: null,
        },
      },
      rights: {
        evidenceLocation: document.reuseAssessment.evidenceLocation,
        permissions: { ...document.reuseAssessment.permissions },
        validFrom: null,
        validUntil: null,
        attribution: document.reuseAssessment.attribution,
        restrictions: [...document.reuseAssessment.restrictions],
      },
    },
  ]
}
export function awsPublicGpuAttribution(metadata: PublicEconomicReferenceMetadata) {
  if (
    metadata.kind !== 'gpu_price' ||
    metadata.revisionId !== document.revisionId ||
    metadata.normalizedHash !== normalizedHash ||
    metadata.sourceRevisionId === null ||
    !document.configurations.some((row) => row.itemId === metadata.itemId)
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return {
    revisionId: document.revisionId,
    sourceRevisionId: metadata.sourceRevisionId,
    publisher: document.publisher,
    sourceLocation: document.sourceLocation,
    attribution: document.reuseAssessment.attribution,
    licenseEvidenceLocation: document.reuseAssessment.evidenceLocation,
    licenseLocation: document.pricingTermsLocation,
    licenseName: '재사용 조건 미확인',
    observedAt: document.observedAt,
    retrievedAt: document.retrievedAt,
    effectivePeriod: null,
    excludedCostComponents: [...document.excludedCostComponents],
    restrictions: [...document.reuseAssessment.restrictions],
  } as const
}
/** 수치 자료를 읽을 뿐, DB 등록이나 현재 이용권·공급 가능성을 승인하지 않습니다. */
export class AwsPublicGpuEconomicRegistry implements PublicEconomicInputReader {
  constructor(private readonly bindings: PublishedPublicEconomicBindingReader) {}
  async list() {
    return [
      {
        kind: 'gpu_price' as const,
        availability: 'fixed_reference' as const,
        revisions: [
          {
            revisionId: document.revisionId,
            itemCount: document.configurations.length,
            normalizedHash,
          },
        ],
        limitations: [
          '공개 인스턴스 단가이며 고객 계약가·가용 용량·처리량은 확인하지 않았습니다.',
          '효력기간과 저장·처리·보고·재배포 권리는 미확인입니다.',
        ],
      },
    ]
  }
  async listFixedItems(request: Parameters<PublicEconomicInputReader['listFixedItems']>[0]) {
    if (!Number.isSafeInteger(request.limit) || request.limit < 1 || request.limit > 201)
      throw new PlatformError('MALFORMED_REQUEST')
    if (request.kind !== 'gpu_price' || request.revisionId !== document.revisionId) return []
    const items: PublicEconomicReferenceRequest[] = []
    for (const row of document.configurations.toSorted((a, b) =>
      a.itemId.localeCompare(b.itemId),
    )) {
      const metadata = await this.readFixed({
        kind: 'gpu_price',
        revisionId: document.revisionId,
        itemId: row.itemId,
      })
      if (
        !metadata ||
        Object.entries(request.conditions).some(
          ([key, value]) => metadata.conditions[key] !== value,
        )
      )
        continue
      items.push({
        kind: 'gpu_price',
        revisionId: document.revisionId,
        itemId: row.itemId,
        expectedNormalizedHash: normalizedHash,
      })
      if (items.length === request.limit) break
    }
    return items
  }
  async readFixed(
    request: PublicEconomicReferenceRequest,
  ): Promise<PublicEconomicReferenceMetadata | null> {
    if (request.kind !== 'gpu_price' || request.revisionId !== document.revisionId) return null
    const row = document.configurations.find((value) => value.itemId === request.itemId)
    if (!row) return null
    if (
      request.expectedNormalizedHash !== undefined &&
      request.expectedNormalizedHash !== normalizedHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const metadata: PublicEconomicReferenceMetadata = {
      kind: 'gpu_price',
      revisionId: document.revisionId,
      itemId: row.itemId,
      sourceRevisionId: await this.bindings.findSourceRevision(
        publishedPublicEconomicSourceMarker(document.revisionId, normalizedHash),
      ),
      sourceKind: 'official_price',
      publisher: document.publisher,
      sourceLocation: document.sourceLocation,
      timestamps: {
        retrievedAt: document.retrievedAt,
        observedAt: document.observedAt,
        publishedAt: document.publishedAt,
      },
      effectivePeriod: null,
      sourcePeriod: null,
      normalizedHash,
      rawBytesHash: document.rawBytesHash,
      parserVersion: `${document.parserVersion}+public-gpu-snapshot/1`,
      unit: document.unit,
      currency: document.currency,
      syntheticDependency: false,
      coverage: 'partial',
      missingScope: [
        ...document.excludedCostComponents,
        'source_reuse_permissions_unconfirmed',
        'price_effective_period_unconfirmed',
      ],
      conditions: {
        provider: document.provider,
        channel: document.channel,
        region: row.region,
        hardwareId: row.gpuModel,
        instanceType: row.instanceType,
        operatingSystem: row.operatingSystem,
        pricingCondition: document.pricingCondition,
        gpusPerUnit: String(row.gpusPerUnit),
        rateBasis: document.billing.rateBasis,
        commitmentMonths: '0',
        capacityAvailability: 'unconfirmed',
      },
    }
    assertPublicEconomicReferenceMetadata(metadata)
    return metadata
  }
  async readInput(
    request: PublicEconomicReferenceRequest,
  ): Promise<PublicEconomicCalculationInput | null> {
    const metadata = await this.readFixed(request)
    if (!metadata) return null
    const row = document.configurations.find((value) => value.itemId === request.itemId)!
    const id = `${document.revisionId}:${row.itemId}`
    const price = {
      id,
      scope: { kind: 'public' as const },
      logicalKey: id,
      modelId: row.gpuModel,
      optionId: row.instanceType,
      provider: document.provider,
      channel: document.channel,
      region: row.region,
      dimension: 'gpu_hour' as const,
      unitQuantity: '1',
      rate: Decimal.parse(row.rawRate).toString(),
      currency: document.currency,
      conditions: { billingPeriod: 'hour' as const, gpusPerUnit: row.gpusPerUnit },
      effectiveFrom: null,
      effectiveUntil: null,
      effectiveDateStatus: 'unknown' as const,
      evidenceIds: [id],
      conversionFxRevisionId: null,
    }
    return {
      kind: 'gpu_price',
      fixed: { revisionId: metadata.revisionId, itemId: metadata.itemId, normalizedHash },
      price: priceRevisionOf({ ...price, contentHash: hash(price) }),
      sourceConfiguration: {
        gpusPerUnit: row.gpusPerUnit,
        pricingCondition: document.pricingCondition,
      },
    }
  }
}
