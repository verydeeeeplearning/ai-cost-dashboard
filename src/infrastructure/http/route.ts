import { PlatformError, type PlatformErrorCode } from '@/application/platform/platform-errors'
import type { PlatformComponent, PlatformConfig } from '@/infrastructure/config/platform-config'
import {
  classifyDatabaseError,
  databaseErrorLogFields,
  type DatabaseErrorLogFields,
} from '@/infrastructure/db/errors'
import { ERROR_RESPONSES, errorBody, jsonResponse } from '@/infrastructure/http/responses'

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE'

/** Next.js 16은 동적 경로의 인자를 Promise로 전달한다. */
export type RouteParams = Readonly<Record<string, string | string[]>>

export type RouteHandler = (
  request: Request,
  context: { readonly params: Promise<RouteParams> },
) => Promise<Response>

/** 처리 함수가 서버 로그에 추가하는 값이다. 로그 정책이 허용한 UUID와 판단 사유만 기록한다. */
export interface LogAnnotations {
  readonly actorId?: string
  readonly organizationId?: string
  /** 권한 판단 사유다. 예를 들어 404를 반환한 판단의 not_member, not_found다. */
  readonly reason?: string
}

export interface RouteContext {
  readonly request: Request
  readonly requestId: string
  readonly params: RouteParams
  annotate(fields: LogAnnotations): void
}

export interface RouteResult {
  readonly status: number
  readonly body: unknown
  readonly headers?: Readonly<Record<string, string>>
}

export interface RouteDefinition {
  readonly method: HttpMethod
  /** 서버 로그에 기록하는 경로 형식이다. 예를 들어 '/api/scenarios/:id/revisions'다. */
  readonly route: string
  /** 설정이 있어야 하는 구성 요소다. 설정이 없으면, 처리 함수를 실행하지 않고 503을 반환한다. */
  readonly requires?: readonly PlatformComponent[]
  readonly handle: (context: RouteContext) => Promise<RouteResult>
}

export interface RouteDependencies {
  readonly config: PlatformConfig
  readonly requestId: () => string
  /** 처리 시간 측정에 사용하는 현재 시각(밀리초)이다. */
  readonly now: () => number
  /** 서버 로그 한 줄(JSON)을 기록한다. */
  readonly log: (line: string) => void
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const REASON = /^[a-z][a-z_]{0,39}$/
const VERCEL_ID = /^[\w:.-]{1,120}$/

/**
 * Route Handler의 공통 처리를 만든다. 요청 ID를 만들고, 필요한 설정을 확인하며, 처리 결과를 JSON 응답으로 바꾼다. 또한
 * 예외는 오류 코드의 응답으로 바꾸고, 본문에는 스택 추적과 SQL을 포함하지 않는다. 마지막으로 요청마다 로그 정책이 허용한
 * 항목만 JSON 한 줄로 기록한다.
 */
export function defineRoute(
  definition: RouteDefinition,
  dependencies: RouteDependencies,
): RouteHandler {
  return async (request, segment) => {
    const requestId = dependencies.requestId()
    const started = dependencies.now()
    const annotations: { actorId?: string; organizationId?: string; reason?: string } = {}
    let response: Response
    let errorCode: PlatformErrorCode | null = null
    let dbFields: DatabaseErrorLogFields | null = null
    try {
      const missing = (definition.requires ?? []).filter(
        (component) => dependencies.config[component] === null,
      )
      if (missing.length > 0) {
        throw new PlatformError('PLATFORM_NOT_CONFIGURED')
      }
      const params = await segment.params
      const result = await definition.handle({
        request,
        requestId,
        params,
        annotate: (fields) => Object.assign(annotations, fields),
      })
      response = jsonResponse(result.status, result.body, requestId, result.headers)
    } catch (error) {
      const failure = toFailure(error)
      errorCode = failure.code
      dbFields = failure.db
      response = jsonResponse(
        ERROR_RESPONSES[failure.code].status,
        errorBody(failure.code, requestId, failure.options),
        requestId,
      )
    }
    dependencies.log(
      JSON.stringify({
        requestId,
        ...optional('vercelId', request.headers.get('x-vercel-id'), VERCEL_ID),
        method: request.method.toUpperCase(),
        route: definition.route,
        status: response.status,
        durationMs: Math.round(dependencies.now() - started),
        ...(errorCode === null ? {} : { errorCode }),
        ...optional('actorId', annotations.actorId, UUID),
        ...optional('organizationId', annotations.organizationId, UUID),
        ...optional('reason', annotations.reason, REASON),
        ...(dbFields === null ? {} : dbLogFields(dbFields)),
      }),
    )
    return response
  }
}

interface Failure {
  readonly code: PlatformErrorCode
  readonly options: Parameters<typeof errorBody>[2]
  readonly db: DatabaseErrorLogFields | null
}

/** 예외를 오류 코드로 바꾼다. 저장소 어댑터가 바꾸지 않은 DB 오류는 분류로 코드를 정한다. */
function toFailure(error: unknown): Failure {
  if (error instanceof PlatformError) {
    return {
      code: error.code,
      options: {
        message: error.publicMessage,
        fieldErrors: error.fieldErrors,
        details: error.details,
      },
      db: null,
    }
  }
  const classification = classifyDatabaseError(error)
  const db =
    classification.kind === 'unknown' && classification.code === null
      ? null
      : databaseErrorLogFields(error)
  switch (classification.kind) {
    case 'unavailable':
    case 'retryable_conflict':
      return { code: 'STORAGE_UNAVAILABLE', options: {}, db }
    case 'integrity_violation':
      return { code: 'INTEGRITY_VIOLATION', options: {}, db }
    default:
      return { code: 'INTERNAL_ERROR', options: {}, db }
  }
}

function optional(name: string, value: string | null | undefined, pattern: RegExp) {
  return value !== null && value !== undefined && pattern.test(value) ? { [name]: value } : {}
}

function dbLogFields(fields: DatabaseErrorLogFields) {
  return {
    ...(fields.code === null ? {} : { dbCode: fields.code }),
    ...(fields.constraint === null ? {} : { dbConstraint: fields.constraint }),
    ...(fields.table === null ? {} : { dbTable: fields.table }),
  }
}
