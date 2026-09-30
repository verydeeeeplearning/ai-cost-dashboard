import type { CandidateIssue } from '@/application/platform/ports/ingestion'
import type {
  SkippedSourceItem,
  SourceConnector,
  SourcePage,
} from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { fetchModelList, requireFirstPage } from '../inference/model-list'
import {
  isRecord,
  jsonSourcePage,
  priceRowValues,
  sourceText,
  type SourceEntry,
} from '../source-rows'
import { decimalTextOf } from '../units/source-units'

export const OCI_PRODUCTS_URL =
  'https://apexapps.oracle.com/pls/apex/cetools/api/v1/products/?currencyCode=USD'
export const OCI_PARSER_VERSION = 'oci-generative-ai/1'

const SERVICE_CATEGORY = 'OCI Generative AI - Models'
const TOKEN_METRIC = '1,000,000 Tokens'
const DIMENSIONS: Readonly<Record<string, string>> = {
  input: 'input_token',
  'cached input': 'cache_read',
  output: 'output_token',
}
const CONDITION_UNKNOWN: CandidateIssue = {
  code: 'SOURCE_CONDITION_UNKNOWN',
  severity: 'blocking',
  field: 'contextFrom',
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

/** 제품 이름 뒤쪽의 조건 글에서 문맥 조건을 읽는다. 기준 토큰 수가 없는 표기(Short Context)는 null이다. */
function contextOf(qualifier: string): Readonly<Record<string, string>> | null {
  const bound = /\b(less|greater) than (\d{1,4})K\b/i.exec(qualifier)
  if (bound !== null) {
    const tokens = String(Number(bound[2]) * 1000)
    return bound[1]!.toLowerCase() === 'less' ? { contextUntil: tokens } : { contextFrom: tokens }
  }
  return /\b(short|long) context\b/i.test(qualifier) ? null : {}
}

/**
 * 제품 이름을 모델과 과금 항목으로 나눈다. 이름은 'OCI Generative AI - 제작사 - 모델 - Input Tokens - 조건' 형식이며,
 * 공백과 붙은 '-'로 구분한다. 과금 항목 구간이 없으면 null이다.
 */
function partsOf(displayName: string) {
  const parts = displayName.split(/\s+-\s*|\s*-\s+/).map((part) => part.trim())
  const position = parts.findIndex((part) => /^(cached input|input|output) tokens\b/i.test(part))
  if (position < 1) return null
  const match = /^(cached input|input|output) tokens\b(.*)$/i.exec(parts[position]!)!
  // 우선 처리 제품은 모델 이름 뒤에 'Priority'를 붙인다(예: 'Grok 4.7 Priority').
  const model = /^(.*\S) Priority$/.exec(parts[position - 1]!)
  return {
    model: model?.[1] ?? parts[position - 1]!,
    serviceTier: model === null ? ('standard' as const) : ('priority' as const),
    dimension: DIMENSIONS[match[1]!.toLowerCase()]!,
    qualifier: [match[2]!, ...parts.slice(position + 1)].join(' ').trim(),
  }
}

/**
 * OCI 가격 목록(`cetools/api/v1/products`)의 Generative AI 모델 토큰 가격을 읽는다(2D 7-2). 제품 이름에서 모델과
 * 과금 항목(입력, 캐시 입력, 출력)을 나누고, 100만 토큰 단가를 원문대로 기록한다. 200K 같은 문맥 기준은 문맥 조건으로
 * 기록하고, 기준이 없는 표기(Short Context)는 발행을 막는다. 입력 종류가 표시되어 있으면 텍스트를 포함하는 가격만
 * 사용하며, 요청 수·전용 클러스터 단위 가격은 제외한다.
 */
export class OciGenerativeAiConnector implements SourceConnector {
  readonly parserVersion = OCI_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    requireFirstPage(cursor, 'OCI')
    const { response, models: items } = await fetchModelList(
      this.http,
      OCI_PRODUCTS_URL,
      'items',
      'OCI',
    )
    const entries: SourceEntry[] = []
    const skipped: SkippedSourceItem[] = []
    items.forEach((item: unknown, index) => {
      const location = `items[${index}]`
      if (!isRecord(item) || item.serviceCategory !== SERVICE_CATEGORY) return
      const result = entryOf(item, location)
      if ('code' in result) skipped.push(result)
      else entries.push(result)
    })
    return jsonSourcePage(response, entries, skipped)
  }
}

function entryOf(
  item: Readonly<Record<string, unknown>>,
  location: string,
): SourceEntry | SkippedSourceItem {
  if (item.metricName !== TOKEN_METRIC) return { location, code: 'PRICE_UNIT_NOT_SUPPORTED' }
  const parts = partsOf(text(item.displayName))
  if (parts === null || !/^[A-Za-z0-9][A-Za-z0-9 ._-]{0,99}$/.test(parts.model))
    return { location, code: 'SOURCE_ROW_MALFORMED' }
  // 입력 종류(Text, Image, Audio, Video)가 표시되어 있으면 텍스트를 포함하는 가격만 사용한다.
  if (/\b(image|audio|video)\b/i.test(parts.qualifier) && !/\btext\b/i.test(parts.qualifier))
    return { location, code: 'PRICE_TYPE_NOT_SUPPORTED' }
  const localizations = Array.isArray(item.currencyCodeLocalizations)
    ? item.currencyCodeLocalizations
    : []
  const usd = localizations.find((entry) => isRecord(entry) && entry.currencyCode === 'USD')
  const prices = isRecord(usd) && Array.isArray(usd.prices) ? usd.prices : []
  const payg = prices.filter((price) => isRecord(price) && price.model === 'PAY_AS_YOU_GO')
  const rate =
    payg.length === 1 && isRecord(payg[0]) ? decimalTextOf(sourceText(payg[0].value)) : null
  if (rate === null) return { location, code: 'SOURCE_ROW_MALFORMED' }
  const context = contextOf(parts.qualifier)
  const partNumber = text(item.partNumber)
  return {
    key: partNumber,
    location,
    rows: [
      {
        location,
        market: { vendorChannel: 'csp_managed', serviceTier: parts.serviceTier },
        ...(context === null ? { sourceIssues: [CONDITION_UNKNOWN] } : {}),
        values: priceRowValues({
          provider: 'Oracle Cloud',
          channel: 'oci_generative_ai',
          modelId: parts.model,
          dimension: parts.dimension,
          unitQuantity: '1000000',
          rate,
          currency: 'USD',
          ...context,
          sourceRef: `${OCI_PRODUCTS_URL}#${partNumber}`,
        }),
      },
    ],
  }
}
