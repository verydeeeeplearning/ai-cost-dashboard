import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  PublishedPublicEconomicBindingReader,
  PublicEconomicInputReader,
  PublicEconomicReferenceRequest,
} from '@/application/enterprise/ports/public-economic-references'
import type { ReviseEnterpriseEvidenceInput } from '@/application/enterprise/use-cases/revise-evidence'
import type { EvidenceRightsReviewInput } from '@/application/enterprise/use-cases/review-source-rights'
import {
  assertPublicEconomicReferenceMetadata,
  type PublicEconomicReferenceMetadata,
} from '@/domain/enterprise/public-economic-reference'
import type { LaborCostReference } from '@/domain/enterprise/labor-cost-reference'
import { Decimal } from '@/domain/value-objects/decimal'
import { moelLaborSnapshotSchema } from '../persistence/moel-labor-snapshot-schema'
import raw from '../reference-data/public-economic/moel-labor-2025-2026-02-26.json'
import { publishedPublicEconomicSourceMarker } from './published-public-economic-source-marker'

const document = moelLaborSnapshotSchema.parse(raw)
const hash = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
export const MOEL_LABOR_NORMALIZED_HASH = hash(document)
export const MOEL_LABOR_REVISION_ID = document.revisionId
export const MOEL_LABOR_ITEM_ID = document.itemId

/** 기존 공개 evidence writer의 등록 입력만 준비합니다. DB의 권리·발행 상태를 바꾸지 않습니다. */
export function prepareMoelPublishedLaborSource(): {
  revisionId: string
  normalizedHash: string
  source: ReviseEnterpriseEvidenceInput
  rights: EvidenceRightsReviewInput
} {
  return structuredClone({
    revisionId: document.revisionId,
    normalizedHash: MOEL_LABOR_NORMALIZED_HASH,
    source: {
      sourceId: null,
      expected: { revisionId: null, generation: 0 },
      correction: null,
      fields: {
        sourceKind: 'public_statistics' as const,
        publisher: document.publisher,
        sourceLocation: document.evidenceDocumentId,
        accessMethod: 'link' as const,
        sourceUnit: 'KRW/worker/month',
        sourceSchemaVersion: publishedPublicEconomicSourceMarker(
          document.revisionId,
          MOEL_LABOR_NORMALIZED_HASH,
        ),
        catalogSourceId: null,
      },
    },
    rights: {
      evidenceLocation: document.evidenceDocumentId,
      permissions: {
        read: 'allowed' as const,
        store: 'allowed' as const,
        process: 'allowed' as const,
        internal_report: 'allowed' as const,
        external_report: 'allowed' as const,
        redistribute: 'allowed' as const,
      },
      validFrom: null,
      validUntil: null,
      attribution: document.license.attribution,
      restrictions: document.license.restrictions,
    },
  })
}
/** 고정 metadata만 읽습니다. 현재 권리는 기존 공개 접근 usecase가 확인합니다. */
export class MoelPublishedLaborReference implements PublicEconomicInputReader {
  constructor(private readonly deps: { bindings: PublishedPublicEconomicBindingReader }) {}
  async list() {
    return structuredClone([
      {
        kind: 'labor_statistics' as const,
        availability: 'fixed_reference' as const,
        revisions: [
          {
            revisionId: document.revisionId,
            itemCount: 1,
            normalizedHash: MOEL_LABOR_NORMALIZED_HASH,
          },
        ],
        limitations: document.limitations,
      },
    ])
  }
  async readFixed(
    request: PublicEconomicReferenceRequest,
  ): Promise<PublicEconomicReferenceMetadata | null> {
    if (
      request.kind !== 'labor_statistics' ||
      request.revisionId !== document.revisionId ||
      request.itemId !== document.itemId
    )
      return null
    if (
      request.expectedNormalizedHash !== undefined &&
      request.expectedNormalizedHash !== MOEL_LABOR_NORMALIZED_HASH
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const metadata: PublicEconomicReferenceMetadata = {
      kind: 'labor_statistics',
      revisionId: document.revisionId,
      itemId: document.itemId,
      sourceRevisionId: await this.deps.bindings.findSourceRevision(
        publishedPublicEconomicSourceMarker(document.revisionId, MOEL_LABOR_NORMALIZED_HASH),
      ),
      sourceKind: 'public_statistics',
      publisher: document.publisher,
      sourceLocation: document.evidenceDocumentId,
      timestamps: {
        retrievedAt: document.retrievedAt,
        publishedAt: document.publishedAt,
        observedAt: null,
      },
      effectivePeriod: null,
      sourcePeriod: document.sourcePeriod,
      normalizedHash: MOEL_LABOR_NORMALIZED_HASH,
      rawBytesHash: document.rawBytesHash,
      parserVersion: 'moel-labor-official-pdf/1',
      unit: 'KRW/worker/month',
      currency: 'KRW',
      syntheticDependency: false,
      conditions: {
        ...document.population,
        payComponents: document.wage.components.join('+'),
        timeBasis: 'worked',
        workerPopulation: document.workerPopulation,
      },
      coverage: 'partial',
      missingScope: document.limitations,
    }
    assertPublicEconomicReferenceMetadata(metadata)
    return structuredClone(metadata)
  }
  async listFixedItems(request: Parameters<PublicEconomicInputReader['listFixedItems']>[0]) {
    if (!Number.isSafeInteger(request.limit) || request.limit < 1 || request.limit > 201)
      throw new PlatformError('MALFORMED_REQUEST')
    const metadata = await this.readFixed({
      kind: request.kind,
      revisionId: request.revisionId,
      itemId: document.itemId,
    })
    if (
      !metadata ||
      Object.entries(request.conditions).some(([key, value]) => metadata.conditions[key] !== value)
    )
      return []
    return [
      {
        kind: 'labor_statistics' as const,
        revisionId: document.revisionId,
        itemId: document.itemId,
        expectedNormalizedHash: MOEL_LABOR_NORMALIZED_HASH,
      },
    ]
  }
  async readInput(request: PublicEconomicReferenceRequest) {
    const metadata = await this.readFixed(request)
    return metadata ? moelLaborCalculationInput(metadata) : null
  }
}
/** 원천 값만 조립합니다. 사용자는 호출 전에 현재 권리와 명시 기간 참조 가정을 검증해야 합니다. */
export function moelLaborCalculationInput(metadata: PublicEconomicReferenceMetadata) {
  if (
    metadata.kind !== 'labor_statistics' ||
    metadata.revisionId !== document.revisionId ||
    metadata.itemId !== document.itemId ||
    metadata.normalizedHash !== MOEL_LABOR_NORMALIZED_HASH ||
    metadata.sourceLocation !== document.evidenceDocumentId ||
    metadata.publisher !== document.publisher
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  assertPublicEconomicReferenceMetadata(metadata)
  const reference: LaborCostReference = {
    id: `${document.revisionId}:${document.itemId}`,
    contentHash: MOEL_LABOR_NORMALIZED_HASH,
    sourceRef: document.sourceLocation,
    sourcePeriod: document.sourcePeriod,
    currency: 'KRW',
    population: document.population,
    unit: 'month',
    timeBasis: 'worked',
    payComponents: document.wage.components,
    employerBurden: 'excluded',
    syntheticDependency: false,
    values: {
      low: null,
      base: Decimal.parse(document.wage.value).times(Decimal.fromInteger(1000)).toString(),
      high: null,
    },
    rangeBasis: null,
    monthlyHours: {
      value: document.hours.value,
      timeBasis: 'worked',
      sourcePeriod: document.sourcePeriod,
      sourceRef: document.documentLocation,
    },
  }
  const provenance = {
    sourceRevisionId: metadata.sourceRevisionId,
    revisionId: document.revisionId,
    normalizedHash: MOEL_LABOR_NORMALIZED_HASH,
    publisher: document.publisher,
    sourceLocation: document.sourceLocation,
    evidenceDocumentId: document.evidenceDocumentId,
    documentLocation: document.documentLocation,
    rawBytesHash: document.rawBytesHash,
    publishedAt: document.publishedAt,
    retrievedAt: document.retrievedAt,
    sourcePeriod: document.sourcePeriod,
    effectivePeriod: null,
    license: document.license,
    definitionPages: document.definitionPages,
    wagePage: document.wage.documentPage,
    hoursPage: document.hours.documentPage,
    workerPopulation: document.workerPopulation,
    hoursDefinition: document.hours.definition,
    limitations: document.limitations,
  }
  return structuredClone({
    kind: 'labor_statistics' as const,
    fixed: {
      revisionId: metadata.revisionId,
      itemId: metadata.itemId,
      normalizedHash: MOEL_LABOR_NORMALIZED_HASH,
    },
    reference,
    provenance,
    sourcePinHash: hash({ reference, provenance, policyVersion: 'moel-labor-reference/1' }),
    accessValidation: 'required_at_caller' as const,
  })
}
