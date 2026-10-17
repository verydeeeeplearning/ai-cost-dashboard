import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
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
import source from '../reference-data/public-economic/ecos-base-rate-20241128-20261012.json'
import { publishedPublicEconomicSourceMarker } from './published-public-economic-source-marker'

const normalizedHash = createHash('sha256').update(canonicalJson(source)).digest('hex')
export function ecosBaseRateDocument() {
  return structuredClone({ ...source, normalizedHash })
}
export function prepareEcosBaseRateSource(): {
  revisionId: string
  normalizedHash: string
  source: ReviseEnterpriseEvidenceInput
  rights: EvidenceRightsReviewInput
} {
  return {
    revisionId: source.revisionId,
    normalizedHash,
    source: {
      sourceId: null,
      expected: { revisionId: null, generation: 0 },
      correction: null,
      fields: {
        sourceKind: 'public_statistics',
        publisher: '한국은행',
        sourceLocation: source.sourceLocation,
        accessMethod: 'documented_api',
        sourceUnit: 'annual_percent',
        sourceSchemaVersion: publishedPublicEconomicSourceMarker(source.revisionId, normalizedHash),
        catalogSourceId: null,
      },
    },
    rights: {
      evidenceLocation: 'document:ecos-statistics-use-guidelines:20260615:0000003136',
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
      attribution:
        'ECOS(한국은행), 1.3.1. 한국은행 기준금리 및 여수신금리, 722Y001/0101000, 일별 2024-11-28, 원문 연3%. 조회2026-10-12. 명시된 회사 시연 할인정책의 과거 참고이며 현재금리·기업WACC가 아닙니다.',
      restrictions: [
        `공식 이용지침 공지: ${source.licenseEvidenceLocation}`,
        '한국은행 작성 통계에만 이 이용조건을 적용합니다. 타기관 통계로 확대하지 않습니다.',
        'ECOS 출처·계열·관측일·단위를 명시하고 값의 의미를 변경하지 않습니다.',
        '공개금리를 기업 할인율이나 수요로 자동 채택하지 않습니다.',
        '수집은 공개sample의 고정1건입니다. 인증키·계정·계속 수집 서비스는 활성화하지 않습니다.',
      ],
    },
  }
}
export class EcosBaseRateReference implements PublicEconomicInputReader {
  constructor(private readonly bindings: PublishedPublicEconomicBindingReader) {}
  async list() {
    return [
      {
        kind: 'macro_series' as const,
        availability: 'fixed_reference' as const,
        revisions: [{ revisionId: source.revisionId, itemCount: 1, normalizedHash }],
        limitations: ['과거 기준금리1건이며 기업 할인정책과 현금흐름을 자동 생성하지 않습니다.'],
      },
    ]
  }
  async listFixedItems(request: Parameters<PublicEconomicInputReader['listFixedItems']>[0]) {
    if (!Number.isSafeInteger(request.limit) || request.limit < 1 || request.limit > 201)
      throw new PlatformError('MALFORMED_REQUEST')
    const ref = {
      kind: 'macro_series' as const,
      revisionId: source.revisionId,
      itemId: source.itemId,
      expectedNormalizedHash: normalizedHash,
    }
    if (request.kind !== ref.kind || request.revisionId !== ref.revisionId) return []
    const metadata = await this.readFixed(ref)
    return metadata &&
      !Object.entries(request.conditions).some(([k, v]) => metadata.conditions[k] !== v)
      ? [ref]
      : []
  }
  async readFixed(
    request: PublicEconomicReferenceRequest,
  ): Promise<PublicEconomicReferenceMetadata | null> {
    if (
      request.kind !== 'macro_series' ||
      request.revisionId !== source.revisionId ||
      request.itemId !== source.itemId
    )
      return null
    if (
      request.expectedNormalizedHash !== undefined &&
      request.expectedNormalizedHash !== normalizedHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const metadata: PublicEconomicReferenceMetadata = {
      kind: 'macro_series',
      revisionId: source.revisionId,
      itemId: source.itemId,
      sourceRevisionId: await this.bindings.findSourceRevision(
        publishedPublicEconomicSourceMarker(source.revisionId, normalizedHash),
      ),
      sourceKind: 'public_statistics',
      publisher: '한국은행',
      sourceLocation: source.sourceLocation,
      timestamps: {
        retrievedAt: source.retrievedAt,
        observedAt: source.observationDate,
        publishedAt: source.publicationDate,
      },
      effectivePeriod: null,
      sourcePeriod: {
        start: '2024-11-27T15:00:00.000Z',
        end: '2024-11-28T15:00:00.000Z',
        timeZone: 'Asia/Seoul',
      },
      normalizedHash,
      rawBytesHash: source.rawBytesHash,
      parserVersion: source.parserVersion,
      unit: 'annual_percent',
      currency: 'KRW',
      syntheticDependency: false,
      coverage: 'partial',
      missingScope: [
        'corporate_discount_policy',
        'complete_operating_cash_flows',
        'future_policy_rate',
      ],
      conditions: {
        seriesCode: '722Y001',
        itemCode: '0101000',
        frequency: 'daily',
        valueKind: 'policy_rate',
        companyWacc: 'unconfirmed',
        revisionBasis: 'fixed_retrieval_snapshot',
      },
    }
    assertPublicEconomicReferenceMetadata(metadata)
    return metadata
  }
  async readInput(
    _request: PublicEconomicReferenceRequest,
  ): Promise<PublicEconomicCalculationInput | null> {
    return null
  }
}
