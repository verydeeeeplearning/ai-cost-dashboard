import type { FieldIssue } from '@/application/errors'
import type { ExportedFile } from '@/application/ports/result-exporter'

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'

export interface PlatformRequestOptions {
  readonly method?: Method
  readonly body?: unknown
  /** 사용자 동작에서 만든 키를 재시도에도 그대로 사용할 수 있다. */
  readonly idempotencyKey?: string
  /** 조직·대상 전환 때 이미 시작한 조회와 토큰 재시도를 함께 취소한다. */
  readonly signal?: AbortSignal
}

export interface PlatformApiClientDependencies {
  readonly getToken: (options?: { readonly skipCache?: boolean }) => Promise<string | null>
  readonly fetcher?: typeof fetch
  readonly createKey?: () => string
}

interface ErrorResponse {
  readonly code?: unknown
  readonly message?: unknown
  readonly retryable?: unknown
  readonly requestId?: unknown
  readonly fieldErrors?: unknown
  readonly details?: unknown
}

/** 서버의 표준 오류를 화면이 코드와 요청 ID로 처리할 수 있게 보존한다. */
export class PlatformApiError extends Error {
  readonly code: string
  readonly status: number
  readonly retryable: boolean
  readonly requestId: string | null
  readonly fieldErrors: readonly FieldIssue[]
  readonly details: Readonly<Record<string, unknown>> | null

  constructor(status: number, response: ErrorResponse | null) {
    super(
      typeof response?.message === 'string'
        ? response.message
        : '요청을 처리하지 못했다. 페이지를 새로 고친 뒤 다시 시도한다.',
    )
    this.name = 'PlatformApiError'
    this.code = typeof response?.code === 'string' ? response.code : 'INTERNAL_ERROR'
    this.status = status
    this.retryable = response?.retryable === true
    this.requestId = typeof response?.requestId === 'string' ? response.requestId : null
    this.fieldErrors = Array.isArray(response?.fieldErrors)
      ? (response.fieldErrors as FieldIssue[])
      : []
    this.details =
      response?.details !== null &&
      typeof response?.details === 'object' &&
      !Array.isArray(response.details)
        ? (response.details as Record<string, unknown>)
        : null
  }
}

/** 보호 API의 토큰과 멱등 키를 설정하고, 세션 만료와 등록 전 상태를 한 번씩 복구한다. */
export class PlatformApiClient {
  private readonly fetcher: typeof fetch
  private readonly createKey: () => string

  constructor(private readonly dependencies: PlatformApiClientDependencies) {
    this.fetcher = dependencies.fetcher ?? fetch
    this.createKey = dependencies.createKey ?? (() => crypto.randomUUID())
  }

  async request<T = unknown>(path: string, options: PlatformRequestOptions = {}): Promise<T> {
    const response = await this.response(path, options)
    const body = await response.json().catch(() => null)
    options.signal?.throwIfAborted()
    return body as T
  }

  /** 같은 인증·오류 처리를 사용하며 성공한 첨부 파일만 반환한다. */
  async download(
    path: string,
    options: Pick<PlatformRequestOptions, 'signal'> = {},
  ): Promise<ExportedFile> {
    const response = await this.response(path, options)
    const fileName = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]
    if (!fileName)
      throw new PlatformApiError(500, {
        code: 'INTERNAL_ERROR',
        message: '실적 파일을 받지 못했다. 새 화면을 확인한 뒤 다시 시도한다.',
      })
    return {
      fileName,
      mimeType: response.headers.get('Content-Type') ?? 'application/octet-stream',
      content: await response.text(),
    }
  }

  private async response(path: string, options: PlatformRequestOptions = {}): Promise<Response> {
    requireApiPath(path)
    options.signal?.throwIfAborted()
    const method = options.method ?? 'GET'
    // 공개 기준정보 조회(현재 버전·모델·버전 목록과 상세)만 토큰 없이 요청한다. 가격 관리·근거·감사·철회는 보호 API다.
    const publicCatalog =
      method === 'GET' &&
      /^\/api\/catalog\/(?:current|models|releases(?:\/[^/?]+)?)(?:\?|$)/.test(path)
    const bootstrap = method === 'POST' && path === '/api/me'
    const mutation = method !== 'GET'
    const key = mutation && !bootstrap ? (options.idempotencyKey ?? this.createKey()) : null
    let token = publicCatalog ? null : await this.dependencies.getToken()
    if (!publicCatalog && token === null)
      throw new PlatformApiError(401, { code: 'UNAUTHENTICATED' })
    let refreshed = false
    let provisioned = false
    const fetcher = this.fetcher

    for (;;) {
      options.signal?.throwIfAborted()
      const headers: Record<string, string> = {}
      if (token !== null) headers.Authorization = `Bearer ${token}`
      if (mutation) headers['Content-Type'] = 'application/json'
      if (key !== null) headers['Idempotency-Key'] = key
      const response = await fetcher(path, {
        method,
        credentials: 'same-origin',
        headers,
        ...(options.signal === undefined ? {} : { signal: options.signal }),
        ...(mutation ? { body: JSON.stringify(options.body ?? {}) } : {}),
      })
      if (response.ok) return response
      const body: unknown = await response.json().catch(() => null)
      const error = toErrorResponse(body)

      if (!publicCatalog && response.status === 401 && !refreshed) {
        refreshed = true
        token = await this.dependencies.getToken({ skipCache: true })
        if (token !== null) continue
      }
      if (!publicCatalog && !bootstrap && !provisioned && error?.code === 'ACCOUNT_NOT_READY') {
        provisioned = true
        await this.request('/api/me', {
          method: 'POST',
          body: {},
          ...(options.signal === undefined ? {} : { signal: options.signal }),
        })
        token = await this.dependencies.getToken({ skipCache: true })
        if (token !== null) continue
      }
      throw new PlatformApiError(response.status, error)
    }
  }
}

function requireApiPath(path: string): void {
  if (!path.startsWith('/api/') || path.includes('\\')) {
    throw new TypeError('플랫폼 API는 같은 사이트의 /api/ 경로만 요청한다.')
  }
  const url = new URL(path, 'https://local.invalid')
  if (url.origin !== 'https://local.invalid' || !url.pathname.startsWith('/api/')) {
    throw new TypeError('플랫폼 API는 같은 사이트의 /api/ 경로만 요청한다.')
  }
}

function toErrorResponse(value: unknown): ErrorResponse | null {
  return value !== null && typeof value === 'object' ? (value as ErrorResponse) : null
}
