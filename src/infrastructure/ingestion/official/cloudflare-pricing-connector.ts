import {
  SourceConnectorError,
  type SkippedSourceItem,
  type SourceConnector,
  type SourcePage,
} from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { findTable, parseMarkdownTables } from '../markdown/markdown-table'
import { priceRowValues, resolveDuplicates, type SourceEntry } from '../source-rows'
import { fetchMarkdown, structureChanged } from './markdown-page'

export const CLOUDFLARE_PRICING_URL =
  'https://developers.cloudflare.com/workers-ai/platform/pricing/index.md'
export const CLOUDFLARE_PARSER_VERSION = 'cloudflare-workers-ai-md/1'

const HEADERS = ['Model', 'Price in Tokens', 'Price in Neurons'] as const
const DIMENSIONS: Readonly<Record<string, string>> = {
  input: 'input_token',
  'cached input': 'cache_read',
  output: 'output_token',
}
/** Workers AI 모델 ID다(예: @cf/openai/gpt-oss-120b). 다른 글은 행을 만들지 않는다. */
const MODEL_ID = /^@cf\/[a-z0-9][a-z0-9._/-]{0,99}$/i

/**
 * 가격 칸을 줄(<br>)별 가격으로 나눈다. 각 줄은 '$0.350 per M input tokens' 형식이어야 하며, 다른 형식의 줄이 있으면
 * null이다.
 */
function pricesOf(cell: string): readonly (readonly [string, string])[] | null {
  const parts = cell
    .split(/<br\s*\/?>/i)
    .map((part) => part.trim())
    .filter((part) => part !== '')
  const prices = parts.map((part) => {
    const match = /^\$(\d+(?:\.\d+)?) per M (input|cached input|output) tokens$/.exec(part)
    return match === null ? null : ([DIMENSIONS[match[2]!]!, match[1]!] as const)
  })
  return prices.length === 0 || prices.some((price) => price === null)
    ? null
    : (prices as (readonly [string, string])[])
}

/**
 * Cloudflare Workers AI 가격 문서의 Markdown 원문에서 LLM 모델 가격 표를 읽는다(2D 7-2). 토큰 가격 칸의 입력·캐시
 * 읽기·출력 가격(100만 토큰당 USD)을 나누어 기록하고, Neuron 단위 가격은 같은 값의 다른 표기이므로 읽지 않는다.
 * 임베딩·이미지·음성 표는 계산 대상이 아니므로 읽지 않는다.
 */
export class CloudflarePricingConnector implements SourceConnector {
  readonly parserVersion = CLOUDFLARE_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    if (cursor !== null)
      throw new SourceConnectorError('SOURCE_CURSOR_INVALID', '가격 문서는 한 페이지다.', false)
    const { text, evidence } = await fetchMarkdown(this.http, CLOUDFLARE_PRICING_URL)
    const table = findTable(parseMarkdownTables(text), 'LLM model pricing', HEADERS)
    if (table === null || table.rows.length === 0)
      throw structureChanged('Cloudflare LLM 가격 표의 제목이나 열이 등록한 구조와 다르다.')
    const skipped: SkippedSourceItem[] = table.brokenRows.map((line) => ({
      location: `L${line}`,
      code: 'SOURCE_ROW_MALFORMED',
    }))
    const entries: SourceEntry[] = []
    for (const row of table.rows) {
      const modelId = row.cells[0]!.trim()
      const prices = pricesOf(row.cells[1]!)
      if (!MODEL_ID.test(modelId)) {
        skipped.push({ location: `L${row.line}`, code: 'SOURCE_ROW_MALFORMED' })
        continue
      }
      if (prices === null) {
        skipped.push({ location: `L${row.line}`, code: 'SOURCE_CELL_UNSUPPORTED' })
        continue
      }
      entries.push({
        key: modelId,
        location: `L${row.line}`,
        rows: prices.map(([dimension, rate]) => ({
          location: `L${row.line}:${dimension}`,
          market: { vendorChannel: 'direct' as const },
          values: priceRowValues({
            provider: 'Cloudflare',
            channel: 'workers_ai',
            modelId,
            dimension,
            unitQuantity: '1000000',
            rate,
            currency: 'USD',
            sourceRef: `${CLOUDFLARE_PRICING_URL}#${modelId}`,
          }),
        })),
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
