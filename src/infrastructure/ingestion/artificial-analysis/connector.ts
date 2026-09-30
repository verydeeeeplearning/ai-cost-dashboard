import { z } from 'zod'

/**
 * Artificial Analysis 모델 목록 API다. Data Platform Terms는 원자료를 공개 대시보드에 표시하거나 다른 출처와 결합해
 * 제3자에게 제공하는 것을 금지하므로, 이 어댑터는 로컬 내부 교차 확인 도구(pnpm models:cross-check)만 사용한다.
 * 응답은 저장소에 커밋하지 않는 .data/에만 저장한다.
 */
export const ARTIFICIAL_ANALYSIS_MODELS_URL =
  'https://artificialanalysis.ai/api/v2/data/llms/models'

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export interface ArtificialAnalysisConnectorOptions {
  /** API 키다. 값은 오류 문구, 로그, 저장 파일에 포함하지 않는다. */
  readonly apiKey: string | undefined
  readonly fetch?: FetchLike
}

export interface ArtificialAnalysisModel {
  readonly slug: string
  readonly name: string
  readonly intelligenceIndex: number | undefined
}

export interface ArtificialAnalysisModels {
  readonly models: readonly ArtificialAnalysisModel[]
  /** 원래 응답이다. 로컬 .data/에만 저장한다. */
  readonly raw: unknown
}

/** 키가 없거나 요청이 실패했음을 나타낸다. 문구에는 키 값을 포함하지 않는다. */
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

const responseSchema = z.object({
  data: z.array(
    z.object({
      slug: z.string().min(1),
      name: z.string().min(1),
      evaluations: z
        .object({ artificial_analysis_intelligence_index: z.number().nullable().optional() })
        .optional(),
    }),
  ),
})

export class ArtificialAnalysisConnector {
  private readonly apiKey: string | undefined
  private readonly fetch: FetchLike

  constructor(options: ArtificialAnalysisConnectorOptions) {
    this.apiKey = options.apiKey
    this.fetch = options.fetch ?? ((url, init) => globalThis.fetch(url, init))
  }

  async getModels(): Promise<ArtificialAnalysisModels> {
    const apiKey = this.apiKey?.trim()
    if (apiKey === undefined || apiKey === '') {
      throw new ArtificialAnalysisRequestError(
        'API_KEY_MISSING',
        'ARTIFICIAL_ANALYSIS_API_KEY가 설정되지 않았다. .env.local에 키를 저장해야 한다.',
      )
    }
    let response: Response
    try {
      response = await this.fetch(ARTIFICIAL_ANALYSIS_MODELS_URL, {
        headers: { accept: 'application/json', 'x-api-key': apiKey },
      })
    } catch (error) {
      // 네트워크 오류 문구에 요청 머리글이 포함될 수 있으므로, 오류 종류만 기록한다.
      throw new ArtificialAnalysisRequestError(
        'REQUEST_FAILED',
        `요청에 실패했다(${error instanceof Error ? error.name : 'unknown'}).`,
      )
    }
    if (!response.ok) {
      throw new ArtificialAnalysisRequestError(
        'REQUEST_FAILED',
        `응답 상태가 ${response.status}이다.`,
        response.status,
      )
    }
    const raw: unknown = await response.json().catch(() => undefined)
    const parsed = responseSchema.safeParse(raw)
    if (!parsed.success) {
      throw new ArtificialAnalysisRequestError('INVALID_RESPONSE', '응답이 스키마와 다르다.')
    }
    return {
      raw,
      models: parsed.data.data.map(({ slug, name, evaluations }) => ({
        slug,
        name,
        intelligenceIndex: evaluations?.artificial_analysis_intelligence_index ?? undefined,
      })),
    }
  }
}
