import { ApplicationError } from '@/application/errors'
import type { Hasher } from '@/application/ports/hasher'
import { executeIdempotently } from '@/application/platform/idempotency'
import type { CurrentActorPort } from '@/application/platform/ports/current-actor'
import type { IdempotencyStore } from '@/application/platform/ports/idempotency-store'
import type { TransactionalPorts, UnitOfWork } from '@/application/platform/ports/unit-of-work'
import {
  fieldErrorsFromIssues,
  PlatformError,
  type PlatformErrorCode,
} from '@/application/platform/platform-errors'
import { PlatformDomainError } from '@/domain/platform/platform-error'
import { DomainError, InvalidInputError } from '@/domain/errors/domain-error'
import type { Actor } from '@/domain/platform/access/authorize'
import type { PlatformComponent, PlatformConfig } from '@/infrastructure/config/platform-config'
import {
  classifyDatabaseError,
  databaseErrorLogFields,
  databaseLogEntries,
  type DatabaseErrorLogFields,
} from '@/infrastructure/db/errors'
import {
  ERROR_RESPONSES,
  errorBody,
  jsonResponse,
  fileResponse,
} from '@/infrastructure/http/responses'
import { requireSameOrigin } from '@/infrastructure/http/origin'
import { readMutationBody } from '@/infrastructure/http/request-body'
import { z } from 'zod'

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE'

/**
 * Next.js 16은 동적 경로의 인자를 Promise로 전달한다. 반면 동적 인자가 없는 정적 경로에는 params를 전달하지 않으므로,
 * 공통 처리 함수는 빈 인자 객체를 사용한다.
 */
export type RouteParams = Readonly<Record<string, string | string[]>>

export type RouteHandler = (
  request: Request,
  context: { readonly params?: Promise<RouteParams> },
) => Promise<Response>

/** Next API export는 필수 params 문맥을 받아 내부 핸들러에 그대로 전달한다. */
export type NextRouteHandler = (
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
  /** 파일 응답의 원문이다. 지정하면 JSON 직렬화를 수행하지 않는다. 원문 근거는 바이트를 그대로 전송한다. */
  readonly content?: string | Uint8Array
  readonly headers?: Readonly<Record<string, string>>
  readonly errorCode?: PlatformErrorCode
}

export interface RouteDefinition {
  readonly method: HttpMethod
  /** 서버 로그에 기록하는 경로 형식이다. 예를 들어 '/api/scenarios/:id/revisions'다. */
  readonly route: string
  /** 설정이 있어야 하는 구성 요소다. 설정이 없으면, 처리 함수를 실행하지 않고, 503을 반환한다. */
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
const ERROR_NAME = /^[A-Za-z][A-Za-z0-9_]{0,59}$/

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
    let errorName: string | null = null
    let dbFields: DatabaseErrorLogFields | null = null
    try {
      const missing = (definition.requires ?? []).filter(
        (component) => dependencies.config[component] === null,
      )
      if (missing.length > 0) {
        throw new PlatformError('PLATFORM_NOT_CONFIGURED')
      }
      const params = (await segment.params) ?? {}
      const result = await definition.handle({
        request,
        requestId,
        params,
        annotate: (fields) => Object.assign(annotations, fields),
      })
      errorCode = result.errorCode ?? null
      response =
        result.content === undefined
          ? jsonResponse(result.status, result.body, requestId, result.headers)
          : fileResponse(result.status, result.content, requestId, result.headers)
    } catch (error) {
      const failure = toFailure(error)
      errorCode = failure.code
      errorName = failure.errorName
      dbFields = failure.db
      response = jsonResponse(
        failure.status ?? ERROR_RESPONSES[failure.code].status,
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
        ...optional('errorName', errorName, ERROR_NAME),
        ...optional('actorId', annotations.actorId, UUID),
        ...optional('organizationId', annotations.organizationId, UUID),
        ...optional('reason', annotations.reason, REASON),
        ...(dbFields === null ? {} : databaseLogEntries(dbFields)),
      }),
    )
    return response
  }
}

export interface MutationContext<
  TBody,
  TPorts extends TransactionalPorts = TransactionalPorts,
> extends RouteContext {
  readonly actor: Actor
  readonly body: TBody
  readonly idempotencyKey: string | null
  readonly now: Date
  /** 일반 변경 요청은 업무와 멱등 완료를 이 포트의 같은 트랜잭션에서 실행한다. */
  readonly transaction: TPorts | null
  readonly prepared?: unknown
}

export interface MutationRouteDefinition<
  TBody,
  TPorts extends TransactionalPorts = TransactionalPorts,
> {
  readonly method: 'POST' | 'PATCH' | 'DELETE'
  readonly route: string
  readonly requires?: readonly PlatformComponent[]
  readonly schema: z.ZodType<TBody>
  readonly maxBodyBytes?: number
  readonly idempotencyExempt?: boolean
  readonly allowRegistration?: boolean
  readonly persistBody?: (body: unknown) => unknown
  readonly authorizeReplay: (context: MutationContext<TBody, TPorts>) => Promise<unknown>
  readonly prepare?: (context: MutationContext<TBody, TPorts>) => Promise<unknown>
  readonly handle: (context: MutationContext<TBody, TPorts>) => Promise<RouteResult>
}

export interface MutationRouteDependencies<
  TPorts extends TransactionalPorts = TransactionalPorts,
> extends RouteDependencies {
  readonly currentActor: CurrentActorPort
  /** 처리 시간 측정 시계와 구분하는 요청 시작의 실제 UTC 시각이다. */
  readonly requestNow?: () => Date
  readonly idempotency?: {
    readonly store: IdempotencyStore
    readonly unitOfWork: UnitOfWork<TPorts>
    readonly hasher: Hasher
  }
}

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,200}$/
const BEARER = /^Bearer\s+\S+$/i

/** 쓰기 요청의 설정, 출처, 본문, 멱등 키, 행위자, 업무 순서를 공통으로 적용한다. */
export function defineMutationRoute<TBody, TPorts extends TransactionalPorts = TransactionalPorts>(
  definition: MutationRouteDefinition<TBody, TPorts>,
  dependencies: MutationRouteDependencies<TPorts>,
): RouteHandler {
  return defineRoute(
    {
      method: definition.method,
      route: definition.route,
      requires: ['database', 'auth', ...(definition.requires ?? [])],
      handle: async (routeContext) => {
        const { rawBody, key } = await prepareMutationRequest(routeContext.request, definition)
        const actor = await authenticatedMutationActor(
          dependencies.currentActor,
          routeContext,
          definition,
        )
        const now = dependencies.requestNow?.() ?? new Date()
        const prepared = definition.prepare
          ? await definition.prepare({
              ...routeContext,
              actor,
              body: validateMutationBody(definition.schema, rawBody),
              idempotencyKey: key,
              now,
              transaction: null,
            })
          : undefined
        const handleValidated = async (transaction: TPorts | null): Promise<RouteResult> => {
          const body = validateMutationBody(definition.schema, rawBody)
          return definition.handle({
            ...routeContext,
            actor,
            body,
            idempotencyKey: key,
            now,
            transaction,
            prepared,
          })
        }
        if (definition.idempotencyExempt) return handleValidated(null)
        if (actor.kind !== 'user') throw new PlatformError('ACCOUNT_NOT_READY')
        if (dependencies.idempotency === undefined)
          throw new PlatformError('PLATFORM_NOT_CONFIGURED')
        const result = await executeIdempotently(
          {
            ...dependencies.idempotency,
            actorUserId: actor.userId,
            key: key!,
            route: `${definition.method} ${definition.route}`,
            params: Object.fromEntries(
              Object.entries(routeContext.params).map(([name, value]) => [
                name,
                Array.isArray(value) ? value.join('/') : value,
              ]),
            ),
            body: rawBody,
            now,
            persistBody: definition.persistBody,
            beforeReplay: (transaction) =>
              definition.authorizeReplay({
                ...routeContext,
                actor,
                body: validateMutationBody(definition.schema, rawBody),
                idempotencyKey: key,
                now,
                transaction,
                prepared,
              }),
          },
          async (tx) => {
            try {
              return await handleValidated(tx)
            } catch (error) {
              const failure = toFailure(error)
              const status = failure.status ?? ERROR_RESPONSES[failure.code].status
              if (status >= 500) throw error
              return {
                status,
                body: errorBody(failure.code, routeContext.requestId, failure.options),
                errorCode: failure.code,
              }
            }
          },
        )
        const code = result.status >= 400 ? responseErrorCode(result.body) : null
        const body =
          result.replayed && code !== null && isErrorBody(result.body)
            ? { ...result.body, requestId: routeContext.requestId }
            : result.body
        return {
          status: result.status,
          body,
          headers: result.headers,
          ...(code === null ? {} : { errorCode: code }),
        }
      },
    },
    dependencies,
  )
}

async function prepareMutationRequest<TBody, TPorts extends TransactionalPorts>(
  request: Request,
  definition: MutationRouteDefinition<TBody, TPorts>,
): Promise<{ readonly rawBody: unknown; readonly key: string | null }> {
  requireSameOrigin(request)
  const rawBody = await readMutationBody(request, definition.maxBodyBytes)
  const key = request.headers.get('idempotency-key')
  if (!definition.idempotencyExempt && (key === null || !IDEMPOTENCY_KEY.test(key))) {
    throw new PlatformError('IDEMPOTENCY_KEY_REQUIRED')
  }
  if (!BEARER.test(request.headers.get('authorization') ?? '')) {
    throw new PlatformError('UNAUTHENTICATED')
  }
  return { rawBody, key }
}

async function authenticatedMutationActor<TBody, TPorts extends TransactionalPorts>(
  currentActor: CurrentActorPort,
  context: RouteContext,
  definition: MutationRouteDefinition<TBody, TPorts>,
): Promise<Actor> {
  const actor = await currentActor.current()
  if (actor.kind === 'anonymous' || actor.kind === 'system') {
    throw new PlatformError('UNAUTHENTICATED')
  }
  if (actor.kind === 'registration_required' && !definition.allowRegistration) {
    throw new PlatformError('ACCOUNT_NOT_READY')
  }
  if (actor.kind === 'user') context.annotate({ actorId: actor.userId })
  return actor
}

function validateMutationBody<TBody>(schema: z.ZodType<TBody>, rawBody: unknown): TBody {
  const parsed = schema.safeParse(rawBody)
  if (!parsed.success) {
    const malformed = parsed.error.issues.some((issue) => issue.code === 'unrecognized_keys')
    throw new PlatformError(malformed ? 'MALFORMED_REQUEST' : 'VALIDATION_FAILED', undefined, {
      fieldErrors: parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        code: issue.code,
        message: issue.message,
      })),
    })
  }
  return parsed.data
}

function responseErrorCode(body: unknown): PlatformErrorCode | null {
  if (body === null || typeof body !== 'object' || !('code' in body)) return null
  const code = body.code
  return typeof code === 'string' && Object.hasOwn(ERROR_RESPONSES, code)
    ? (code as PlatformErrorCode)
    : null
}

function isErrorBody(
  body: unknown,
): body is { readonly requestId: string; readonly [key: string]: unknown } {
  return body !== null && typeof body === 'object' && 'requestId' in body
}

interface Failure {
  readonly code: PlatformErrorCode
  readonly status: number | null
  readonly options: Parameters<typeof errorBody>[2]
  /** 처리하지 않은 예외의 오류 클래스 이름이다. 메시지와 스택 추적 없이 원인의 종류만 로그에 기록한다. */
  readonly errorName: string | null
  readonly db: DatabaseErrorLogFields | null
}

/**
 * 예외를 오류 코드로 바꾼다. 저장소 어댑터가 바꾸지 않은 DB 오류의 경우, 오류 분류 결과로 코드를 정한다. 또한 DB에서
 * 발생하지 않은 예외는 코드가 있어도 INTERNAL_ERROR로 처리하고, 로그에 DB 오류 값을 기록하지 않는다.
 */
function toFailure(error: unknown): Failure {
  if (error instanceof PlatformError) {
    return {
      code: error.code,
      status: error.status,
      options: {
        message: error.publicMessage,
        fieldErrors: error.fieldErrors,
        details: error.details,
      },
      errorName: null,
      db: null,
    }
  }
  if (error instanceof PlatformDomainError) {
    return { code: error.code, status: null, options: {}, errorName: null, db: null }
  }
  if (error instanceof DomainError && error.code !== 'DIVISION_BY_ZERO') {
    const fieldErrors =
      error instanceof InvalidInputError && /^[A-Za-z][A-Za-z0-9_.[\]-]{0,199}$/.test(error.field)
        ? [
            {
              path: error.field,
              code: error.code,
              message: '입력 값의 범위·단위·참조 관계를 확인합니다.',
            },
          ]
        : []
    return {
      code: 'VALIDATION_FAILED',
      status: null,
      options: { fieldErrors },
      errorName: null,
      db: null,
    }
  }
  if (error instanceof ApplicationError) {
    switch (error.code) {
      case 'RELEASE_NOT_FOUND':
      case 'INVALID_SCENARIO':
      case 'SCENARIO_NAME_TAKEN':
      case 'STORAGE_UNAVAILABLE':
        return {
          code: error.code,
          status: null,
          options: { fieldErrors: fieldErrorsFromIssues(error.issues) },
          errorName: null,
          db: null,
        }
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
      return { code: 'STORAGE_UNAVAILABLE', status: null, options: {}, errorName: null, db }
    case 'integrity_violation':
      return { code: 'INTEGRITY_VIOLATION', status: null, options: {}, errorName: null, db }
    default:
      return {
        code: 'INTERNAL_ERROR',
        status: null,
        options: {},
        errorName: errorClassName(error),
        db,
      }
  }
}

function errorClassName(error: unknown): string {
  return error instanceof Error ? error.constructor.name : typeof error
}

function optional(name: string, value: string | null | undefined, pattern: RegExp) {
  return value !== null && value !== undefined && pattern.test(value) ? { [name]: value } : {}
}
