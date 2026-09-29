import type { z } from 'zod'
import {
  benchmarkRowsSchema,
  gpuSpecsSchema,
  optionsSchema,
  type InferenceXBenchmarkRow,
  type InferenceXGpuSpecs,
  type InferenceXOptions,
} from './inferencex-schema'

export type { InferenceXBenchmarkRow, InferenceXGpuSpecs, InferenceXOptions }

/** 기본 주소다. InferenceX Data API v1은 인증이 없고, 교차 출처 호출을 허용하지 않는다(K2). */
export const INFERENCEX_API_BASE_URL = 'https://inferencex.semianalysis.com/api/v1'
/**
 * 요청에 보내는 도구 식별 문자열이다. 브라우저 번들 검사(`scripts/check-client-bundle.mjs`)는 도구 식별 문자열로 조회
 * 코드가 번들에 포함되지 않았는지 확인한다.
 */
export const INFERENCEX_USER_AGENT = 'ai-cost-dashboard-benchmark-snapshot/1'
/** 모델 1개의 벤치마크 응답 크기 한도(5MiB)다. */
export const MAX_RESPONSE_BYTES = 5 * 1024 * 1024
const MIN_INTERVAL_MS = 1000
const MAX_RETRIES = 2

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export interface InferenceXConnectorOptions {
  readonly fetch?: FetchLike
  readonly baseUrl?: string
  readonly now?: () => Date
  readonly sleep?: (ms: number) => Promise<void>
}

/** 조회 기록이다. 스냅숏의 출처 필드에 그대로 보관한다. */
export interface InferenceXRequestRecord {
  readonly url: string
  readonly status: number
  /** 압축을 푼 응답 본문의 UTF-8 바이트 수다. */
  readonly bytes: number
  /** 응답을 받은 시각(ISO 8601)이다. */
  readonly retrievedAt: string
  readonly apiVersion: string
}

export interface InferenceXResponse<T> {
  readonly data: T
  readonly request: InferenceXRequestRecord
}

/** 요청이 실패했거나 응답을 해석할 수 없음을 나타낸다. status는 HTTP 오류 응답에만 있다. */
export class InferenceXRequestError extends Error {
  constructor(
    message: string,
    readonly url: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'InferenceXRequestError'
  }
}

export interface SchemaIssue {
  readonly path: string
  readonly message: string
}

/** 응답이 스키마를 위반했음을 나타낸다. */
export class InferenceXSchemaError extends Error {
  constructor(
    message: string,
    readonly url: string,
    readonly issues: readonly SchemaIssue[],
  ) {
    super(message)
    this.name = 'InferenceXSchemaError'
  }
}

/**
 * InferenceX Data API를 조회하는 Node 전용 어댑터다. 응답은 스키마로 검증하고, 알 수 없는 필드는 허용한다. 요청
 * 시작 간격은 최소 1초이며, 네트워크 오류와 5xx 응답은 최대 2회 재시도한다. 4xx 응답은 재시도하지 않는다.
 */
export class InferenceXConnector {
  private readonly fetch: FetchLike
  private readonly baseUrl: string
  private readonly now: () => Date
  private readonly sleep: (ms: number) => Promise<void>
  private lastRequestAt: number | undefined

  constructor(options: InferenceXConnectorOptions = {}) {
    this.fetch = options.fetch ?? ((url, init) => globalThis.fetch(url, init))
    this.baseUrl = options.baseUrl ?? INFERENCEX_API_BASE_URL
    this.now = options.now ?? (() => new Date())
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
  }

  getOptions(): Promise<InferenceXResponse<InferenceXOptions>> {
    return this.get('/views/options', optionsSchema)
  }

  getGpuSpecs(): Promise<InferenceXResponse<InferenceXGpuSpecs>> {
    return this.get('/views/gpu-specs', gpuSpecsSchema)
  }

  /** 표시 모델 이름(예를 들어 Qwen-3.5-397B-A17B)의 최신 벤치마크 행이다. */
  getBenchmarks(model: string): Promise<InferenceXResponse<readonly InferenceXBenchmarkRow[]>> {
    return this.get(`/benchmarks?${new URLSearchParams({ model }).toString()}`, benchmarkRowsSchema)
  }

  private async get<T>(path: string, schema: z.ZodType<T>): Promise<InferenceXResponse<T>> {
    const url = `${this.baseUrl}${path}`
    let attempt = 0
    for (;;) {
      try {
        return await this.request(url, schema)
      } catch (error) {
        if (!retryable(error) || attempt >= MAX_RETRIES) {
          throw error instanceof InferenceXRequestError || error instanceof InferenceXSchemaError
            ? error
            : new InferenceXRequestError(`요청에 실패했다: ${String(error)}`, url)
        }
        attempt += 1
      }
    }
  }

  private async request<T>(url: string, schema: z.ZodType<T>): Promise<InferenceXResponse<T>> {
    await this.throttle()
    const response = await this.fetch(url, {
      headers: {
        accept: 'application/json',
        'accept-encoding': 'gzip',
        'user-agent': INFERENCEX_USER_AGENT,
      },
    })
    if (!response.ok) {
      throw new InferenceXRequestError(`응답 상태가 ${response.status}이다.`, url, response.status)
    }
    const declared = Number(response.headers.get('content-length') ?? Number.NaN)
    if (declared > MAX_RESPONSE_BYTES) {
      throw new InferenceXRequestError(
        `응답 크기가 한도 ${MAX_RESPONSE_BYTES}바이트를 넘는다.`,
        url,
      )
    }
    const text = await response.text()
    const bytes = new TextEncoder().encode(text).length
    if (bytes > MAX_RESPONSE_BYTES) {
      throw new InferenceXRequestError(
        `응답 크기가 한도 ${MAX_RESPONSE_BYTES}바이트를 넘는다.`,
        url,
      )
    }
    let body: unknown
    try {
      body = JSON.parse(text)
    } catch {
      throw new InferenceXRequestError('응답이 JSON이 아니다.', url)
    }
    const parsed = schema.safeParse(body)
    if (!parsed.success) {
      throw new InferenceXSchemaError(
        '응답이 스키마와 다르다.',
        url,
        parsed.error.issues.map((issue) => ({
          path: issue.path.map(String).join('.'),
          message: issue.message,
        })),
      )
    }
    return Object.freeze({
      data: parsed.data,
      request: Object.freeze({
        url,
        status: response.status,
        bytes,
        retrievedAt: this.now().toISOString(),
        apiVersion: apiVersionOf(body, this.baseUrl),
      }),
    })
  }

  /** 직전 요청 시작 뒤 1초가 지나지 않았으면, 남은 시간만큼 기다린다. */
  private async throttle(): Promise<void> {
    const started = this.now().getTime()
    if (this.lastRequestAt !== undefined) {
      const wait = this.lastRequestAt + MIN_INTERVAL_MS - started
      if (wait > 0) {
        await this.sleep(wait)
      }
    }
    this.lastRequestAt = this.now().getTime()
  }
}

/** 네트워크 오류와 5xx 응답만 재시도한다. */
function retryable(error: unknown): boolean {
  if (error instanceof InferenceXRequestError) {
    return error.status !== undefined && error.status >= 500
  }
  return !(error instanceof InferenceXSchemaError)
}

/** 응답의 apiVersion 필드를 우선하고, 없으면, 기본 주소의 마지막 경로(예를 들어 v1)를 사용한다. */
function apiVersionOf(body: unknown, baseUrl: string): string {
  if (typeof body === 'object' && body !== null && 'apiVersion' in body) {
    const { apiVersion } = body as { apiVersion: unknown }
    if (typeof apiVersion === 'string' && apiVersion.length > 0) return apiVersion
  }
  return new URL(baseUrl).pathname.split('/').filter(Boolean).at(-1) ?? 'unknown'
}
