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
  FOOTNOTE,
  UNIT_CHANGED,
  fetchMarkdown,
  modelCellOf,
  officialRow,
  structureChanged,
} from './markdown-page'

export const ANTHROPIC_PRICING_URL = 'https://platform.claude.com/docs/en/about-claude/pricing.md'
export const ANTHROPIC_PARSER_VERSION = 'anthropic-pricing-md/1'

const MODEL_HEADERS = [
  'Model',
  'Base input tokens',
  '5m cache writes',
  '1h cache writes',
  'Cache hits and refreshes',
  'Output tokens',
] as const
const BATCH_HEADERS = ['Model', 'Batch input', 'Batch output'] as const
/** 열과 과금 항목의 대응이다. 1시간 캐시 쓰기는 캐시 유지 시간 조건을 표현할 수 없으므로 행을 만들지 않는다. */
const MODEL_COLUMNS: Readonly<Record<string, string>> = {
  'Base input tokens': 'input_token',
  '5m cache writes': 'cache_write',
  'Cache hits and refreshes': 'cache_read',
  'Output tokens': 'output_token',
}
const BATCH_COLUMNS: Readonly<Record<string, string>> = {
  'Batch input': 'input_token',
  'Batch output': 'output_token',
}

/** '$4 / MTok' 형식의 칸을 읽는다. 각주(<sup>)는 표시만 기록하고, 다른 단위는 null이다. 빈 칸과 '-'는 undefined다. */
function priceOf(
  cell: string,
): { readonly rate: string; readonly footnote: boolean } | null | undefined {
  const footnote = /<sup>.*?<\/sup>/i.test(cell)
  const text = cell.replace(/<sup>.*?<\/sup>/gi, '').trim()
  if (text === '' || text === '-') return undefined
  const match = /^\$(\d+(?:\.\d+)?)\s*\/\s*MTok$/.exec(text)
  return match === null ? null : { rate: match[1]!, footnote }
}

/**
 * Anthropic 공식 가격 문서의 Markdown 원문(`pricing.md`)에서 모델 가격 표와 배치 가격 표를 읽는다(2C 4-4). 표의 제목과
 * 열 이름이 등록한 구조와 다르면 후보를 만들지 않는다. 문서에 없는 적용일, 모델 대응, 다른 단위의 환산을 만들지
 * 않으며, 은퇴한 모델은 제외 사유만 기록한다.
 */
export class AnthropicPricingConnector implements SourceConnector {
  readonly parserVersion = ANTHROPIC_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    if (cursor !== null)
      throw new SourceConnectorError('SOURCE_CURSOR_INVALID', '가격 문서는 한 페이지다.', false)
    const { text, evidence } = await fetchMarkdown(this.http, ANTHROPIC_PRICING_URL)
    const tables = parseMarkdownTables(text)
    const models = findTable(tables, 'Model pricing', MODEL_HEADERS)
    if (models === null || models.rows.length === 0)
      throw structureChanged('Anthropic 모델 가격 표의 제목이나 열이 등록한 구조와 다르다.')
    const skipped: SkippedSourceItem[] = [
      { location: 'Model pricing:1h cache writes', code: 'CONDITION_NOT_SUPPORTED' },
    ]
    const entries: SourceEntry[] = [...this.entriesOf(models, MODEL_COLUMNS, {}, skipped)]
    const batch = findTable(tables, 'Batch processing', BATCH_HEADERS)
    if (batch === null) skipped.push({ location: 'Batch processing', code: 'SOURCE_TABLE_MISSING' })
    else entries.push(...this.entriesOf(batch, BATCH_COLUMNS, { batch: 'true' }, skipped))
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
    columns: Readonly<Record<string, string>>,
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
      if (/\bretired\b/i.test(model.note)) {
        skipped.push({ location: `L${row.line}`, code: 'MODEL_RETIRED' })
        continue
      }
      table.headers.forEach((header, index) => {
        const dimension = columns[header]
        if (dimension === undefined) return
        const price = priceOf(row.cells[index]!)
        if (price === undefined) return
        const issues: CandidateIssue[] =
          price === null ? [UNIT_CHANGED] : price.footnote ? [FOOTNOTE] : []
        const location = `L${row.line}:${header}`
        entries.push({
          key: `${model.name}|${dimension}|${values.batch ?? ''}`,
          location,
          rows: [
            officialRow({
              provider: 'Anthropic',
              model: model.name,
              dimension,
              rate: price?.rate ?? '',
              sourceRef: `${ANTHROPIC_PRICING_URL}#${table.heading === 'Model pricing' ? 'model-pricing' : 'batch-processing'}`,
              location,
              values,
              issues,
            }),
          ],
        })
      })
    }
    return entries
  }
}
