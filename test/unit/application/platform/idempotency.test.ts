import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { executeIdempotently, hashIdempotentRequest } from '@/application/platform/idempotency'
import { createPlatformFakes } from '../../../support/platform-fakes'

const now = new Date('2026-09-01T00:00:00.000Z')
const hasher = {
  sha256Hex: async (text: string) => createHash('sha256').update(text).digest('hex'),
}

function input(store: ReturnType<typeof createPlatformFakes>, at = now) {
  return {
    store: store.idempotency,
    unitOfWork: store.unitOfWork,
    hasher,
    actorUserId: 'user-1',
    key: 'request_12345678',
    route: 'POST /api/projects/:id/scenarios',
    params: { id: 'project-1' },
    body: { name: '첫 시나리오', currency: 'USD' },
    now: at,
  }
}

describe('멱등 명령', () => {
  it('같은 키와 같은 요청은 저장한 응답을 반환하고, 유스케이스를 다시 실행하지 않는다', async () => {
    const fakes = createPlatformFakes()
    const work = vi.fn(async () => ({ status: 201, body: { id: 'scenario-1' } }))
    const first = await executeIdempotently(input(fakes), work)
    const second = await executeIdempotently(
      { ...input(fakes), body: { currency: 'USD', name: '첫 시나리오' } },
      work,
    )
    expect(first).toEqual({ status: 201, body: { id: 'scenario-1' }, replayed: false })
    expect(second).toEqual({ status: 201, body: { id: 'scenario-1' }, replayed: true })
    expect(work).toHaveBeenCalledTimes(1)
    expect(fakes.unitOfWork.runs).toBe(1)
  })

  it('같은 키와 다른 요청은 IDEMPOTENCY_KEY_REUSED다', async () => {
    const fakes = createPlatformFakes()
    await executeIdempotently(input(fakes), async () => ({ status: 201, body: { id: 'one' } }))
    await expect(
      executeIdempotently({ ...input(fakes), body: { name: '다른 시나리오' } }, async () => ({
        status: 201,
        body: { id: 'two' },
      })),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' })
  })

  it('6분 이내의 처리 중 기록은 IDEMPOTENCY_KEY_IN_PROGRESS다', async () => {
    const fakes = createPlatformFakes()
    const request = input(fakes)
    fakes.idempotency.seed({
      actorUserId: request.actorUserId,
      key: request.key,
      route: request.route,
      requestHash: await hashIdempotentRequest(request, hasher),
      status: 'in_progress',
      responseStatus: null,
      responseBody: null,
      createdAt: now,
      expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
    })
    await expect(
      executeIdempotently(
        { ...request, now: new Date(now.getTime() + 6 * 60 * 1000) },
        async () => ({ status: 201, body: {} }),
      ),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_IN_PROGRESS' })
  })

  it('4xx 결과는 저장하고, 5xx와 예외는 처리 중 기록을 삭제한다', async () => {
    const rejected = createPlatformFakes()
    const bad = await executeIdempotently(input(rejected), async () => ({
      status: 422,
      body: { code: 'VALIDATION_FAILED' },
    }))
    expect(bad.status).toBe(422)
    expect(rejected.idempotency.get('user-1', 'request_12345678')?.status).toBe('completed')
    const failed = createPlatformFakes()
    await executeIdempotently(input(failed), async () => ({ status: 503, body: {} }))
    expect(failed.idempotency.get('user-1', 'request_12345678')).toBeNull()
    const thrown = createPlatformFakes()
    await expect(
      executeIdempotently(input(thrown), async () => {
        throw new Error('업무 처리 실패')
      }),
    ).rejects.toThrow('업무 처리 실패')
    expect(thrown.idempotency.get('user-1', 'request_12345678')).toBeNull()
  })

  it('24시간이 지난 키는 새 요청으로 처리한다', async () => {
    const fakes = createPlatformFakes()
    const work = vi.fn(async () => ({ status: 201, body: { id: 'scenario-1' } }))
    await executeIdempotently(input(fakes), work)
    await executeIdempotently(input(fakes, new Date(now.getTime() + 24 * 60 * 60 * 1000)), work)
    expect(work).toHaveBeenCalledTimes(2)
  })

  it('6분 넘게 남은 처리 중 기록은 같은 요청이 이어받는다', async () => {
    const fakes = createPlatformFakes()
    const request = input(fakes)
    fakes.idempotency.seed({
      actorUserId: request.actorUserId,
      key: request.key,
      route: request.route,
      requestHash: await hashIdempotentRequest(request, hasher),
      status: 'in_progress',
      responseStatus: null,
      responseBody: null,
      createdAt: now,
      expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
    })
    const result = await executeIdempotently(
      { ...request, now: new Date(now.getTime() + 6 * 60 * 1000 + 1) },
      async () => ({ status: 201, body: { id: 'scenario-1' } }),
    )
    expect(result.replayed).toBe(false)
    expect(fakes.idempotency.get('user-1', 'request_12345678')?.status).toBe('completed')
  })

  it('이전 요청이 늦게 끝나도, 이어받은 요청의 완료 기록을 덮거나 삭제하지 않는다', async () => {
    const fakes = createPlatformFakes()
    let signalStarted: () => void = () => undefined
    let resume: () => void = () => undefined
    const started = new Promise<void>((resolve) => {
      signalStarted = resolve
    })
    const blocked = new Promise<void>((resolve) => {
      resume = resolve
    })
    const first = executeIdempotently(input(fakes), async () => {
      signalStarted()
      await blocked
      return { status: 201, body: { id: 'old' } }
    })
    await started
    const second = await executeIdempotently(
      input(fakes, new Date(now.getTime() + 6 * 60 * 1000 + 1)),
      async () => ({ status: 201, body: { id: 'new' } }),
    )
    resume()
    await expect(first).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_IN_PROGRESS' })
    expect(second.body).toEqual({ id: 'new' })
    expect(fakes.idempotency.get('user-1', 'request_12345678')?.responseBody).toEqual({ id: 'new' })
  })

  it('요청 해시는 본문의 키 순서와 무관하고, 경로 인자를 포함한다', async () => {
    const fakes = createPlatformFakes()
    const first = input(fakes)
    expect(await hashIdempotentRequest(first, hasher)).toBe(
      await hashIdempotentRequest(
        { ...first, body: { currency: 'USD', name: '첫 시나리오' } },
        hasher,
      ),
    )
    expect(await hashIdempotentRequest(first, hasher)).not.toBe(
      await hashIdempotentRequest({ ...first, params: { id: 'project-2' } }, hasher),
    )
  })
})
