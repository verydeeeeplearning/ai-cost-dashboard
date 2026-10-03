import { lookup as dnsLookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { SourceConnectorError } from '@/application/platform/ports/source-connector'
import { MAX_SOURCE_EVIDENCE_BYTES } from '@/domain/platform/catalog/source-evidence'

/** 요청 1건의 제한 시간(20초)이다. 응답 머리글과 본문 읽기를 모두 포함한다. */
export const SOURCE_REQUEST_TIMEOUT_MS = 20_000
/** 응답 1건의 원문 크기 한도(5MiB)다. */
export const SOURCE_MAX_RESPONSE_BYTES = MAX_SOURCE_EVIDENCE_BYTES
const USER_AGENT = 'ai-cost-dashboard-price-ingestion/1'
/**
 * 근거에 보관하는 응답 머리글과 메타데이터 키다. DB의 허용 키(status, contentType, etag, lastModified)와 같고, 쿠키,
 * 내부 추적 값 같은 나머지 머리글은 보관하지 않는다.
 */
const ALLOWED_METADATA = [
  ['content-type', 'contentType'],
  ['etag', 'etag'],
  ['last-modified', 'lastModified'],
] as const

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>
/** 호스트 이름을 IP 주소 목록으로 해석한다. */
export type AddressLookup = (hostname: string) => Promise<readonly string[]>

/**
 * 서버 등록부에 둔 출처 1개의 요청 범위다. 사용자 입력과 외부 문서는 origin, 경로, 키 참조를 지정하지 못한다. 키
 * 원문은 등록부에 두지 않고, 서버 환경 변수 이름만 둔다.
 */
export interface SourceEndpoint {
  readonly origin: string
  readonly pathPrefixes: readonly string[]
  readonly credential?: {
    readonly header: string
    readonly scheme?: 'Bearer'
    readonly envVar: string
  }
  /** 출처별 응답 크기 한도다. 생략하면 기본 한도(5MiB)를 적용한다. */
  readonly maxBytes?: number
  /** 모든 요청에 붙이는 고정 머리글이다. 예를 들어 Anthropic API의 anthropic-version이다. 비밀 값은 넣지 않는다. */
  readonly headers?: Readonly<Record<string, string>>
}

export type SourceHttpErrorCode =
  | 'SCRAPLING_NOT_CONFIGURED'
  | 'SOURCE_URL_NOT_ALLOWED'
  | 'SOURCE_NOT_CONFIGURED'
  | 'SOURCE_REDIRECT_BLOCKED'
  | 'SOURCE_TIMEOUT'
  | 'SOURCE_RESPONSE_TOO_LARGE'
  | 'SOURCE_RATE_LIMITED'
  | 'SOURCE_HTTP_ERROR'
  | 'SOURCE_NETWORK_ERROR'
  | 'SOURCE_INVALID_JSON'
  | 'SOURCE_SENSITIVE_RESPONSE'

/**
 * 외부 출처 요청의 실패다. 메시지와 필드는 이 모듈이 만든 문장과 안전한 주소(origin과 경로)만 포함하고, 응답 본문,
 * 원래 오류 메시지, 인증 키, 쿼리 문자열을 포함하지 않는다.
 */
export class SourceHttpError extends SourceConnectorError {
  declare readonly code: SourceHttpErrorCode

  constructor(
    code: SourceHttpErrorCode,
    message: string,
    readonly url: string,
    retryable: boolean,
    readonly status?: number,
    readonly retryAfterSeconds?: number,
  ) {
    super(code, message, retryable)
    this.name = 'SourceHttpError'
  }
}

/** 원문에 적힌 JSON 숫자다. 부동소수점으로 바꾸지 않고, 원래 10진 표기를 raw에 보존한다. */
export class LosslessNumber {
  constructor(readonly raw: string) {}

  toString(): string {
    return this.raw
  }

  toJSON(): string {
    return this.raw
  }
}

type SourceTextReviver = (
  key: string,
  value: unknown,
  context?: { readonly source?: string },
) => unknown

const losslessReviver: SourceTextReviver = (_key, value, context) => {
  if (typeof value !== 'number') return value
  if (context?.source === undefined) {
    throw new Error('JSON 원문 숫자 표기를 읽을 수 없는 실행 환경이다.')
  }
  return new LosslessNumber(context.source)
}

/** JSON을 해석하고, 모든 숫자를 LosslessNumber로 반환한다. 문자열 값은 그대로 둔다. */
export function parseLosslessJson(text: string): unknown {
  return JSON.parse(text, losslessReviver as (key: string, value: unknown) => unknown)
}

/** 응답 원문과 근거에 보관할 허용 메타데이터다. */
export interface SourceResponse {
  readonly url: string
  /** 원문 근거에 기록하는 주소다. 쿼리 문자열과 사용자 정보를 제외한 origin과 경로다. */
  readonly evidenceUrl: string
  readonly status: number
  readonly bytes: Uint8Array
  readonly byteLength: number
  readonly contentType: string | null
  readonly metadata: Readonly<Record<string, string | number>>
  readonly observedAt: Date
}

export interface SourceHttpClientOptions {
  readonly fetch?: FetchLike
  readonly lookup?: AddressLookup
  readonly env?: Readonly<Record<string, string | undefined>>
  readonly now?: () => Date
  readonly timeoutMs?: number
  readonly maxBytes?: number
}

const defaultLookup: AddressLookup = async (hostname) =>
  (await dnsLookup(hostname, { all: true, verbatim: true })).map(({ address }) => address)

/**
 * 등록한 출처 1개만 요청하는 서버 전용 HTTP 클라이언트다. https, 등록 origin과 경로, 공인 IP 주소를 검사하고,
 * 리다이렉트를 따라가지 않는다. 요청마다 20초와 5MiB 한도를 적용하며, 실패한 요청을 스스로 반복하지 않는다. 재시도
 * 여부는 오류의 retryable로 호출자가 결정한다.
 */
export class SourceHttpClient {
  private readonly fetch: FetchLike
  private readonly lookup: AddressLookup
  private readonly env: Readonly<Record<string, string | undefined>>
  private readonly now: () => Date
  private readonly timeoutMs: number
  private readonly maxBytes: number

  constructor(
    private readonly endpoint: SourceEndpoint,
    options: SourceHttpClientOptions = {},
  ) {
    this.fetch = options.fetch ?? ((url, init) => globalThis.fetch(url, init))
    this.lookup = options.lookup ?? defaultLookup
    this.env = options.env ?? process.env
    this.now = options.now ?? (() => new Date())
    this.timeoutMs = options.timeoutMs ?? SOURCE_REQUEST_TIMEOUT_MS
    this.maxBytes = options.maxBytes ?? endpoint.maxBytes ?? SOURCE_MAX_RESPONSE_BYTES
  }

  /**
   * 응답이 준 다음 페이지 주소를 검사한다. 주소가 없으면 null이고, 등록 범위 밖이거나 상대 주소이면
   * SOURCE_URL_NOT_ALLOWED로 거부한다.
   */
  nextPageUrl(candidate: string | null | undefined): string | null {
    if (candidate === null || candidate === undefined || candidate === '') return null
    return this.allowedUrl(candidate).href
  }

  async getJson(
    url: string,
  ): Promise<{ readonly response: SourceResponse; readonly body: unknown }> {
    const response = await this.get(url, 'application/json')
    let text: string
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(response.bytes)
      const body = parseLosslessJson(text)
      const secret =
        this.endpoint.credential === undefined
          ? undefined
          : this.env[this.endpoint.credential.envVar]
      if (secret && JSON.stringify(body).includes(secret))
        throw new SourceHttpError(
          'SOURCE_SENSITIVE_RESPONSE',
          '응답에 인증 비밀 값이 포함되어 보관하지 않는다.',
          safeUrl(response.url),
          false,
          response.status,
        )
      return { response, body }
    } catch (error) {
      if (error instanceof SourceHttpError) throw error
      throw new SourceHttpError(
        'SOURCE_INVALID_JSON',
        '응답이 올바른 JSON이 아니다.',
        safeUrl(response.url),
        false,
        response.status,
      )
    }
  }

  async get(url: string, accept = '*/*'): Promise<SourceResponse> {
    const target = this.allowedUrl(url)
    const safe = safeUrl(target.href)
    const headers = new Headers({ ...this.endpoint.headers, accept, 'user-agent': USER_AGENT })
    const secrets = this.applyCredential(headers, safe)
    await this.checkAddresses(target, safe)

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.timeoutMs)
    try {
      let response: Response
      try {
        response = await this.fetch(target.href, {
          headers,
          redirect: 'manual',
          signal: controller.signal,
        })
      } catch (error) {
        if (error instanceof SourceHttpError) throw error
        throw transportError(controller.signal.aborted, safe)
      }
      if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
        await response.body?.cancel().catch(() => undefined)
        throw new SourceHttpError(
          'SOURCE_REDIRECT_BLOCKED',
          '출처가 리다이렉트를 반환했다. 리다이렉트는 따라가지 않는다.',
          safe,
          false,
          response.status,
        )
      }
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined)
        throw this.statusError(response, safe)
      }
      const declared = Number(response.headers.get('content-length') ?? Number.NaN)
      if (declared > this.maxBytes) {
        await response.body?.cancel().catch(() => undefined)
        throw tooLarge(this.maxBytes, safe)
      }
      const bytes = await this.readBody(response, controller.signal, safe)
      if (
        secrets.length > 0 &&
        secrets.some((secret) => new TextDecoder().decode(bytes).includes(secret))
      )
        throw new SourceHttpError(
          'SOURCE_SENSITIVE_RESPONSE',
          '응답에 인증 비밀 값이 포함되어 보관하지 않는다.',
          safe,
          false,
          response.status,
        )
      return Object.freeze({
        url: target.href,
        evidenceUrl: safe,
        status: response.status,
        bytes,
        byteLength: bytes.byteLength,
        contentType: response.headers.get('content-type'),
        metadata: Object.freeze(metadataOf(response, secrets)),
        observedAt: this.now(),
      })
    } finally {
      clearTimeout(timer)
    }
  }

  private allowedUrl(value: string): URL {
    let url: URL
    try {
      url = new URL(value)
    } catch {
      throw notAllowed('등록 출처')
    }
    const safe = safeUrl(url.href)
    const hostname = url.hostname.replace(/^\[|\]$/g, '')
    const allowed =
      url.protocol === 'https:' &&
      url.username === '' &&
      url.password === '' &&
      isIP(hostname) === 0 &&
      url.origin === this.endpoint.origin &&
      this.endpoint.pathPrefixes.some(
        (prefix) => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`),
      )
    if (!allowed) throw notAllowed(safe)
    return url
  }

  /** 키 참조를 서버 환경 변수에서 해석해 머리글에 넣고, 응답 검사에 사용할 비밀 값 목록을 반환한다. */
  private applyCredential(headers: Headers, safe: string): readonly string[] {
    const credential = this.endpoint.credential
    if (credential === undefined) return []
    const secret = this.env[credential.envVar]
    if (secret === undefined || secret === '') {
      throw new SourceHttpError(
        'SOURCE_NOT_CONFIGURED',
        '출처의 인증 키가 서버에 설정되지 않았다.',
        safe,
        false,
      )
    }
    const value = credential.scheme === undefined ? secret : `${credential.scheme} ${secret}`
    headers.set(credential.header, value)
    return [secret, value]
  }

  /** 호스트가 사설망, 루프백, 링크 로컬 주소로 해석되면 요청하지 않는다. */
  private async checkAddresses(url: URL, safe: string): Promise<void> {
    let addresses: readonly string[]
    try {
      addresses = await this.lookup(url.hostname)
    } catch {
      throw new SourceHttpError(
        'SOURCE_NETWORK_ERROR',
        '출처 호스트를 해석하지 못했다.',
        safe,
        true,
      )
    }
    if (addresses.length === 0 || !addresses.every(isPublicAddress)) throw notAllowed(safe)
  }

  private statusError(response: Response, safe: string): SourceHttpError {
    if (response.status === 429) {
      return new SourceHttpError(
        'SOURCE_RATE_LIMITED',
        '출처가 요청 한도 초과(429)를 반환했다.',
        safe,
        true,
        429,
        retryAfterSeconds(response.headers.get('retry-after'), this.now()),
      )
    }
    return new SourceHttpError(
      'SOURCE_HTTP_ERROR',
      `출처가 상태 ${response.status}을 반환했다.`,
      safe,
      response.status >= 500,
      response.status,
    )
  }

  private async readBody(
    response: Response,
    signal: AbortSignal,
    safe: string,
  ): Promise<Uint8Array> {
    if (response.body === null) return new Uint8Array()
    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let total = 0
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        total += value.byteLength
        if (total > this.maxBytes) {
          await reader.cancel().catch(() => undefined)
          throw tooLarge(this.maxBytes, safe)
        }
        chunks.push(value)
      }
    } catch (error) {
      if (error instanceof SourceHttpError) throw error
      throw transportError(signal.aborted, safe)
    }
    const bytes = new Uint8Array(total)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }
    return bytes
  }
}

/** 오류와 로그에 쓰는 주소다. 쿼리 문자열과 사용자 정보를 제외한다. */
function safeUrl(href: string): string {
  const url = new URL(href)
  return `${url.origin}${url.pathname}`
}

function notAllowed(safe: string): SourceHttpError {
  return new SourceHttpError(
    'SOURCE_URL_NOT_ALLOWED',
    '등록한 출처 범위 밖의 주소는 요청하지 않는다.',
    safe,
    false,
  )
}

function tooLarge(maxBytes: number, safe: string): SourceHttpError {
  return new SourceHttpError(
    'SOURCE_RESPONSE_TOO_LARGE',
    `응답 크기가 한도 ${maxBytes}바이트를 넘는다.`,
    safe,
    false,
  )
}

function transportError(aborted: boolean, safe: string): SourceHttpError {
  return aborted
    ? new SourceHttpError('SOURCE_TIMEOUT', '출처 응답이 제한 시간을 넘었다.', safe, true)
    : new SourceHttpError('SOURCE_NETWORK_ERROR', '출처와 통신하지 못했다.', safe, true)
}

function metadataOf(
  response: Response,
  secrets: readonly string[],
): Record<string, string | number> {
  const metadata: Record<string, string | number> = { status: response.status }
  for (const [header, key] of ALLOWED_METADATA) {
    const value = response.headers.get(header)
    if (value === null || secrets.some((secret) => value.includes(secret))) continue
    metadata[key] = value
  }
  return metadata
}

/** Retry-After의 초 또는 HTTP 날짜를 초로 바꾼다. 해석할 수 없으면 undefined다. */
function retryAfterSeconds(value: string | null, now: Date): number | undefined {
  if (value === null) return undefined
  if (/^\d+$/.test(value.trim())) return Number(value.trim())
  const date = Date.parse(value)
  if (Number.isNaN(date)) return undefined
  return Math.max(0, Math.ceil((date - now.getTime()) / 1000))
}

/** 공인 인터넷 주소이면 true다. 사설망, 루프백, 링크 로컬, 공유 주소, 예약·멀티캐스트 대역은 false다. */
function isPublicAddress(address: string): boolean {
  const version = isIP(address)
  if (version === 4) return isPublicIpv4(address)
  if (version !== 6) return false
  const lower = address.toLowerCase()
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower)
  if (mapped !== null) return isPublicIpv4(mapped[1]!)
  if (lower === '::' || lower === '::1') return false
  const first = Number.parseInt(lower.split(':')[0] || '0', 16)
  // fc00::/7 고유 로컬, fe80::/10 링크 로컬, ff00::/8 멀티캐스트
  return (first & 0xfe00) !== 0xfc00 && (first & 0xffc0) !== 0xfe80 && (first & 0xff00) !== 0xff00
}

function isPublicIpv4(address: string): boolean {
  const [a = 0, b = 0, c = 0] = address.split('.').map(Number)
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19))
  )
}
