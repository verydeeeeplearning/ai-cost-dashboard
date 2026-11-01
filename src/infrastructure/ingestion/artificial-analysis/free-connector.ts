import 'server-only'
import { z } from 'zod'
import { ARTIFICIAL_ANALYSIS_METRICS } from '@/application/reference-data/model-performance-snapshot'
import {
  SourceConnectorError,
  type SourceConnector,
  type SourcePage,
} from '@/application/platform/ports/source-connector'
import { LosslessNumber, type SourceHttpClient } from '../http/source-http-client'
import { shiftDecimal } from '../units/source-units'
import { decimalString, calendarDate } from '@/infrastructure/reference-data/value-schema'

export const ARTIFICIAL_ANALYSIS_FREE_URL =
  'https://artificialanalysis.ai/api/v2/language/models/free'
const numeric = z
  .instanceof(LosslessNumber)
  .transform((value) => shiftDecimal(value.raw, 0))
  .pipe(decimalString)
const optionalNumber = numeric.nullable().optional()
const integer = z
  .instanceof(LosslessNumber)
  .transform((value) => Number(value.raw))
  .pipe(z.number().int().positive())
const identity = z.object({ id: z.string().min(1).max(200), name: z.string().min(1).max(200) })
const rowSchema = identity.extend({
  slug: z.string().min(1).max(200),
  release_date: calendarDate.nullable().optional(),
  model_creator: identity,
  evaluations: z.object(
    Object.fromEntries(ARTIFICIAL_ANALYSIS_METRICS.map((row) => [row.id, optionalNumber])),
  ),
  pricing: z
    .object({
      price_1m_input_tokens: optionalNumber,
      price_1m_output_tokens: optionalNumber,
      price_1m_cache_hit_tokens: optionalNumber,
      price_1m_cache_write_tokens: optionalNumber,
    })
    .optional(),
  performance: z
    .object({
      median_output_tokens_per_second: optionalNumber,
      median_time_to_first_token_seconds: optionalNumber,
      median_time_to_first_answer_token_seconds: optionalNumber,
      median_end_to_end_response_time_seconds: optionalNumber,
    })
    .optional(),
})
const schema = z.object({
  tier: z.enum(['free', 'pro', 'commercial']),
  intelligence_index_version: numeric,
  pagination: z.object({
    page: integer,
    page_size: integer,
    total_pages: integer,
    has_more: z.boolean(),
  }),
  data: z.array(rowSchema),
})

/** 내부 명령과 수집기가 같은 무료 응답·페이지 검증을 사용한다. */
export async function fetchArtificialAnalysisFreePage(
  http: SourceHttpClient,
  cursor: string | null,
) {
  const page = cursor === null ? 1 : Number(cursor)
  if (cursor !== null && (!/^[1-9]\d{0,3}$/.test(cursor) || !Number.isSafeInteger(page)))
    throw new SourceConnectorError(
      'SOURCE_CURSOR_INVALID',
      'AA 페이지 번호를 확인해야 한다.',
      false,
    )
  const { body, response } = await http.getJson(ARTIFICIAL_ANALYSIS_FREE_URL + '?page=' + page)
  const parsed = schema.safeParse(body)
  if (!parsed.success)
    throw new SourceConnectorError(
      'SOURCE_STRUCTURE_CHANGED',
      'AA 무료 응답의 형식을 확인해야 한다.',
      false,
    )
  const data = parsed.data,
    pagination = data.pagination
  if (
    pagination.page !== page ||
    page > pagination.total_pages ||
    pagination.has_more !== page < pagination.total_pages ||
    data.data.length > pagination.page_size ||
    new Set(data.data.map((row) => row.id)).size !== data.data.length
  )
    throw new SourceConnectorError(
      'SOURCE_STRUCTURE_CHANGED',
      'AA 페이지 종료와 모델 ID를 확인해야 한다.',
      false,
    )
  return { data, response, page }
}

/** 조직 내부의 무료 자료만 수집한다. 키·주소·유료 경로는 서버 등록부에서만 결정한다. */
export class ArtificialAnalysisFreeConnector implements SourceConnector {
  readonly parserVersion = 'artificial-analysis-free/1'
  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    const { data, response, page } = await fetchArtificialAnalysisFreePage(this.http, cursor)
    const pagination = data.pagination
    const modelPerformanceRows = data.data.map((row, index) => ({
      location: `aa:page:${page}:row:${index + 1}`,
      providerModelId: row.id,
      channel: 'artificial-analysis',
      region: null,
      payload: {
        name: row.name,
        sourceModel: row.name,
        sourceKey: 'artificial-analysis',
        organization: row.model_creator.name,
        accessibility: '',
        releaseDate: row.release_date ?? null,
        sourceValues: {
          id: row.id,
          slug: row.slug,
          creatorId: row.model_creator.id,
          pricing: row.pricing ?? null,
          performance: row.performance ?? null,
        },
        intelligenceIndexVersion: data.intelligence_index_version,
        scores: ARTIFICIAL_ANALYSIS_METRICS.flatMap((metric) => {
          const value = row.evaluations[metric.id]
          return value == null
            ? []
            : [
                {
                  metric: metric.id,
                  value,
                  conditions:
                    metric.id === 'artificial_analysis_intelligence_index'
                      ? { intelligence_index_version: data.intelligence_index_version }
                      : {},
                },
              ]
        }),
      },
    }))
    return {
      evidence: {
        sourceUrl: response.evidenceUrl,
        contentType: 'application/json',
        bytes: response.bytes,
        observedAt: response.observedAt,
        metadata: response.metadata,
      },
      rows: [],
      modelPerformanceRows,
      modelRows: modelPerformanceRows.map((row) => ({
        ...row,
        payload: {
          name: row.payload.name,
          provider: row.payload.organization,
          releasedAt: row.payload.releaseDate,
          sourceRef: response.evidenceUrl + '#' + row.providerModelId,
          listingPurpose: 'discovery',
        },
      })),
      skipped: [],
      nextCursor: pagination.has_more ? String(page + 1) : null,
      listComplete: true,
    }
  }
}
