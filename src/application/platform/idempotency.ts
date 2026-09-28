import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import { PlatformError } from './platform-errors'
import type { IdempotencyRecord, IdempotencyStore } from './ports/idempotency-store'
import type { TransactionalPorts, UnitOfWork } from './ports/unit-of-work'

const RETENTION_MS = 24 * 60 * 60 * 1000
const STALE_MS = 6 * 60 * 1000

export interface IdempotentRequest<TPorts extends TransactionalPorts = TransactionalPorts> {
  readonly store: IdempotencyStore
  readonly unitOfWork: UnitOfWork<TPorts>
  readonly hasher: Hasher
  readonly actorUserId: string
  readonly key: string
  /** HTTP 메서드와 경로 형식이다. */
  readonly route: string
  readonly params: Readonly<Record<string, string>>
  readonly body: unknown
  readonly now: Date
  /** 한 번만 반환하는 비밀 값은 저장 응답에서 제외한다. */
  readonly persistBody?: (body: unknown) => unknown
  /** 저장 응답을 반환하기 전에 현재 자격과 대상 범위를 다시 확인한다. */
  readonly beforeReplay?: (tx: TPorts) => Promise<unknown>
}

export interface CommandResponse {
  readonly status: number
  readonly body: unknown
  /** 첫 요청의 처리 머리글이며, 재전송은 저장한 상태와 본문을 반환한다. */
  readonly headers?: Readonly<Record<string, string>>
}

export type IdempotentResponse = CommandResponse & { readonly replayed: boolean }

export function hashIdempotentRequest(
  request: Pick<IdempotentRequest, 'route' | 'params' | 'body'>,
  hasher: Hasher,
): Promise<string> {
  return hasher.sha256Hex(
    canonicalJson({ route: request.route, params: request.params, body: request.body }),
  )
}

class RejectedResponse extends Error {
  readonly response: CommandResponse

  constructor(response: CommandResponse) {
    super('업무 요청이 거부되었다.')
    this.response = response
  }
}

/** 성공 응답은 업무 트랜잭션 안에 기록하고, 4xx 응답은 업무 롤백 뒤 별도로 기록한다. */
export async function executeIdempotently<TPorts extends TransactionalPorts>(
  request: IdempotentRequest<TPorts>,
  work: (tx: TPorts) => Promise<CommandResponse>,
): Promise<IdempotentResponse> {
  const requestHash = await hashIdempotentRequest(request, request.hasher)
  const record: IdempotencyRecord = {
    actorUserId: request.actorUserId,
    key: request.key,
    route: request.route,
    requestHash,
    status: 'in_progress',
    responseStatus: null,
    responseBody: null,
    createdAt: request.now,
    expiresAt: new Date(request.now.getTime() + RETENTION_MS),
  }
  const existing = await request.store.reserve(record, request.now)
  if (existing !== null) {
    if (existing.route !== record.route || existing.requestHash !== requestHash) {
      throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
    }
    if (existing.status === 'completed') {
      if (request.beforeReplay) await request.unitOfWork.run(request.beforeReplay)
      return {
        status: existing.responseStatus!,
        body: existing.responseBody,
        replayed: true,
      }
    }
    const staleBefore = new Date(request.now.getTime() - STALE_MS)
    if (!(await request.store.takeOver(record, staleBefore))) {
      throw new PlatformError('IDEMPOTENCY_KEY_IN_PROGRESS')
    }
  }
  try {
    const response = await request.unitOfWork.run(async (tx) => {
      const result = await work(tx)
      if (result.status >= 400) throw new RejectedResponse(result)
      const completed = await tx.idempotency.complete(
        request.actorUserId,
        request.key,
        request.now,
        result.status,
        request.persistBody ? request.persistBody(result.body) : result.body,
      )
      if (!completed) throw new PlatformError('IDEMPOTENCY_KEY_IN_PROGRESS')
      return result
    })
    return { ...response, replayed: false }
  } catch (error) {
    if (error instanceof RejectedResponse && error.response.status < 500) {
      const completed = await request.store.complete(
        request.actorUserId,
        request.key,
        request.now,
        error.response.status,
        error.response.body,
      )
      if (!completed) throw new PlatformError('IDEMPOTENCY_KEY_IN_PROGRESS')
      return { ...error.response, replayed: false }
    }
    await request.store.release(request.actorUserId, request.key, request.now)
    if (error instanceof RejectedResponse) {
      return { ...error.response, replayed: false }
    }
    throw error
  }
}
