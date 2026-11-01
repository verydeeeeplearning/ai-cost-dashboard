import 'server-only'
import { ARTIFICIAL_ANALYSIS_FREE_URL, fetchArtificialAnalysisFreePage } from './free-connector'
import {
  SourceHttpClient,
  SourceHttpError,
  type AddressLookup,
  type FetchLike,
} from '../http/source-http-client'

export type { FetchLike }
export const ARTIFICIAL_ANALYSIS_MODELS_URL = ARTIFICIAL_ANALYSIS_FREE_URL
const MAX_PAGES = 100

export interface ArtificialAnalysisConnectorOptions {
  readonly apiKey: string | undefined
  readonly fetch?: FetchLike
  readonly lookup?: AddressLookup
}
export interface ArtificialAnalysisModel {
  readonly slug: string
  readonly name: string
  readonly intelligenceIndex: number | undefined
}
export interface ArtificialAnalysisModels {
  readonly models: readonly ArtificialAnalysisModel[]
  readonly intelligenceIndexVersion: string
  /** 페이지별 원래 응답이다. 내부 .data/에만 저장한다. */
  readonly raw: { readonly pages: readonly unknown[] }
}
export class ArtificialAnalysisRequestError extends Error {
  constructor(
    readonly code: 'API_KEY_MISSING' | 'REQUEST_FAILED' | 'INVALID_RESPONSE',
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'ArtificialAnalysisRequestError'
  }
}

/** 내부 교차 확인용이다. 무료 API만 사용하며 부분 목록은 성공으로 반환하지 않는다. */
export class ArtificialAnalysisConnector {
  constructor(private readonly options: ArtificialAnalysisConnectorOptions) {}

  async getModels(): Promise<ArtificialAnalysisModels> {
    const apiKey = this.options.apiKey?.trim()
    if (!apiKey)
      throw new ArtificialAnalysisRequestError(
        'API_KEY_MISSING',
        'ARTIFICIAL_ANALYSIS_API_KEY가 필요하다.',
      )
    const http = new SourceHttpClient(
      {
        origin: 'https://artificialanalysis.ai',
        pathPrefixes: ['/api/v2/language/models/free'],
        credential: { header: 'x-api-key', envVar: 'ARTIFICIAL_ANALYSIS_API_KEY' },
      },
      {
        fetch: this.options.fetch,
        lookup: this.options.lookup,
        env: { ARTIFICIAL_ANALYSIS_API_KEY: apiKey },
      },
    )
    const pages: unknown[] = [],
      models: ArtificialAnalysisModel[] = []
    const ids = new Set<string>(),
      slugs = new Set<string>()
    let cursor: string | null = null
    let context: string | undefined
    let version = ''
    try {
      do {
        if (pages.length >= MAX_PAGES) throw new Error('page limit')
        const { data, response, page } = await fetchArtificialAnalysisFreePage(http, cursor)
        if (data.pagination.total_pages > MAX_PAGES) throw new Error('page limit')
        const current = JSON.stringify([
          data.tier,
          data.intelligence_index_version,
          data.pagination.page_size,
          data.pagination.total_pages,
        ])
        if (context !== undefined && context !== current) throw new Error('page context')
        context = current
        version = data.intelligence_index_version
        pages.push(JSON.parse(new TextDecoder().decode(response.bytes)))
        for (const row of data.data) {
          if (ids.has(row.id) || slugs.has(row.slug)) throw new Error('duplicate model')
          ids.add(row.id)
          slugs.add(row.slug)
          const value = row.evaluations.artificial_analysis_intelligence_index
          models.push({
            slug: row.slug,
            name: row.name,
            intelligenceIndex: value == null ? undefined : Number(value),
          })
        }
        cursor = data.pagination.has_more ? String(page + 1) : null
      } while (cursor !== null)
    } catch (error) {
      // 원래 예외·응답 본문은 인증 값을 포함할 수 있어 노출하지 않는다.
      const requestFailed = error instanceof SourceHttpError
      throw new ArtificialAnalysisRequestError(
        requestFailed ? 'REQUEST_FAILED' : 'INVALID_RESPONSE',
        requestFailed
          ? 'Artificial Analysis 요청에 실패했다.'
          : 'Artificial Analysis 응답이나 페이지 구성이 올바르지 않다.',
        requestFailed ? error.status : undefined,
      )
    }
    return { models, intelligenceIndexVersion: version, raw: { pages } }
  }
}
