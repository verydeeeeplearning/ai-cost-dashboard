import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  PublicEconomicInputReader,
  PublishedPublicEconomicBindingReader,
  PublicEconomicReferenceRequest,
} from '@/application/enterprise/ports/public-economic-references'
import {
  assertPublicEconomicReferenceMetadata,
  type PublicEconomicReferenceMetadata,
} from '@/domain/enterprise/public-economic-reference'
import type { HistoricalElectricityTariff } from '@/domain/enterprise/historical-electricity-reference'
import type { ReviseEnterpriseEvidenceInput } from '@/application/enterprise/use-cases/revise-evidence'
import type { EvidenceRightsReviewInput } from '@/application/enterprise/use-cases/review-source-rights'
import { publishedPublicEconomicSourceMarker } from './published-public-economic-source-marker'
import snapshot from '../reference-data/public-economic/kepco-tariff-2024-07-01.json'

export const historicalKepcoReferenceHash = createHash('sha256')
  .update(canonicalJson(snapshot))
  .digest('hex')
export const historicalKepcoReference = () =>
  structuredClone({ ...snapshot, normalizedHash: historicalKepcoReferenceHash })
export function historicalKepcoTariff(): HistoricalElectricityTariff {
  return {
    id: `${snapshot.revisionId}:${snapshot.itemId}`,
    contentHash: historicalKepcoReferenceHash,
    sourceRef: snapshot.sourceLocation,
    sourceDate: snapshot.sourceDate,
    syntheticDependency: false,
    profile: { ...snapshot.profile, country: 'KR' },
    basicKrwPerKw: snapshot.basicKrwPerKw,
    bands: snapshot.seasons.map((season) => ({
      id: season.id,
      season: season.id,
      months: [...season.months],
      days: ['weekday', 'saturday', 'sunday', 'holiday'] as const,
      startMinute: 0,
      endMinute: 1440,
      krwPerKwh: season.krwPerKwh,
    })),
    adjustments: null,
    unsupportedRules: [],
  }
}
/** 기존 2026 KEPCO 자료의 권리는 바꾸지 않습니다. 이 과거 원문만 별도로 등록합니다. */
export function prepareHistoricalKepcoPublicSource(): {
  revisionId: string
  normalizedHash: string
  source: ReviseEnterpriseEvidenceInput
  rights: EvidenceRightsReviewInput
} {
  return {
    revisionId: snapshot.revisionId,
    normalizedHash: historicalKepcoReferenceHash,
    source: {
      sourceId: null,
      expected: { revisionId: null, generation: 0 },
      correction: null,
      fields: {
        sourceKind: 'official_price',
        publisher: snapshot.publisher,
        sourceLocation: snapshot.sourceLocation,
        accessMethod: 'link',
        sourceUnit: 'KRW/kWh',
        sourceSchemaVersion: publishedPublicEconomicSourceMarker(
          snapshot.revisionId,
          historicalKepcoReferenceHash,
        ),
        catalogSourceId: null,
      },
    },
    rights: {
      evidenceLocation: snapshot.licenseEvidenceLocation,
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
      attribution: `${snapshot.publisher}, ${snapshot.sourceDate} 전기요금표, 공공데이터포털 제공, ${snapshot.licenseName}`,
      restrictions: [...snapshot.restrictions],
    },
  }
}
export class HistoricalKepcoPublicReference implements PublicEconomicInputReader {
  constructor(private readonly bindings: PublishedPublicEconomicBindingReader) {}
  async list() {
    return [
      {
        kind: 'korean_electricity' as const,
        availability: 'fixed_reference' as const,
        revisions: [
          {
            revisionId: snapshot.revisionId,
            itemCount: 1,
            normalizedHash: historicalKepcoReferenceHash,
          },
        ],
        limitations: [...snapshot.restrictions],
      },
    ]
  }
  async listFixedItems(input: Parameters<PublicEconomicInputReader['listFixedItems']>[0]) {
    if (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 201)
      throw new PlatformError('MALFORMED_REQUEST')
    const reference = await this.readFixed({
      kind: input.kind,
      revisionId: input.revisionId,
      itemId: snapshot.itemId,
    })
    return reference &&
      Object.entries(input.conditions).every(([key, value]) => reference.conditions[key] === value)
      ? [
          {
            kind: 'korean_electricity' as const,
            revisionId: snapshot.revisionId,
            itemId: snapshot.itemId,
            expectedNormalizedHash: historicalKepcoReferenceHash,
          },
        ]
      : []
  }
  async readFixed(
    input: PublicEconomicReferenceRequest,
  ): Promise<PublicEconomicReferenceMetadata | null> {
    if (
      input.kind !== 'korean_electricity' ||
      input.revisionId !== snapshot.revisionId ||
      input.itemId !== snapshot.itemId
    )
      return null
    if (
      input.expectedNormalizedHash !== undefined &&
      input.expectedNormalizedHash !== historicalKepcoReferenceHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const metadata: PublicEconomicReferenceMetadata = {
      kind: 'korean_electricity',
      revisionId: snapshot.revisionId,
      itemId: snapshot.itemId,
      sourceRevisionId: await this.bindings.findSourceRevision(
        publishedPublicEconomicSourceMarker(snapshot.revisionId, historicalKepcoReferenceHash),
      ),
      sourceKind: 'official_price',
      publisher: snapshot.publisher,
      sourceLocation: snapshot.sourceLocation,
      timestamps: { retrievedAt: snapshot.retrievedAt, publishedAt: null, observedAt: null },
      effectivePeriod: null,
      sourcePeriod: null,
      normalizedHash: historicalKepcoReferenceHash,
      rawBytesHash: snapshot.rawBytesHash,
      parserVersion: snapshot.parserVersion,
      unit: 'KRW/kWh',
      currency: 'KRW',
      syntheticDependency: false,
      conditions: {
        country: 'KR',
        contractType: snapshot.profile.contractType,
        voltage: snapshot.profile.voltage,
        tariffOption: snapshot.profile.option,
        region: snapshot.profile.region,
        season: 'seasonal',
        timeBand: 'all_day',
        sourceDate: snapshot.sourceDate,
      },
      coverage: 'partial',
      missingScope: [...snapshot.missingScope],
    }
    assertPublicEconomicReferenceMetadata(metadata)
    return metadata
  }
  /** 일반 조회는 적용 기간을 지정하지 않으므로 현재 요금처럼 수치를 제공하지 않습니다. */
  async readInput(): Promise<null> {
    return null
  }
}
