import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { ServerContainer } from '@/infrastructure/config/server-container'
import type { Actor } from '@/domain/platform/access/authorize'
import type { NextRouteHandler } from '@/infrastructure/http/route'
import { createServerContainer } from '@/infrastructure/config/server-container'
import { PlatformError } from '@/application/platform/platform-errors'
import { DrizzleAuditLog } from '@/infrastructure/db/repositories/audit-log'
import { createEnterpriseEvidenceFlow } from '../../support/enterprise-evidence-flow'
import {
  fixedEvidenceRevision,
  evidenceBytes,
  evidenceRights,
} from '../../support/enterprise-evidence'
const injected = vi.hoisted(() => ({
  db: null as PlatformDatabase | null,
  container: null as ServerContainer | null,
  actor: null as Actor | null,
}))
vi.mock('@/infrastructure/db/client', async (original) => ({
  ...(await original<typeof import('@/infrastructure/db/client')>()),
  getDatabase: () => {
    if (!injected.db) throw new Error('합성 격리 DB 필요')
    return { ok: true, db: injected.db }
  },
}))
vi.mock('@/infrastructure/config/server-container', async (original) => ({
  ...(await original<typeof import('@/infrastructure/config/server-container')>()),
  getServerContainer: () => {
    if (!injected.container) throw new Error('합성 actor container 필요')
    return injected.container
  },
}))
const AT = '2026-10-08T00:00:00.000Z',
  EXPIRED = '2026-10-07T01:00:00.000Z'
describe('보존 정책과 만료의 실제 Next 진입점·같은 DB 감사·멱등', () => {
  let f: Awaited<ReturnType<typeof createEnterpriseEvidenceFlow>>,
    get: NextRouteHandler,
    revise: NextRouteHandler,
    expire: NextRouteHandler,
    policyId: string
  const previous = process.env.ENTERPRISE_EVIDENCE_RETENTION_WRITES_ENABLED
  beforeAll(async () => {
    f = await createEnterpriseEvidenceFlow()
    await f.seed()
    injected.db = f.database.db as unknown as PlatformDatabase
    injected.actor = f.actor
    const original = createServerContainer(
      {
        DATABASE_URL: 'postgresql://postgres@127.0.0.1:5558/synthetic_retention?sslmode=disable',
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
        CLERK_SECRET_KEY: 'sk_test_fixture',
      },
      { database: injected.db, log: () => {} },
    )
    injected.container = {
      ...original,
      identity: () => ({
        currentActor: {
          current: async () => {
            if (!injected.actor) throw new PlatformError('UNAUTHENTICATED')
            return injected.actor
          },
        },
        identityProvider: {
          verifiedProfile: async () => {
            throw new Error('실제 인증 보류')
          },
        },
      }),
    }
    process.env.ENTERPRISE_EVIDENCE_RETENTION_WRITES_ENABLED = 'true'
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(AT))
    const policies =
      await import('@/app/api/organizations/[organizationId]/enterprise/evidence/captures/[captureRevisionId]/retention/route')
    const expiry =
      await import('@/app/api/organizations/[organizationId]/enterprise/evidence/captures/[captureRevisionId]/expiry/route')
    expect(policies.runtime).toBe('nodejs')
    expect(policies.dynamic).toBe('force-dynamic')
    expect(expiry.runtime).toBe('nodejs')
    get = policies.GET
    revise = policies.POST
    expire = expiry.POST
  }, 180000)
  afterAll(async () => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    if (previous === undefined) delete process.env.ENTERPRISE_EVIDENCE_RETENTION_WRITES_ENABLED
    else process.env.ENTERPRISE_EVIDENCE_RETENTION_WRITES_ENABLED = previous
    injected.db = null
    injected.container = null
    injected.actor = null
    await f?.database.close()
  })
  function request(
    handler: NextRouteHandler,
    method: 'GET' | 'POST',
    segment: string,
    body?: unknown,
    key = 'synthetic_retention_key',
    captureId = f.capture.id,
    organizationId = f.scope.organizationId,
    query = 'dataMode=demo',
  ) {
    const url = `https://example.test/api/organizations/${organizationId}/enterprise/evidence/captures/${captureId}/${segment}${method === 'GET' ? '?' + query : ''}`
    return handler(
      new Request(url, {
        method,
        ...(method === 'POST'
          ? {
              headers: {
                'Content-Type': 'application/json',
                Origin: 'https://example.test',
                Authorization: 'Bearer synthetic-test',
                'Idempotency-Key': key,
              },
              body: JSON.stringify(body),
            }
          : {}),
      }),
      { params: Promise.resolve({ organizationId, captureRevisionId: captureId }) },
    )
  }
  const body = (generation: number, hold: boolean) => ({
    dataMode: 'demo',
    expectedGeneration: generation,
    expiresAt: EXPIRED,
    hold,
    reasonCode: hold ? 'SYNTHETIC_RETENTION_HOLD' : 'SYNTHETIC_RETENTION_POLICY',
  })
  async function snapshot() {
    return (
      await f.database.client.query(
        'select (select count(*) from audit_events) audit,(select count(*) from enterprise_evidence_retention_policy_revisions) policies,(select count(*) from enterprise_evidence_raw_expiry_events) expiry,(select sum(octet_length(raw_bytes)) from enterprise_evidence_raw_blobs) bytes',
      )
    ).rows
  }
  it('실제 GET은 무정책 available이고 정책 POST는 현재 관리자·같은 감사·재전송·CAS를 연결한다', async () => {
    const before = await snapshot(),
      initial = await request(get, 'GET', 'retention')
    expect(initial.status).toBe(200)
    expect(await initial.json()).toMatchObject({ policy: null, availability: 'available' })
    expect(await snapshot()).toEqual(before)
    const created = await request(
        revise,
        'POST',
        'retention',
        body(0, true),
        'retention_policy_first',
      ),
      saved = await created.json()
    expect(created.status).toBe(201)
    policyId = saved.id
    expect(saved).toMatchObject({
      hold: true,
      revisionNo: 1,
      dataMode: 'demo',
      captureRevisionId: f.capture.id,
    })
    const replay = await request(
      revise,
      'POST',
      'retention',
      body(0, true),
      'retention_policy_first',
    )
    expect(replay.status).toBe(201)
    expect(await replay.json()).toEqual(saved)
    const count = await snapshot()
    expect(count[0]).toMatchObject({ audit: 1, policies: 1, expiry: 0 })
    expect(
      (await request(revise, 'POST', 'retention', body(0, false), 'retention_policy_stale')).status,
    ).toBe(409)
    expect(await snapshot()).toEqual(count)
    expect(
      (
        await request(
          get,
          'GET',
          'retention',
          undefined,
          undefined,
          undefined,
          undefined,
          'dataMode=demo&dataMode=demo',
        )
      ).status,
    ).toBe(400)
    expect(await snapshot()).toEqual(count)
  })
  it('hold 해제와 만료를 실제 저장하며 재방문·재전송·취소 없는 GET은 기존 문서를 바꾸지 않는다', async () => {
    const blocked = await request(
      expire,
      'POST',
      'expiry',
      { dataMode: 'demo', expectedPolicyRevisionId: policyId },
      'retention_expiry_hold',
    )
    expect(blocked.status).toBe(422)
    const released = await request(
      revise,
      'POST',
      'retention',
      body(1, false),
      'retention_policy_release',
    )
    expect(released.status).toBe(201)
    policyId = (await released.json()).id
    const frozen = await f.database.client.query(
      'select payload::text as payload from enterprise_evidence_capture_revisions union all select payload::text from enterprise_evidence_revisions',
    )
    const input = { dataMode: 'demo', expectedPolicyRevisionId: policyId }
    const response = await request(expire, 'POST', 'expiry', input, 'retention_expiry_final'),
      event = await response.json()
    expect(response.status).toBe(201)
    expect(event).toMatchObject({ status: 'expired', captureRevisionId: f.capture.id })
    const replay = await request(expire, 'POST', 'expiry', input, 'retention_expiry_final')
    expect(replay.status).toBe(201)
    expect(await replay.json()).toEqual(event)
    const before = await snapshot(),
      read = await request(get, 'GET', 'retention')
    expect(read.status).toBe(200)
    expect(read.headers.get('Cache-Control')).toBe('private, no-store')
    expect(await read.json()).toMatchObject({
      availability: 'expired',
      expiryEventId: event.eventId,
      policy: { id: policyId },
    })
    expect(before[0]).toMatchObject({ audit: 3, policies: 2, expiry: 1, bytes: null })
    expect(await snapshot()).toEqual(before)
    expect(
      (
        await f.database.client.query(
          'select payload::text as payload from enterprise_evidence_capture_revisions union all select payload::text from enterprise_evidence_revisions',
        )
      ).rows,
    ).toEqual(frozen.rows)
    expect(
      (await request(revise, 'POST', 'retention', body(2, false), 'retention_after_expiry')).status,
    ).toBe(422)
  })
  it('등록 감사 실패는 bytes·만료·성공 멱등을 rollback하고 같은 key의 다음 요청만 한 번 확정한다', async () => {
    const cap = fixedEvidenceRevision({ ...f.capture, id: randomUUID(), entityId: randomUUID() })
    await f.uow.run((tx) => tx.evidence.insertCapture(cap, evidenceBytes))
    await f.uow.run((tx) =>
      tx.evidence.insertEvidence(
        fixedEvidenceRevision({
          ...f.evidence,
          id: randomUUID(),
          entityId: randomUUID(),
          captureRevisionId: cap.id,
        }),
      ),
    )
    const p = await request(
      revise,
      'POST',
      'retention',
      body(0, false),
      'retention_second_policy',
      cap.id,
    )
    expect(p.status).toBe(201)
    const input = { dataMode: 'demo', expectedPolicyRevisionId: (await p.json()).id },
      before = await snapshot()
    const fail = vi
      .spyOn(DrizzleAuditLog.prototype, 'append')
      .mockRejectedValueOnce(new Error('합성 감사 장애'))
    const rejected = await request(expire, 'POST', 'expiry', input, 'retention_audit_retry', cap.id)
    expect(rejected.status).toBe(500)
    fail.mockRestore()
    expect(await snapshot()).toEqual(before)
    const successful = await request(
      expire,
      'POST',
      'expiry',
      input,
      'retention_audit_retry',
      cap.id,
    )
    expect(successful.status).toBe(201)
    const one = await snapshot()
    expect(one[0]).toMatchObject({ audit: 5, policies: 3, expiry: 2, bytes: null })
    expect(
      (await request(expire, 'POST', 'expiry', input, 'retention_audit_retry', cap.id)).status,
    ).toBe(201)
    expect(await snapshot()).toEqual(one)
  })
  it('현재 권리·actor·다른 org/mode를 새로 대사하고 customer writes는 계속 차단한다', async () => {
    const before = await snapshot()
    expect(
      (await request(get, 'GET', 'retention', undefined, undefined, undefined, randomUUID()))
        .status,
    ).toBe(404)
    expect(
      (
        await request(
          get,
          'GET',
          'retention',
          undefined,
          undefined,
          undefined,
          undefined,
          'dataMode=customer',
        )
      ).status,
    ).toBe(404)
    expect(
      (
        await request(
          revise,
          'POST',
          'retention',
          { ...body(2, false), dataMode: 'customer' },
          'retention_customer',
        )
      ).status,
    ).toBe(422)
    injected.actor = null
    expect((await request(get, 'GET', 'retention')).status).toBe(401)
    injected.actor = f.actor
    await f.uow.run((tx) =>
      tx.evidence.saveRightsRevision(f.context, {
        revision: fixedEvidenceRevision({
          ...evidenceRights,
          id: randomUUID(),
          revisionNo: 2,
          parentRevisionId: evidenceRights.id,
          createdAt: AT,
          checkedAt: AT,
          permissions: { ...evidenceRights.permissions, read: 'denied' },
        }),
        expectedRevisionId: evidenceRights.id,
        expectedGeneration: 1,
      }),
    )
    expect((await request(get, 'GET', 'retention')).status).toBe(422)
    expect(await snapshot()).toEqual(before)
  })
})
