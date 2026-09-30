import {
  SourceConnectorError,
  type SkippedSourceItem,
  type SourceConnector,
  type SourcePage,
} from '@/application/platform/ports/source-connector'
import type { ServiceTier } from '@/domain/value-objects/vendor-price-key'
import type { SourceHttpClient } from '../http/source-http-client'
import { parseMarkdownTables, type MarkdownTable } from '../markdown/markdown-table'
import { resolveDuplicates, type SourceEntry } from '../source-rows'
import { fetchMarkdown, officialRow, structureChanged } from './markdown-page'

export const GEMINI_PRICING_URL = 'https://ai.google.dev/gemini-api/docs/pricing.md.txt'
export const GEMINI_PARSER_VERSION = 'gemini-pricing-md/1'

/** 모델 가격 표의 머리글이다. 세 번째 열 이름이 단가 단위(100만 토큰당 USD)를 밝힌다. */
const PRICE_HEADERS = ['', 'Free Tier', 'Paid Tier, per 1M tokens in USD'] as const
/** 표 제목(처리 등급)과 가격 조건이다. 배치는 기존 공식 문서 커넥터와 같이 배치 조건으로 기록한다. */
const TIERS: Readonly<
  Record<string, { readonly batch: string; readonly serviceTier: ServiceTier }>
> = {
  Standard: { batch: '', serviceTier: 'standard' },
  Batch: { batch: 'true', serviceTier: 'standard' },
  Flex: { batch: '', serviceTier: 'flex' },
  Priority: { batch: '', serviceTier: 'priority' },
}
const DIMENSIONS: readonly (readonly [RegExp, string])[] = [
  [/^Input price\b/, 'input_token'],
  [/^Output price\b/, 'output_token'],
  [/^Context caching price$/, 'cache_read'],
]
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** 가격 칸 1개에서 읽은 단가와 조건이다. 빈 조건은 빈 문자열이다. */
export interface PaidPrice {
  readonly rate: string
  readonly contextFrom: string
  readonly contextUntil: string
  readonly effectiveFrom: string
  readonly effectiveUntil: string
}

type Qualifier =
  | { readonly kind: 'plain' }
  | { readonly kind: 'until' | 'from'; readonly tokens: string }
  | { readonly kind: 'through' | 'starting'; readonly date: string }

const plain = (rate: string, conditions: Partial<PaidPrice> = {}): PaidPrice => ({
  rate,
  contextFrom: '',
  contextUntil: '',
  effectiveFrom: '',
  effectiveUntil: '',
  ...conditions,
})

/** 'December 31, 2026' 형식의 날짜를 YYYY-MM-DD로 바꾼다. 없는 날짜는 null이다. */
function dateOf(month: string, day: string, year: string): string | null {
  const index = MONTHS.indexOf(month)
  if (index < 0) return null
  const date = new Date(Date.UTC(Number(year), index, Number(day)))
  return date.getUTCDate() === Number(day) ? date.toISOString().slice(0, 10) : null
}

/** 가격 뒤의 조건 글을 해석한다. 등록하지 않은 글은 null이다. */
function qualifierOf(text: string): Qualifier | null {
  const rest = text.replace(/[.\s]+$/, '').trim()
  if (rest === '') return { kind: 'plain' }
  const context = /^, prompts (<=|>) (\d{1,4})k(?: tokens?)?$/.exec(rest)
  if (context !== null)
    return {
      kind: context[1] === '<=' ? 'until' : 'from',
      tokens: String(Number(context[2]) * 1000),
    }
  const change = /^(through|starting) ([A-Z][a-z]+) (\d{1,2}), (\d{4})$/.exec(rest)
  if (change === null) return null
  const date = dateOf(change[2]!, change[3]!, change[4]!)
  return date === null ? null : { kind: change[1] as 'through' | 'starting', date }
}

/**
 * 유료 등급 칸의 가격을 읽는다(2D 7-2). 문맥 길이 구간(prompts <= 200k)과 예정된 가격 변경(through / starting 날짜)은
 * 조건으로 나누고, 입력 종류별 가격이 있으면 텍스트 입력의 가격만 사용한다. 캐시 보관료는 시간당 보관 가격이므로
 * 읽지 않는다. 'Not available'과 빈 칸은 undefined이고, 등록한 형식이 아니면 null이다.
 */
export function paidPricesOf(cell: string): readonly PaidPrice[] | null | undefined {
  const text = cell
    .replace(/\^(?:\\\*)+\^/g, '')
    .replace(/\\\*/g, '')
    .replace(/\\([<>])/g, '$1')
    .replace(
      /\$\d+(?:\.\d+)? \/ 1,000,000 tokens per hour \(storage price\)(?: (?:through|starting) [A-Z][a-z]+ \d{1,2}, \d{4}\.?)?/g,
      '',
    )
    .trim()
  if (text === '' || text === '-' || /^Not available\b/.test(text)) return undefined
  const segments = [...text.matchAll(/\$(\d+(?:\.\d+)?)([^$]*)/g)]
  if (segments.length === 0 || !text.startsWith('$')) return null
  const parsed = segments.map(([, rate, rest]) => {
    const modality = /^\s*\(([^)]*)\)(.*)$/s.exec(rest!)
    return {
      rate: rate!,
      modality: modality?.[1] ?? null,
      qualifier: qualifierOf(modality?.[2] ?? rest!),
    }
  })
  // 입력 종류가 표시되어 있으면 텍스트를 포함하는 가격만 사용한다.
  const kept = parsed.some(({ modality }) => modality !== null)
    ? parsed.filter(({ modality }) => modality !== null && /\btext\b/.test(modality))
    : parsed
  if (kept.length === 0 || kept.some(({ qualifier }) => qualifier === null)) return null
  const [first, second] = kept.map(({ rate, qualifier }) => ({ rate, ...qualifier! }))
  if (kept.length === 1 && first!.kind === 'plain') return [plain(first!.rate)]
  if (kept.length !== 2) return null
  if (first!.kind === 'until' && second!.kind === 'from' && first!.tokens === second!.tokens)
    return [
      plain(first!.rate, { contextUntil: first!.tokens }),
      plain(second!.rate, { contextFrom: second!.tokens }),
    ]
  if (first!.kind === 'through' && second!.kind === 'starting') {
    const [year, month, day] = first!.date.split('-').map(Number)
    const next = new Date(Date.UTC(year!, month! - 1, day! + 1)).toISOString().slice(0, 10)
    if (next !== second!.date) return null
    return [
      plain(first!.rate, { effectiveUntil: second!.date }),
      plain(second!.rate, { effectiveFrom: second!.date }),
    ]
  }
  return null
}

/** 모델 절(## 제목) 아래 첫 줄의 API 모델 ID다. 제목마다 ID 목록을 기록한다. */
function modelIdsByHeading(text: string): ReadonlyMap<string, readonly string[]> {
  const ids = new Map<string, readonly string[]>()
  let heading: string | null = null
  for (const line of text.split(/\r?\n/)) {
    const title = /^##\s+(.+?)\s*$/.exec(line)
    if (title !== null) {
      heading = title[1]!
      continue
    }
    if (/^#/.test(line)) heading = null
    if (heading === null || ids.has(heading) || !/^\*\[`/.test(line)) continue
    ids.set(
      heading,
      [...line.matchAll(/`([a-z0-9][a-z0-9._-]{0,99})`/g)].map((match) => match[1]!),
    )
  }
  return ids
}

/**
 * Google Gemini API 가격 문서의 Markdown 원문(`pricing.md.txt`)을 읽는다(2D 7-2). 모델 절(## 모델)의 처리 등급 표
 * (### Standard, Batch, Flex, Priority)에서 유료 등급의 입력·출력·캐시 읽기 가격을 읽고, 모델 ID는 절 첫 줄의 API
 * 모델 ID를 사용한다. 절이 여러 모델 ID를 함께 적으면 같은 가격 표를 모든 ID에 기록하고, 모델 ID가 없는 절은 대응을
 * 추정하지 않고 제외한다.
 */
export class GeminiPricingConnector implements SourceConnector {
  readonly parserVersion = GEMINI_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    if (cursor !== null)
      throw new SourceConnectorError('SOURCE_CURSOR_INVALID', '가격 문서는 한 페이지다.', false)
    const { text, evidence } = await fetchMarkdown(this.http, GEMINI_PRICING_URL)
    const ids = modelIdsByHeading(text)
    const tables = parseMarkdownTables(text).filter(
      (table) =>
        table.headers.length === PRICE_HEADERS.length &&
        table.headers.every((header, index) => header === PRICE_HEADERS[index]),
    )
    if (tables.length === 0)
      throw structureChanged('Gemini 가격 문서에 등록한 구조의 모델 가격 표가 없다.')
    const entries: SourceEntry[] = []
    const skipped: SkippedSourceItem[] = []
    for (const table of tables) entries.push(...this.entriesOf(table, ids, skipped))
    if (entries.length === 0)
      throw structureChanged('Gemini 가격 문서의 모델 가격 표에서 가격을 읽지 못했다.')
    const resolved = resolveDuplicates(entries)
    return {
      evidence,
      rows: resolved.rows,
      skipped: [...skipped, ...resolved.skipped],
      nextCursor: null,
    }
  }

  private entriesOf(
    table: MarkdownTable,
    ids: ReadonlyMap<string, readonly string[]>,
    skipped: SkippedSourceItem[],
  ): SourceEntry[] {
    const tierName = table.heading !== null && table.heading in TIERS ? table.heading : 'Standard'
    const tier = TIERS[tierName]!
    const section = tierName === table.heading ? table.parentHeading : table.heading
    const modelIds = section === null ? [] : (ids.get(section) ?? [])
    if (modelIds.length === 0) {
      skipped.push({ location: `L${table.rows[0]?.line ?? 0}`, code: 'MODEL_ID_MISSING' })
      return []
    }
    for (const line of table.brokenRows)
      skipped.push({ location: `L${line}`, code: 'SOURCE_ROW_MALFORMED' })
    const entries: SourceEntry[] = []
    for (const row of table.rows) {
      const label = row.cells[0]!
      const dimension = DIMENSIONS.find(([pattern]) => pattern.test(label))?.[1]
      if (dimension === undefined) continue
      const prices = paidPricesOf(row.cells[2]!)
      if (prices === undefined) continue
      if (prices === null) {
        skipped.push({ location: `L${row.line}`, code: 'SOURCE_CELL_UNSUPPORTED' })
        continue
      }
      const rowLocation = `L${row.line}:${label}`
      for (const modelId of modelIds)
        for (const price of prices)
          entries.push({
            key: [
              modelId,
              dimension,
              tierName,
              price.contextFrom,
              price.contextUntil,
              price.effectiveFrom,
              price.effectiveUntil,
            ].join('|'),
            location: rowLocation,
            rows: [
              officialRow({
                provider: 'Google',
                model: modelId,
                dimension,
                rate: price.rate,
                sourceRef: `${GEMINI_PRICING_URL}#${modelId}`,
                location: rowLocation,
                market: { vendorChannel: 'direct', serviceTier: tier.serviceTier },
                values: {
                  batch: tier.batch,
                  contextFrom: price.contextFrom,
                  contextUntil: price.contextUntil,
                  effectiveFrom: price.effectiveFrom,
                  effectiveUntil: price.effectiveUntil,
                },
              }),
            ],
          })
    }
    return entries
  }
}
