import { describe, expect, it } from 'vitest'
import { createSharedResourceLedgerRoutes } from '@/infrastructure/http/routes/tca-shared-resource-ledgers-api'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import type {
  IdempotencyRecord,
  IdempotencyStore,
} from '@/application/platform/ports/idempotency-store'
import { createSharedResourceMemoryFixture } from '../../support/shared-resource-memory'
import { sharedId } from '../../support/shared-resource-allocation-fixture'
function setup() {
  const f = createSharedResourceMemoryFixture(),
    records = new Map<string, IdempotencyRecord>()
  const store: IdempotencyStore = {
    reserve: async (record) => {
      const old = records.get(record.key) ?? null
      if (!old) records.set(record.key, record)
      return old
    },
    takeOver: async () => false,
    complete: async (_actor, key, at, status, body) => {
      const r = records.get(key)
      if (!r || r.createdAt.getTime() !== at.getTime()) return false
      records.set(key, { ...r, status: 'completed', responseStatus: status, responseBody: body })
      return true
    },
    release: async (_actor, key) => {
      records.delete(key)
    },
  }
  Object.assign(f.tx, { idempotency: store })
  const config = parsePlatformConfig({
    DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable',
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
    CLERK_SECRET_KEY: 'sk_test_fixture',
  })
  if (!config.ok) throw new Error('합성 구성')
  const routes = createSharedResourceLedgerRoutes({
    ...f.deps,
    config: config.config,
    requestId: () => sharedId(3),
    requestNow: () => f.context.now,
    now: () => 0,
    log: () => {},
    currentActor: { current: async () => f.context.actor },
    idempotency: { unitOfWork: f.uow, store, hasher: f.deps.hasher },
  })
  const body = {
    dataMode: f.selection.scope.dataMode,
    allocationRevisionId: f.selection.allocationRevisionId,
    boundaryRevisionId: f.selection.boundaryRevisionId,
  }
  const base = `http://localhost/api/organizations/${f.selection.scope.organizationId}/enterprise/shared-resource-ledgers`
  const post = (
    kind: 'sharedResourcePreview' | 'sharedResourceCreate',
    value: unknown,
    key = sharedId(80),
  ) =>
    routes[kind](
      new Request(base + (kind === 'sharedResourcePreview' ? '/preview' : ''), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost',
          authorization: 'Bearer synthetic',
          'idempotency-key': key,
        },
        body: JSON.stringify(value),
      }),
      { params: Promise.resolve({ organizationId: f.selection.scope.organizationId }) },
    )
  return { ...f, routes, records, body, post, base }
}
describe('공유 자원 native 원장 leaf HTTP와 공통 멱등 처리', () => {
  it('preview→저장→재전송→고정 재조회가 같은 금액과 원천을 보존한다', async () => {
    const f = setup(),
      preview = await f.post('sharedResourcePreview', f.body)
    expect(preview.status, await preview.clone().text()).toBe(200)
    const p = await preview.json()
    const request = { ...f.body, previewFingerprint: p.previewFingerprint }
    const response = await f.post('sharedResourceCreate', request),
      record = await response.json()
    expect(response.status, JSON.stringify(record)).toBe(201)
    expect(record.total.total.value.amount).toBe('1200000')
    expect(record.allocation.original.value.amount).toBe('2000000')
    expect(record.allocation.unallocated.value.amount).toBe('200000')
    const replay = await f.post('sharedResourceCreate', request)
    expect(replay.status).toBe(201)
    expect(await replay.json()).toEqual(record)
    expect(f.state.revisions).toHaveLength(1)
    expect(f.state.audits).toHaveLength(1)
    const read = await f.routes.sharedResourceRead(
      new Request(f.base + '/' + record.revision.id + '?dataMode=demo'),
      {
        params: Promise.resolve({
          organizationId: f.selection.scope.organizationId,
          ledgerRevisionId: record.revision.id,
        }),
      },
    )
    expect(read.status).toBe(200)
    expect((await read.json()).revision).toEqual(record.revision)
  })
  it('요청으로 추가한 금액·가중치·actual 라벨은 strict parser에서 거부한다', async () => {
    const f = setup()
    for (const fields of [{ amount: '1' }, { weight: '1' }, { evidenceLevel: 'observed' }])
      expect((await f.post('sharedResourcePreview', { ...f.body, ...fields })).status).toBe(400)
    expect(f.state.lines).toHaveLength(0)
  })
  it('오래된 preview 409는 업무 저장 없이 별도 거부 응답만 멱등 저장한다', async () => {
    const f = setup(),
      response = await f.post('sharedResourceCreate', {
        ...f.body,
        previewFingerprint: '1'.repeat(64),
      })
    expect(response.status).toBe(409)
    expect(f.state.ledgers).toHaveLength(0)
    expect(f.records.get(sharedId(80))?.responseStatus).toBe(409)
  })
  it('감사 실패 500은 업무 rollback 후 멱등 성공·처리중 기록을 남기지 않는다', async () => {
    const f = setup(),
      p = await (await f.post('sharedResourcePreview', f.body)).json()
    f.fail.audit = true
    const response = await f.post('sharedResourceCreate', {
      ...f.body,
      previewFingerprint: p.previewFingerprint,
    })
    expect(response.status).toBe(500)
    expect(f.state.ledgers).toHaveLength(0)
    expect(f.state.lines).toHaveLength(0)
    expect(f.records.size).toBe(0)
  })
  it('성공 재전송 전 권한 회수를 다시 확인한다', async () => {
    const f = setup(),
      p = await (await f.post('sharedResourcePreview', f.body)).json(),
      request = { ...f.body, previewFingerprint: p.previewFingerprint }
    expect((await f.post('sharedResourceCreate', request)).status).toBe(201)
    f.fail.access = true
    expect((await f.post('sharedResourceCreate', request)).status).toBe(403)
    expect(f.state.revisions).toHaveLength(1)
  })
  it('반복 dataMode와 미등록 query는 고정 조회에서 거부한다', async () => {
    const f = setup()
    for (const query of ['dataMode=demo&dataMode=customer', 'dataMode=demo&amount=1'])
      expect(
        (
          await f.routes.sharedResourceRead(
            new Request(f.base + '/' + sharedId(99) + '?' + query),
            {
              params: Promise.resolve({
                organizationId: f.selection.scope.organizationId,
                ledgerRevisionId: sharedId(99),
              }),
            },
          )
        ).status,
      ).toBe(400)
  })
})
