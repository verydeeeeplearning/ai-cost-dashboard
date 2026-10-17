import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  SourceConnectorError,
  type SourceConnector,
  type SourcePage,
} from '@/application/platform/ports/source-connector'
import raw from '@/infrastructure/reference-data/public-economic/ecb-fx-2026-10-09.json'
import latest from '@/infrastructure/reference-data/public-economic/ecb-fx-2026-10-15.json'

import { FIXED_PUBLIC_ECB_PARSER } from '@/application/platform/fixed-public-fx-policy'
export {
  FIXED_PUBLIC_ECB_CONNECTOR,
  FIXED_PUBLIC_ECB_PARSER,
} from '@/application/platform/fixed-public-fx-policy'
export const FIXED_PUBLIC_ECB_REVISIONS = ['ecb-fx-2026-10-09', 'ecb-fx-2026-10-15'] as const
export type FixedPublicEcbRevisionId = (typeof FIXED_PUBLIC_ECB_REVISIONS)[number]
export const DEFAULT_FIXED_PUBLIC_ECB_REVISION = FIXED_PUBLIC_ECB_REVISIONS[0]
const references = { 'ecb-fx-2026-10-09': raw, 'ecb-fx-2026-10-15': latest } as const
export function fixedPublicEcbReference(
  revisionId: FixedPublicEcbRevisionId = DEFAULT_FIXED_PUBLIC_ECB_REVISION,
) {
  const reference = references[revisionId]
  if (!reference)
    throw new SourceConnectorError(
      'SOURCE_REVISION_UNREGISTERED',
      '등록한 고정 환율 개정이 필요합니다.',
      false,
    )
  if (
    reference.revisionId !== revisionId ||
    Decimal.parse(reference.quotesAgainstEUR.USD).times(Decimal.parse('100000')).toString() !==
      reference.crossReference.baseUnits ||
    Decimal.parse(reference.quotesAgainstEUR.KRW).times(Decimal.parse('100000')).toString() !==
      reference.crossReference.quoteAmount
  )
    throw new SourceConnectorError(
      'SOURCE_CAPTURE_MISMATCH',
      '원문 인용과 교차 환율의 정수 비율을 확인해야 합니다.',
      false,
    )
  if ('rawCapture' in reference) {
    const bytes = Buffer.from(reference.rawCapture.bytesBase64, 'base64')
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    const quote = (currency: string) =>
      text.match(new RegExp(`currency=['"]${currency}['"]\\s+rate=['"]([^'"]+)['"]`))?.[1]
    if (
      bytes.toString('base64') !== reference.rawCapture.bytesBase64 ||
      createHash('sha256').update(bytes).digest('hex') !== reference.rawCapture.sha256 ||
      text.match(/time=['"]([^'"]+)['"]/)?.[1] !== reference.observedAt ||
      quote('USD') !== reference.quotesAgainstEUR.USD ||
      quote('KRW') !== reference.quotesAgainstEUR.KRW
    )
      throw new SourceConnectorError(
        'SOURCE_CAPTURE_MISMATCH',
        '고정 원문과 환율 인용을 확인해야 합니다.',
        false,
      )
  }
  return structuredClone(reference)
}
export function fixedPublicEcbCatalogSourceId(
  revisionId: FixedPublicEcbRevisionId = DEFAULT_FIXED_PUBLIC_ECB_REVISION,
) {
  const normalized = createHash('sha256')
    .update(canonicalJson(fixedPublicEcbReference(revisionId)))
    .digest('hex')
  const h = createHash('sha256').update(`${FIXED_PUBLIC_ECB_PARSER}:${normalized}`).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
}
export function fixedPublicEcbRevisionOfSource(sourceId: string) {
  return (
    FIXED_PUBLIC_ECB_REVISIONS.find(
      (revision) => fixedPublicEcbCatalogSourceId(revision) === sourceId,
    ) ?? DEFAULT_FIXED_PUBLIC_ECB_REVISION
  )
}
export function fixedPublicEcbPayload(
  revisionId: FixedPublicEcbRevisionId = DEFAULT_FIXED_PUBLIC_ECB_REVISION,
) {
  const reference = fixedPublicEcbReference(revisionId)
  return {
    from: 'USD',
    to: 'KRW',
    rate: Decimal.parse(reference.crossReference.quoteAmount)
      .dividedBy(Decimal.parse(reference.crossReference.baseUnits))
      .toString(),
    asOf: reference.observedAt,
    provider: 'ECB' as const,
  }
}
export function fixedPublicEcbBody(
  revisionId: FixedPublicEcbRevisionId = DEFAULT_FIXED_PUBLIC_ECB_REVISION,
) {
  return {
    format: 'ai-cost-dashboard/fixed-public-ecb-cross-reference',
    version: 1,
    originalReference: fixedPublicEcbReference(revisionId),
    derived: fixedPublicEcbPayload(revisionId),
    rounding: 'decimal-12-half-even',
    actualTransactionRateConfirmed: false,
  }
}
/** 고정 공개 EUR 두 통화의 교차 참고값입니다. 원문 비율과 12자리 half-even 반올림 정책을 함께 보존합니다. */
export class FixedPublicEcbConnector implements SourceConnector {
  constructor(
    private readonly revisionId: FixedPublicEcbRevisionId = DEFAULT_FIXED_PUBLIC_ECB_REVISION,
  ) {}
  readonly parserVersion = FIXED_PUBLIC_ECB_PARSER
  async fetchPage(cursor: string | null): Promise<SourcePage> {
    if (cursor !== null)
      throw new SourceConnectorError(
        'SOURCE_CURSOR_INVALID',
        '고정 환율 근거는 한 페이지입니다.',
        false,
      )
    const reference = fixedPublicEcbReference(this.revisionId)
    const payload = fixedPublicEcbPayload(this.revisionId)
    const body = fixedPublicEcbBody(this.revisionId)
    return {
      evidence: {
        sourceUrl: reference.sourceLocation,
        contentType: 'application/json',
        bytes: new TextEncoder().encode(canonicalJson(body)),
        observedAt: new Date(reference.retrievedAt),
        metadata: {},
      },
      rows: [],
      fxRows: [
        {
          location: 'crossReference:USD-KRW:derived',
          provider: 'ECB',
          base: payload.from,
          quote: payload.to,
          rate: payload.rate,
          date: payload.asOf,
        },
      ],
      skipped: [],
      nextCursor: null,
    }
  }
}
