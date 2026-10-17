import { describe, expect, it, vi } from 'vitest'
import { createEvidenceTransferRoutes } from '@/infrastructure/http/routes/enterprise-evidence-transfers-api'
import { PlatformError } from '@/application/platform/platform-errors'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import type {
  IdempotencyRecord,
  IdempotencyStore,
} from '@/application/platform/ports/idempotency-store'
import type { EnterpriseTransactionalPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'

const id = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`
const body = {
  dataMode: 'demo',
  format: 'token-supply-chain/1',
  version: 1,
  expectedCaseRevisionId: id(4),
  requirementRevisionId: id(21),
  selection: {
    kind: 'gpu_recipe',
    benchmark: {
      snapshotId: 'inferencex-fixed',
      contentHash: 'a'.repeat(64),
      modelKey: 'qwen',
      scenarioId: '8k/1k',
      precision: 'FP8',
      hardwareId: 'h100',
      curveId: 'curve-fixed',
    },
    price: null,
  },
}
function setup() {
  const records = new Map<string, IdempotencyRecord>()
  const store: IdempotencyStore = {
    reserve: async (record) => {
      const old = records.get(record.key)
      if (old) return old
      records.set(record.key, record)
      return null
    },
    takeOver: async () => false,
    complete: async (_actor, key, _claimed, status, responseBody) => {
      const old = records.get(key)
      if (!old) return false
      records.set(key, { ...old, status: 'completed', responseStatus: status, responseBody })
      return true
    },
    release: async (_actor, key) => {
      records.delete(key)
    },
  }
  const tx = { idempotency: store } as unknown as EnterpriseTransactionalPorts
  const run = vi.fn(async (work: (ports: EnterpriseTransactionalPorts) => Promise<unknown>) =>
    work(tx),
  )
  const preview = vi.fn(async () => ({
    previewHash: 'b'.repeat(64),
    selectionHash: 'c'.repeat(64),
    missingFields: ['gpu_price'],
  }))
  const save = vi.fn(async () => ({
    previewHash: 'b'.repeat(64),
    caseView: { revision: { id: id(5) } },
  }))
  const authorizeReplay = vi.fn(async () => {})
  const transfers = { preview, save, authorizeReplay }
  const actor = {
    kind: 'user' as const,
    userId: id(101),
    verifiedEmail: null,
    memberships: [],
    platformRoles: [],
  }
  const current = vi.fn(async () => actor)
  const routes = createEvidenceTransferRoutes({
    transfers: transfers as never,
    currentActor: { current },
    requestId: () => id(500),
    now: () => 0,
    requestNow: () => new Date('2026-10-13T00:00:00Z'),
    log: vi.fn(),
    config: {
      database: {
        url: 'postgresql://fixture.invalid/transfer',
        unpooledUrl: null,
        host: 'fixture.invalid',
        poolMax: 1,
      },
      auth: {
        publishableKey: 'fixture-only',
        secretKey: 'fixture-only',
        webhookSigningSecret: null,
      },
      required: [],
      platformAdminEmails: [],
    },
    idempotency: { store, unitOfWork: { run } as never, hasher: new NodeSha256Hasher() },
  })
  const request = (value: unknown = body, key?: string) =>
    new Request('http://fixture.local/api/transfer', {
      method: 'POST',
      headers: {
        origin: 'http://fixture.local',
        'content-type': 'application/json',
        authorization: 'Bearer synthetic-test-token',
        ...(key ? { 'idempotency-key': key } : {}),
      },
      body: JSON.stringify(value),
    })
  const params = { params: Promise.resolve({ organizationId: id(100), caseId: id(3) }) }
  return { routes, request, params, preview, save, authorizeReplay, records, run, current, tx }
}
describe('전달 N01/N02의 엄격한 HTTP 경계', () => {
  it('N01은 키 없이 인증 POST로 읽고 멱등·쓰기 transaction을 만들지 않습니다', async () => {
    const f = setup(),
      response = await f.routes.preview(f.request(), f.params)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(f.preview).toHaveBeenCalledTimes(1)
    expect(f.run).not.toHaveBeenCalled()
    expect(f.records.size).toBe(0)
  })
  it('가격·점수·workload result·잘못된version은 strict body에서 거부합니다', async () => {
    const f = setup()
    for (const [candidate, status, code] of [
      [{ ...body, price: 1 }, 400, 'MALFORMED_REQUEST'],
      [{ ...body, version: 2 }, 422, 'VALIDATION_FAILED'],
      [{ ...body, selection: { ...body.selection, score: '99' } }, 400, 'MALFORMED_REQUEST'],
      [{ ...body, workloadResultBindings: [] }, 400, 'MALFORMED_REQUEST'],
    ] as const) {
      const response = await f.routes.preview(f.request(candidate), f.params)
      expect(response.status).toBe(status)
      expect(await response.json()).toMatchObject({ code })
    }
    expect(f.preview).not.toHaveBeenCalled()
  })
  it('N02 같은 키/본문은 같은 receipt이며 다른본문은409이고 current replay를 재검사합니다', async () => {
    const f = setup(),
      command = { ...body, expectedGeneration: 1, expectedPreviewHash: 'b'.repeat(64) }
    const first = await f.routes.save(f.request(command, 'transfer-http-001'), f.params)
    const second = await f.routes.save(f.request(command, 'transfer-http-001'), f.params)
    expect(first.status).toBe(201)
    expect(second.status).toBe(201)
    expect(await first.json()).toEqual(await second.json())
    expect(f.save).toHaveBeenCalledTimes(1)
    expect(f.authorizeReplay).toHaveBeenCalledWith(
      expect.objectContaining({ actor: expect.objectContaining({ userId: id(101) }) }),
      { organizationId: id(100), dataMode: 'demo' },
      id(3),
      command,
      f.tx,
      'transfer-http-001',
    )
    expect(
      (
        await f.routes.save(
          f.request({ ...command, expectedPreviewHash: 'c'.repeat(64) }, 'transfer-http-001'),
          f.params,
        )
      ).status,
    ).toBe(409)
  })
  it('멱등 성공 이후 current 권리 철회를 과거receipt로 우회하지 않습니다', async () => {
    const f = setup(),
      command = { ...body, expectedGeneration: 1, expectedPreviewHash: 'b'.repeat(64) }
    expect((await f.routes.save(f.request(command, 'transfer-http-002'), f.params)).status).toBe(
      201,
    )
    f.authorizeReplay.mockRejectedValue(new PlatformError('FORBIDDEN'))
    expect((await f.routes.save(f.request(command, 'transfer-http-002'), f.params)).status).toBe(
      403,
    )
    expect(f.save).toHaveBeenCalledTimes(1)
  })
})
