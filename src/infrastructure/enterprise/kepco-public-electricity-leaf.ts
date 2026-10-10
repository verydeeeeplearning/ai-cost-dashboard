import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  PublicEconomicReferenceRequest,
  PublicEconomicInputReader,
  PublishedPublicEconomicBindingReader,
} from '@/application/enterprise/ports/public-economic-references'
import {
  assertPublicEconomicReferenceMetadata,
  type PublicEconomicReferenceMetadata,
} from '@/domain/enterprise/public-economic-reference'
import type { KoreanElectricityTariff } from '@/domain/enterprise/korean-electricity-cost'
import { publishedPublicEconomicSourceMarker } from './published-public-economic-source-marker'
import snapshot from '../reference-data/public-economic/kepco-general-a2-2026-05-26.json'

const permissionSchema = z.strictObject({
  read: z.literal('unconfirmed'),
  store: z.literal('denied'),
  process: z.literal('denied'),
  internal_report: z.literal('denied'),
  external_report: z.literal('denied'),
  redistribute: z.literal('denied'),
})
const snapshotSchema = z.strictObject({
  format: z.literal('ai-cost-dashboard/kepco-notice-facts'),
  version: z.literal(1),
  revisionId: z.literal('kepco-general-a2-2026-05-26'),
  kind: z.literal('korean_electricity'),
  publisher: z.literal('한국전력공사'),
  sourceLocation: z.literal(
    'https://www.kepco.co.kr/home/media/newsroom/notice/boardView.do?boardMngNo=14&boardNo=2651',
  ),
  reformNoticeLocation: z.literal(
    'https://www.kepco.co.kr/home/media/newsroom/notice/boardView.do?boardMngNo=14&boardNo=2566',
  ),
  publishedAt: z.literal('2026-05-26'),
  observedAt: z.literal('2026-10-10T21:50:37.000Z'),
  retrievedAt: z.literal('2026-10-10T21:50:37.000Z'),
  rawBytesHash: z.null(),
  parserVersion: z.literal('kepco-official-notice-facts/1'),
  captureMethod: z.literal('manual_official_web_review'),
  effectiveFrom: z.literal('2026-06-01'),
  effectiveUntil: z.null(),
  researchWindow: z.strictObject({
    start: z.literal('2026-06-01T00:00:00+09:00'),
    end: z.literal('2026-12-01T00:00:00+09:00'),
    timeZone: z.literal('Asia/Seoul'),
  }),
  windowPolicy: z.literal('notice_transition_months_only_not_tariff_expiry'),
  itemId: z.literal('general-a2-high-a-iii'),
  profile: z.strictObject({
    country: z.literal('KR'),
    region: z.literal('not_confirmed'),
    contractType: z.literal('general-a-II'),
    voltage: z.literal('high-a'),
    option: z.literal('III'),
  }),
  unit: z.literal('KRW/kWh'),
  currency: z.literal('KRW'),
  rates: z.strictObject({
    basicKrwPerKw: z.literal('7170'),
    summer: z.literal('142.6'),
    springAutumn: z.literal('98.6'),
    winter: z.literal('130.3'),
  }),
  seasonMonths: z.null(),
  adjustments: z.null(),
  invoicePolicy: z.null(),
  transition: z.strictObject({
    billingMonthsFrom: z.literal('2026-06'),
    billingMonthsThrough: z.literal('2026-11'),
    compareExistingOption: z.literal('I'),
    compareNewOption: z.literal('III'),
    scope: z.literal('energy_charge_only'),
  }),
  missingScope: z.array(z.string().min(1)).min(1).max(64),
  rights: z.strictObject({
    evidenceLocation: z.literal('https://www.kepco.co.kr/home/service/legalnotice/conts.do'),
    observedPolicyUpdatedAt: z.literal('2025-07-11'),
    purposeScope: z.literal('enterprise_commercial_reuse'),
    permissions: permissionSchema,
    decisionBasis: z.literal('product_policy_blocks_enterprise_reuse_without_separate_permission'),
    attribution: z.string().min(1),
    restrictions: z.array(z.string().min(1)).min(1),
  }),
})
export function parseKepcoElectricitySnapshot(raw: unknown) {
  const parsed = snapshotSchema.safeParse(raw)
  if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
  return parsed.data
}
export const kepcoElectricitySnapshot = () => parseKepcoElectricitySnapshot(snapshot)
const hash = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
export const KEPCO_ELECTRICITY_NORMALIZED_HASH = hash(kepcoElectricitySnapshot())
export const KEPCO_ELECTRICITY_REVISION_ID = kepcoElectricitySnapshot().revisionId
export const KEPCO_ELECTRICITY_ITEM_ID = kepcoElectricitySnapshot().itemId

/** 원천 숫자를 연결하는 leaf입니다. 수집·권리승인·계절 추정·현재 actor 접근 확인은 수행하지 않습니다. */
export class KepcoPublicElectricityLeaf implements PublicEconomicInputReader {
  constructor(private readonly bindings?: PublishedPublicEconomicBindingReader) {}
  private fixed(request: PublicEconomicReferenceRequest) {
    const doc = kepcoElectricitySnapshot()
    if (
      request.kind !== doc.kind ||
      request.revisionId !== doc.revisionId ||
      request.itemId !== doc.itemId
    )
      return null
    if (
      request.expectedNormalizedHash !== undefined &&
      request.expectedNormalizedHash !== KEPCO_ELECTRICITY_NORMALIZED_HASH
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return doc
  }
  async list() {
    const doc = kepcoElectricitySnapshot()
    return [
      {
        kind: doc.kind,
        availability: 'fixed_reference' as const,
        revisions: [
          {
            revisionId: doc.revisionId,
            itemCount: 1,
            normalizedHash: KEPCO_ELECTRICITY_NORMALIZED_HASH,
          },
        ],
        limitations: doc.missingScope,
      },
    ]
  }
  async listFixedItems(request: Parameters<PublicEconomicInputReader['listFixedItems']>[0]) {
    if (!Number.isSafeInteger(request.limit) || request.limit < 1 || request.limit > 201)
      throw new PlatformError('MALFORMED_REQUEST')
    const metadata = await this.readFixed({
      kind: request.kind,
      revisionId: request.revisionId,
      itemId: KEPCO_ELECTRICITY_ITEM_ID,
    })
    if (
      !metadata ||
      Object.entries(request.conditions).some(([key, value]) => metadata.conditions[key] !== value)
    )
      return []
    return [
      {
        kind: metadata.kind,
        revisionId: metadata.revisionId,
        itemId: metadata.itemId,
        expectedNormalizedHash: metadata.normalizedHash,
      },
    ]
  }
  async readFixed(
    request: PublicEconomicReferenceRequest,
  ): Promise<PublicEconomicReferenceMetadata | null> {
    const doc = this.fixed(request)
    if (!doc) return null
    const sourceRevisionId =
      (await this.bindings?.findSourceRevision(
        publishedPublicEconomicSourceMarker(doc.revisionId, KEPCO_ELECTRICITY_NORMALIZED_HASH),
      )) ?? null
    const metadata: PublicEconomicReferenceMetadata = {
      kind: doc.kind,
      revisionId: doc.revisionId,
      itemId: doc.itemId,
      sourceRevisionId,
      sourceKind: 'official_price',
      publisher: doc.publisher,
      sourceLocation: doc.sourceLocation,
      timestamps: {
        retrievedAt: doc.retrievedAt,
        publishedAt: doc.publishedAt,
        observedAt: doc.observedAt,
      },
      effectivePeriod: null,
      sourcePeriod: null,
      normalizedHash: KEPCO_ELECTRICITY_NORMALIZED_HASH,
      rawBytesHash: null,
      parserVersion: doc.parserVersion,
      unit: doc.unit,
      currency: doc.currency,
      syntheticDependency: false,
      coverage: 'partial',
      missingScope: doc.missingScope,
      conditions: {
        country: doc.profile.country,
        region: null,
        contractType: doc.profile.contractType,
        voltage: doc.profile.voltage,
        tariffOption: doc.profile.option,
        season: null,
        timeBand: 'all_hours',
      },
    }
    assertPublicEconomicReferenceMetadata(metadata)
    return metadata
  }
  async readInput(request: PublicEconomicReferenceRequest) {
    const doc = this.fixed(request)
    if (!doc) return null
    const body = {
      id: `${doc.revisionId}:${doc.itemId}`,
      sourceRef: `${doc.sourceLocation}#${doc.itemId}@${KEPCO_ELECTRICITY_NORMALIZED_HASH}`,
      syntheticDependency: false,
      profile: doc.profile,
      effectivePeriod: doc.researchWindow,
      basicKrwPerKw: doc.rates.basicKrwPerKw,
      bands: [
        {
          id: 'season-calendar-not-fixed',
          season: 'not_confirmed',
          months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
          days: ['weekday', 'saturday', 'sunday', 'holiday'] as const,
          startMinute: 0,
          endMinute: 1440,
          krwPerKwh: null,
        },
      ],
      adjustments: null,
      unsupportedRules: doc.missingScope,
    }
    const tariff: KoreanElectricityTariff = { ...body, contentHash: hash(body) }
    return {
      kind: doc.kind,
      fixed: {
        revisionId: doc.revisionId,
        itemId: doc.itemId,
        normalizedHash: KEPCO_ELECTRICITY_NORMALIZED_HASH,
      },
      tariff,
      seasonRates: {
        summer: doc.rates.summer,
        springAutumn: doc.rates.springAutumn,
        winter: doc.rates.winter,
      },
      rights: doc.rights,
      temporalScope: {
        effectiveFrom: doc.effectiveFrom,
        effectiveUntil: doc.effectiveUntil,
        windowPolicy: doc.windowPolicy,
      },
      accessValidation: 'required_at_caller' as const,
    }
  }
}
