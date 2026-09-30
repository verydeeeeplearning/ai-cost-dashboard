import type { CandidateIssue } from '@/application/platform/ports/ingestion'
import {
  SourceConnectorError,
  type SkippedSourceItem,
  type SourceConnector,
  type SourcePage,
} from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { findTable, parseMarkdownTables, type MarkdownTable } from '../markdown/markdown-table'
import { resolveDuplicates, type SourceEntry } from '../source-rows'
import {
  UNIT_CHANGED,
  fetchMarkdown,
  modelCellOf,
  officialRow,
  structureChanged,
} from './markdown-page'

export const OPENAI_PRICING_URL = 'https://developers.openai.com/api/docs/pricing.md'
export const OPENAI_PARSER_VERSION = 'openai-pricing-md/1'

const HEADERS = [
  'Model',
  'Short context input',
  'Short context cached input',
  'Short context cache writes',
  'Short context output',
  'Long context input',
  'Long context cached input',
  'Long context cache writes',
  'Long context output',
] as const
const DIMENSIONS: Readonly<Record<string, string>> = {
  input: 'input_token',
  'cached input': 'cache_read',
  'cache writes': 'cache_write',
  output: 'output_token',
}
/** 문서가 단가 단위를 밝히는 문장이다. 이 문장이 없으면 단위를 확인할 수 없다. */
const UNIT_SENTENCE = 'Prices per 1M tokens.'

const CONDITION_UNKNOWN: CandidateIssue = {
  code: 'SOURCE_CONDITION_UNKNOWN',
  severity: 'blocking',
  field: 'contextFrom',
}

/** '$2.00' 형식의 칸이다. 빈 칸과 '-'는 undefined, 다른 형식은 null이다. */
function priceOf(cell: string): string | null | undefined {
  const text = cell.trim()
  if (text === '' || text === '-') return undefined
  return /^\$(\d+(?:\.\d+)?)$/.exec(text)?.[1] ?? null
}

/**
 * OpenAI 공식 가격 문서의 Markdown 원문(`pricing.md`)에서 표준 가격 표와 배치 가격 표를 읽는다(2C 4-4). 단위는 문서의
 * 'Prices per 1M tokens.' 문장으로 확인한다. 짧은·긴 문맥 가격은 모델 칸의 기준(예를 들어 <272K)으로 문맥 조건을
 * 기록하고, 기준이 없는 긴 문맥 가격은 조건을 추정하지 않고 발행을 막는다. Flex, Fast 같은 다른 등급 표는 이번
 * 단계에서 읽지 않는다.
 */
export class OpenAiPricingConnector implements SourceConnector {
  readonly parserVersion = OPENAI_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    if (cursor !== null)
      throw new SourceConnectorError('SOURCE_CURSOR_INVALID', '가격 문서는 한 페이지다.', false)
    const { text, evidence } = await fetchMarkdown(this.http, OPENAI_PRICING_URL)
    if (!text.includes(UNIT_SENTENCE))
      throw structureChanged('OpenAI 가격 문서에서 단가 단위 문장을 찾지 못했다.')
    const tables = parseMarkdownTables(text)
    const standard = findTable(tables, 'Standard pricing data', HEADERS)
    if (standard === null || standard.rows.length === 0)
      throw structureChanged('OpenAI 표준 가격 표의 제목이나 열이 등록한 구조와 다르다.')
    const skipped: SkippedSourceItem[] = []
    const entries = this.entriesOf(standard, {}, skipped)
    const batch = findTable(tables, 'Batch pricing data', HEADERS)
    if (batch === null)
      skipped.push({ location: 'Batch pricing data', code: 'SOURCE_TABLE_MISSING' })
    else entries.push(...this.entriesOf(batch, { batch: 'true' }, skipped))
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
    values: Readonly<Record<string, string>>,
    skipped: SkippedSourceItem[],
  ): SourceEntry[] {
    for (const line of table.brokenRows)
      skipped.push({ location: `L${line}`, code: 'SOURCE_ROW_MALFORMED' })
    const entries: SourceEntry[] = []
    for (const row of table.rows) {
      const model = modelCellOf(row.cells[0]!)
      if (model === null) {
        skipped.push({ location: `L${row.line}`, code: 'SOURCE_ROW_MALFORMED' })
        continue
      }
      const threshold = /^<(\d{1,4})K context length$/.exec(model.note)
      const tokens = threshold === null ? null : String(Number(threshold[1]) * 1000)
      table.headers.forEach((header, index) => {
        const match = /^(Short|Long) context (.+)$/.exec(header)
        const dimension = match === null ? undefined : DIMENSIONS[match[2]!]
        if (match === null || dimension === undefined) return
        const price = priceOf(row.cells[index]!)
        if (price === undefined) return
        const long = match[1] === 'Long'
        const issues: CandidateIssue[] = []
        if (price === null) issues.push(UNIT_CHANGED)
        const context: Record<string, string> = {}
        if (tokens !== null) {
          if (long) context.contextFrom = tokens
          else context.contextUntil = tokens
        } else if (long) issues.push(CONDITION_UNKNOWN)
        const location = `L${row.line}:${header}`
        entries.push({
          key: `${model.name}|${dimension}|${values.batch ?? ''}|${long ? 'long' : 'short'}`,
          location,
          rows: [
            officialRow({
              provider: 'OpenAI',
              model: model.name,
              dimension,
              rate: price ?? '',
              sourceRef: `${OPENAI_PRICING_URL}#${values.batch === 'true' ? 'batch' : 'standard'}`,
              location,
              values: { ...values, ...context },
              issues,
            }),
          ],
        })
      })
    }
    return entries
  }
}
