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
import type { AwsPriceListGpuDocument } from '../persistence/aws-price-list-gpu-schema'
import { publishedPublicEconomicSourceMarker } from './published-public-economic-source-marker'

const document = parseAwsGpuSnapshot(raw)
type AwsGpuRegistryDocument = typeof document | AwsPriceListGpuDocument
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
  constructor(
    private readonly bindings: PublishedPublicEconomicBindingReader,
    private readonly fixedDocument: AwsGpuRegistryDocument = document,
  ) {}
  private get normalizedHash() {
    return hash(this.fixedDocument)
  }
  async list() {
    return [
      {
        kind: 'gpu_price' as const,
        availability: 'fixed_reference' as const,
        revisions: [
          {
            revisionId: this.fixedDocument.revisionId,
            itemCount: this.fixedDocument.configurations.length,
            normalizedHash: this.normalizedHash,
          },
        ],
        limitations: [
          '공개 인스턴스 단가이며 고객 계약가·가용 용량·처리량은 확인하지 않았습니다.',
          ...(this.fixedDocument.reuseAssessment.permissions.process === 'allowed'
            ? [
                '공식 PriceList의 내부 시나리오 추정에 한정하며 외부 보고·재배포 권리는 미확인입니다.',
              ]
            : ['효력기간과 저장·처리·보고·재배포 권리는 미확인입니다.']),
        ],
      },
    ]
  }
  async listFixedItems(request: Parameters<PublicEconomicInputReader['listFixedItems']>[0]) {
    if (!Number.isSafeInteger(request.limit) || request.limit < 1 || request.limit > 201)
      throw new PlatformError('MALFORMED_REQUEST')
    if (request.kind !== 'gpu_price' || request.revisionId !== this.fixedDocument.revisionId)
      return []
    const items: PublicEconomicReferenceRequest[] = []
    for (const row of this.fixedDocument.configurations.toSorted((a, b) =>
      a.itemId.localeCompare(b.itemId),
    )) {
      const metadata = await this.readFixed({
        kind: 'gpu_price',
        revisionId: this.fixedDocument.revisionId,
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
        revisionId: this.fixedDocument.revisionId,
        itemId: row.itemId,
        expectedNormalizedHash: this.normalizedHash,
      })
      if (items.length === request.limit) break
    }
    return items
  }
  async readFixed(
    request: PublicEconomicReferenceRequest,
  ): Promise<PublicEconomicReferenceMetadata | null> {
    if (request.kind !== 'gpu_price' || request.revisionId !== this.fixedDocument.revisionId)
      return null
    const row = this.fixedDocument.configurations.find((value) => value.itemId === request.itemId)
    if (!row) return null
    if (
      request.expectedNormalizedHash !== undefined &&
      request.expectedNormalizedHash !== this.normalizedHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const metadata: PublicEconomicReferenceMetadata = {
      kind: 'gpu_price',
      revisionId: this.fixedDocument.revisionId,
      itemId: row.itemId,
      sourceRevisionId: await this.bindings.findSourceRevision(
        publishedPublicEconomicSourceMarker(this.fixedDocument.revisionId, this.normalizedHash),
      ),
      sourceKind: 'official_price',
      publisher: this.fixedDocument.publisher,
      sourceLocation: this.fixedDocument.sourceLocation,
      timestamps: {
        retrievedAt: this.fixedDocument.retrievedAt,
        observedAt: this.fixedDocument.observedAt,
        publishedAt: this.fixedDocument.publishedAt,
      },
      effectivePeriod: null,
      sourcePeriod: null,
      normalizedHash: this.normalizedHash,
      rawBytesHash: this.fixedDocument.rawBytesHash,
      parserVersion: `${this.fixedDocument.parserVersion}+public-gpu-snapshot/1`,
      unit: this.fixedDocument.unit,
      currency: this.fixedDocument.currency,
      syntheticDependency: false,
      coverage: 'partial',
      missingScope: [
        ...this.fixedDocument.excludedCostComponents,
        ...(this.fixedDocument.reuseAssessment.permissions.process === 'allowed'
          ? []
          : ['source_reuse_permissions_unconfirmed']),
        'price_effective_period_unconfirmed',
      ],
      conditions: {
        provider: this.fixedDocument.provider,
        channel: this.fixedDocument.channel,
        region: row.region,
        hardwareId: row.gpuModel,
        instanceType: row.instanceType,
        operatingSystem: row.operatingSystem,
        pricingCondition: this.fixedDocument.pricingCondition,
        gpusPerUnit: String(row.gpusPerUnit),
        rateBasis: this.fixedDocument.billing.rateBasis,
        commitmentMonths: '0',
        capacityAvailability: 'unconfirmed',
        electricityPricing: this.fixedDocument.components.electricity,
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
    const row = this.fixedDocument.configurations.find((value) => value.itemId === request.itemId)!
    const id = `${this.fixedDocument.revisionId}:${row.itemId}`
    const effectiveFrom =
      'effectiveDate' in row && typeof row.effectiveDate === 'string' ? row.effectiveDate : null
    const price = {
      id,
      scope: { kind: 'public' as const },
      logicalKey: id,
      modelId: row.gpuModel,
      optionId: row.instanceType,
      provider: this.fixedDocument.provider,
      channel: this.fixedDocument.channel,
      region: row.region,
      dimension: 'gpu_hour' as const,
      unitQuantity: '1',
      rate: Decimal.parse(row.rawRate).toString(),
      currency: this.fixedDocument.currency,
      conditions: { billingPeriod: 'hour' as const, gpusPerUnit: row.gpusPerUnit },
      effectiveFrom,
      effectiveUntil: null,
      effectiveDateStatus: effectiveFrom !== null ? ('confirmed' as const) : ('unknown' as const),
      evidenceIds: [id],
      conversionFxRevisionId: null,
    }
    return {
      kind: 'gpu_price',
      fixed: {
        revisionId: metadata.revisionId,
        itemId: metadata.itemId,
        normalizedHash: this.normalizedHash,
      },
      price: priceRevisionOf({ ...price, contentHash: hash(price) }),
      sourceConfiguration: {
        gpusPerUnit: row.gpusPerUnit,
        pricingCondition: this.fixedDocument.pricingCondition,
      },
    }
  }
}
