import type { CandidateIssue } from '@/application/platform/ports/ingestion'
import {
  SourceConnectorError,
  type SkippedSourceItem,
  type SourceConnector,
  type SourcePage,
} from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { findTable, parseMarkdownTables } from '../markdown/markdown-table'
import { resolveDuplicates, type SourceEntry } from '../source-rows'
import {
  UNIT_CHANGED,
  fetchMarkdown,
  modelCellOf,
  officialRow,
  structureChanged,
} from './markdown-page'

export const XAI_MODELS_URL = 'https://docs.x.ai/developers/models.md'
export const XAI_PARSER_VERSION = 'xai-models-md/1'

const HEADERS = [
  'Model',
  'Context',
  'Input / 1M tokens',
  'Cached input / 1M tokens',
  'Output / 1M tokens',
] as const
const COLUMNS: Readonly<Record<string, string>> = {
  'Input / 1M tokens': 'input_token',
  'Cached input / 1M tokens': 'cache_read',
  'Output / 1M tokens': 'output_token',
}
const CONDITION_UNKNOWN: CandidateIssue = {
  code: 'SOURCE_CONDITION_UNKNOWN',
  severity: 'blocking',
  field: 'contextFrom',
}

/** 모델 칸의 괄호 설명(예: '< 200k prompt tokens')을 문맥 조건으로 바꾼다. 등록하지 않은 설명은 null이다. */
function contextOf(note: string): Readonly<Record<string, string>> | null {
  if (note === '') return {}
  const match = /^(<|≥) (\d{1,4})k prompt tokens$/.exec(note)
  if (match === null) return null
  const tokens = String(Number(match[2]) * 1000)
  return match[1] === '<' ? { contextUntil: tokens } : { contextFrom: tokens }
}

/**
 * xAI 모델 문서의 Markdown 원문(`models.md`)에서 텍스트 API 가격 표를 읽는다(2D 7-2). 모델 칸의 프롬프트 길이 기준
 * (예: '≥ 200k prompt tokens')은 문맥 조건으로 기록하고, 해석할 수 없는 기준은 조건을 추정하지 않고 발행을 막는다.
 * 이미지·음성 가격 표는 토큰 단가가 아니므로 읽지 않는다.
 */
export class XaiModelsConnector implements SourceConnector {
  readonly parserVersion = XAI_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    if (cursor !== null)
      throw new SourceConnectorError('SOURCE_CURSOR_INVALID', '가격 문서는 한 페이지다.', false)
    const { text, evidence } = await fetchMarkdown(this.http, XAI_MODELS_URL)
    const table = findTable(parseMarkdownTables(text), 'Text API Pricing', HEADERS)
    if (table === null || table.rows.length === 0)
      throw structureChanged('xAI 텍스트 API 가격 표의 제목이나 열이 등록한 구조와 다르다.')
    const skipped: SkippedSourceItem[] = table.brokenRows.map((line) => ({
      location: `L${line}`,
      code: 'SOURCE_ROW_MALFORMED',
    }))
    const entries: SourceEntry[] = []
    for (const row of table.rows) {
      const model = modelCellOf(row.cells[0]!)
      if (model === null) {
        skipped.push({ location: `L${row.line}`, code: 'SOURCE_ROW_MALFORMED' })
        continue
      }
      const context = contextOf(model.note)
      table.headers.forEach((header, index) => {
        const dimension = COLUMNS[header]
        if (dimension === undefined) return
        const cell = row.cells[index]!.trim()
        if (cell === '' || cell === '-') return
        const rate = /^\$(\d+(?:\.\d+)?)$/.exec(cell)?.[1] ?? null
        const issues: CandidateIssue[] = []
        if (rate === null) issues.push(UNIT_CHANGED)
        if (context === null) issues.push(CONDITION_UNKNOWN)
        const location = `L${row.line}:${header}`
        entries.push({
          key: `${model.name}|${dimension}|${model.note}`,
          location,
          rows: [
            officialRow({
              provider: 'xAI',
              model: model.name,
              dimension,
              rate: rate ?? '',
              sourceRef: `${XAI_MODELS_URL}#${model.name}`,
              location,
              market: { vendorChannel: 'direct' },
              values: context ?? {},
              issues,
            }),
          ],
        })
      })
    }
    const resolved = resolveDuplicates(entries)
    return {
      evidence,
      rows: resolved.rows,
      skipped: [...skipped, ...resolved.skipped],
      nextCursor: null,
    }
  }
}
