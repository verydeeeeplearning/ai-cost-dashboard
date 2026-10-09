import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, it, expect } from 'vitest'
import { createProviderProduction } from '../../support/provider-offering-production'
import { callRoute } from '../../support/http'
import { providerPayload } from '@/application/providers/provider-offerings'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type {
  ProviderOfferingRecord,
  ProviderFrozenInputView,
  ProviderOfferingPriceHistory,
} from '@/application/providers/dtos/provider-offerings'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { createPgliteBackup, restoreBackup } from '@/infrastructure/db/backup'
import { createProviderOfferingRoutes } from '@/infrastructure/http/routes/provider-offerings-api'
import { recordProviderAudit } from '@/application/providers/provider-audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import { USER_ID } from '../../support/platform-db'

describe('공급상품 정식 저장·고정 권리 및 독립 채널', () => {
  let f: Awaited<ReturnType<typeof createProviderProduction>>
  beforeAll(async () => {
    f = await createProviderProduction()
  }, 120000)
  afterAll(async () => {
    await f?.database.close()
  })
  function path(id?: string) {
    return `/api/organizations/${f.scope.organizationId}/enterprise/provider-offerings${id ? '/' + id : ''}`
  }
  function params(offeringId?: string) {
    return { organizationId: f.scope.organizationId, ...(offeringId ? { offeringId } : {}) }
  }
  async function app(
    v: ProviderOfferingRecord,
    channel: 'public_assessment' | 'technical_measurement',
    proof: Awaited<ReturnType<typeof f.capture>> | null = null,
    key = randomUUID(),
  ) {
    return callRoute(
      f.routes.application,
      f.request(
        path(v.offering.id) + '/applications',
        'POST',
        {
          dataMode: 'demo',
          offeringRevisionId: v.revision.id,
          expectedRevisionId: null,
          expectedGeneration: 0,
          channel,
          status: proof ? 'exact' : 'unknown',
          reason: '합성 독립 채널',
          differences: [],
          evidence: proof?.link ?? null,
          assessment:
            proof && channel === 'public_assessment'
              ? { score: '42', grade: 'fixture-grade' }
              : null,
          measurement:
            proof && channel === 'technical_measurement'
              ? { name: 'synthetic-throughput', value: '10', unit: 'item/hour' }
              : null,
        },
        key,
      ),
      params(v.offering.id),
    )
  }
  async function frozen(
    v: ProviderOfferingRecord,
    p: Awaited<ReturnType<typeof f.price>>,
    extra = {},
    key = randomUUID(),
  ) {
    return callRoute(
      f.routes.freeze,
      f.request(
        path(v.offering.id) + '/frozen-inputs',
        'POST',
        {
          dataMode: 'demo',
          offeringRevisionId: v.revision.id,
          priceRevisionId: p.id,
          publicAssessmentRevisionId: null,
          technicalMeasurementRevisionId: null,
          quantity: '10',
          purpose: 'calculation_input',
          ...extra,
        },
        key,
      ),
      params(v.offering.id),
    )
  }
  it('실제 HTTP 저장은 미평가 null을 보존하고 등록 감사·멱등 replay를 같은 DB에서 대사한다', async () => {
    const key = randomUUID(),
      input = { dataMode: 'demo', ...f.fields }
    const request = () => f.request(path(), 'POST', input, key)
    const r = await callRoute(f.routes.create, request(), params())
    expect(r.status, r.body as string).toBe(201)
    const v = r.body as ProviderOfferingRecord
    const read = await f.service.read(f.context, f.scope, v.offering.id)
    expect(read.rating).toEqual({ status: 'unknown', score: null, grade: null, rank: null })
    expect(read.publicAssessment).toBeNull()
    expect(read.technicalMeasurement).toBeNull()
    const replay = await callRoute(f.routes.create, request(), params())
    expect(replay.body).toEqual(r.body)
    const audit = await f.database.client.query<{ count: number }>(
      'select count(*)::integer as count from audit_events where target_id=$1',
      [v.offering.id],
    )
    expect(audit.rows[0]?.count).toBe(1)
  })
  it('미평가 채널을 독립 생성하고 다른 채널의 stale 최초 저장은 현재 채널을 바꾸지 않는다', async () => {
    const v = await f.create()
    expect((await app(v, 'public_assessment')).status).toBe(201)
    expect((await app(v, 'technical_measurement')).status).toBe(201)
    expect((await app(v, 'public_assessment')).status).toBe(409)
    const read = await f.service.read(f.context, f.scope, v.offering.id)
    expect(read.publicAssessment?.revisionNo).toBe(1)
    expect(read.technicalMeasurement?.revisionNo).toBe(1)
    expect(read.rating.score).toBeNull()
  })
  it('고정 상품 적용성·원문 hash를 가격과 frozen 입력에 저장하고 가격 history에서 재방문한다', async () => {
    const v = await f.create(),
      proof = await f.capture(v),
      p = await f.price(v, proof)
    expect(p.binding.capture.rawBytesHash).toBe(proof.capture.capture.rawBytesHash)
    const r = await frozen(v, p)
    expect(r.status, r.body as string).toBe(201)
    const value = r.body as ProviderFrozenInputView
    expect(value.input.priceSubtotal).toEqual({ amount: '68.8', currency: 'USD' })
    expect(value.input.syntheticDependency).toBe(true)
    expect(value.input.inputManifest.evidenceBindings[0]?.processingRights.id).toBe(proof.rights.id)
    const read = await callRoute(
      f.routes.prices,
      f.request(path(v.offering.id) + `/prices?dataMode=demo&offeringRevisionId=${v.revision.id}`),
      params(v.offering.id),
    )
    expect(read.status, read.body as string).toBe(200)
    expect((read.body as ProviderOfferingPriceHistory).prices).toEqual([p])
    expect(await f.service.readFrozen(f.context, f.scope, v.offering.id, value.input.id)).toEqual(
      value,
    )
  })
  it('현재 process 회수 후 과거 문서는 고정 유지하며 다른 키 신규 채택과 동일 키 replay를 거부한다', async () => {
    const v = await f.create(),
      proof = await f.capture(v),
      p = await f.price(v, proof),
      key = randomUUID(),
      r = await frozen(v, p, {}, key)
    expect(r.status, r.body as string).toBe(201)
    const old = r.body as ProviderFrozenInputView
    await new ReviewEnterpriseSourceRights(f.evidenceDeps).execute(
      f.context.actor,
      f.evidenceContext,
      proof.source.id,
      {
        evidenceLocation: 'document:withdraw-process',
        permissions: { ...proof.rights.permissions, process: 'denied' },
        validFrom: null,
        validUntil: null,
        attribution: '합성 권리 정정',
        restrictions: ['SYNTHETIC_ONLY'],
      },
      { revisionId: proof.rights.id, generation: 1 },
    )
    const denied = await frozen(v, p),
      replay = await frozen(v, p, {}, key)
    expect(denied.status).toBe(422)
    expect(replay.status).toBe(422)
    expect(denied.body).toMatchObject({ code: 'VALIDATION_BLOCKED' })
    expect(replay.body).toMatchObject({ code: 'VALIDATION_BLOCKED' })
    expect(await f.service.readFrozen(f.context, f.scope, v.offering.id, old.input.id)).toEqual(old)
    expect(
      await f.unitOfWork.readSnapshot((tx) =>
        tx.providerOfferings.getFrozenInput(f.scope, old.input.id),
      ),
    ).toEqual(old.input)
  })
  it('자기일치 hash를 다시 계산한 미등록 필드를 직접 SQL 쓰기에서 거부한다', async () => {
    const v = await f.create(),
      id = randomUUID(),
      entityId = randomUUID()
    const invalid = {
      ...v.revision,
      id,
      entityId,
      parentRevisionId: null,
      unexpectedRaw: '합성 원문',
    }
    invalid.payloadHash = createHash('sha256')
      .update(canonicalJson(providerPayload(invalid)))
      .digest('hex')
    const rollback = Symbol('rollback')
    let failure: unknown
    try {
      await f.database.client.transaction(async (tx) => {
        await tx.query(
          'insert into provider_offerings(organization_id,data_mode,id,current_revision_id,generation,created_at,created_by) values($1,$2,$3,$4,1,$5,$6)',
          [
            f.scope.organizationId,
            f.scope.dataMode,
            entityId,
            id,
            invalid.createdAt,
            invalid.createdBy,
          ],
        )
        try {
          await tx.query(
            'insert into provider_offering_revisions(organization_id,data_mode,id,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_at,created_by) values($1,$2,$3,$4,1,null,1,$5,$6,$7,$8)',
            [
              f.scope.organizationId,
              f.scope.dataMode,
              id,
              entityId,
              invalid.payloadHash,
              canonicalJson(invalid),
              invalid.createdAt,
              invalid.createdBy,
            ],
          )
        } catch (e) {
          failure = e
        }
        throw rollback
      })
    } catch (e) {
      if (e !== rollback) throw e
    }
    expect(failure).toMatchObject({ code: '23514' })
  })
  it('정식 최신 table backup는 실제 엄격 reader로 복원하며 고정 공급상품을 포함한다', async () => {
    const v = await f.create(),
      proof = await f.capture(v),
      p = await f.price(v, proof)
    expect((await frozen(v, p)).status).toBe(201)
    const snapshot = await restoreBackup(
      await createPgliteBackup(f.database.client, 'synthetic-provider-passphrase'),
      'synthetic-provider-passphrase',
    )
    const journal = JSON.parse(readFileSync('drizzle/meta/_journal.json', 'utf8')) as {
      entries: { idx: number }[]
    }
    const tag = String(journal.entries.at(-1)!.idx).padStart(4, '0')
    const latest = JSON.parse(readFileSync(`drizzle/meta/${tag}_snapshot.json`, 'utf8')) as {
      tables: Record<string, unknown>
    }
    expect(
      snapshot.tables
        .filter((t) => t.schema === 'public')
        .map((t) => t.name)
        .sort(),
    ).toEqual(
      Object.keys(latest.tables)
        .filter((t) => t.startsWith('public.'))
        .map((t) => t.slice(7))
        .sort(),
    )
    expect(snapshot.tables.find((t) => t.name === 'provider_frozen_inputs')?.count).toBeGreaterThan(
      0,
    )
  }, 120000)
  it('감사 기록 후 실패가 발생하면 상품·감사·명령 완료를 모두 rollback한다', async () => {
    const before = await f.database.client.query(
      'select (select count(*) from provider_offerings)::integer as offerings,(select count(*) from audit_events)::integer as audits',
    )
    const routes = createProviderOfferingRoutes({
      ...f.deps,
      recordProviderAudit: async (tx, ctx, event) => {
        await recordProviderAudit(tx, ctx, event)
        throw new PlatformError('INTEGRITY_VIOLATION')
      },
    })
    const r = await callRoute(
      routes.create,
      f.request(path(), 'POST', { dataMode: 'demo', ...f.fields }, randomUUID()),
      params(),
    )
    expect(r.status).toBe(500)
    const after = await f.database.client.query(
      'select (select count(*) from provider_offerings)::integer as offerings,(select count(*) from audit_events)::integer as audits',
    )
    expect(after.rows).toEqual(before.rows)
  })
  it('현재 DB 역할 회수는 캐시된 admin actor의 조회와 동일 키 replay를 차단한다', async () => {
    const key = randomUUID(),
      request = () => f.request(path(), 'POST', { dataMode: 'demo', ...f.fields }, key)
    const r = await callRoute(f.routes.create, request(), params())
    expect(r.status).toBe(201)
    const v = r.body as ProviderOfferingRecord
    await f.database.client.query(
      'update memberships set roles=$1 where organization_id=$2 and user_id=$3',
      [['viewer'], f.scope.organizationId, USER_ID],
    )
    try {
      expect((await callRoute(f.routes.create, request(), params())).status).toBe(403)
      // viewer의 읽기는 허용되므로 완전한 역할 회수 후 조회를 별도로 검증한다.
      await f.database.client.query(
        "update memberships set status='removed',removed_at=now() where organization_id=$1 and user_id=$2",
        [f.scope.organizationId, USER_ID],
      )
      const read = await callRoute(
        f.routes.read,
        f.request(path(v.offering.id) + '?dataMode=demo'),
        params(v.offering.id),
      )
      expect(read.status).toBe(404)
      expect(read.body).toMatchObject({ code: 'NOT_FOUND' })
    } finally {
      await f.database.client.query(
        "update memberships set roles=$1,status='active',removed_at=null where organization_id=$2 and user_id=$3",
        [['admin'], f.scope.organizationId, USER_ID],
      )
    }
  })
  it('frozen manifest와 payload hash를 함께 재계산한 원문 hash 위조는 직접 SQL도 거부한다', async () => {
    const v = await f.create(),
      proof = await f.capture(v),
      p = await f.price(v, proof),
      r = await frozen(v, p)
    expect(r.status).toBe(201)
    const input = structuredClone((r.body as ProviderFrozenInputView).input)
    const tampered = {
      ...input,
      id: randomUUID(),
      entityId: randomUUID(),
      inputManifest: {
        ...input.inputManifest,
        evidenceBindings: input.inputManifest.evidenceBindings.map((b) => ({
          ...b,
          capture: { ...b.capture, rawBytesHash: 'b'.repeat(64) },
        })),
      },
    }
    tampered.inputManifestHash = createHash('sha256')
      .update(canonicalJson(tampered.inputManifest))
      .digest('hex')
    tampered.payloadHash = createHash('sha256')
      .update(canonicalJson(providerPayload(tampered)))
      .digest('hex')
    await expect(
      f.database.client.query(
        'insert into provider_frozen_inputs(organization_id,data_mode,id,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_at,created_by,offering_id,offering_revision_id,price_revision_id,public_assessment_revision_id,technical_measurement_revision_id) values($1,$2,$3,$4,1,null,1,$5,$6,$7,$8,$9,$10,$11,null,null)',
        [
          f.scope.organizationId,
          f.scope.dataMode,
          tampered.id,
          tampered.entityId,
          tampered.payloadHash,
          canonicalJson(tampered),
          tampered.createdAt,
          tampered.createdBy,
          v.offering.id,
          v.revision.id,
          p.id,
        ],
      ),
    ).rejects.toMatchObject({ code: '23514' })
  })
  it('평가 채널의 고정 hash를 함께 채택하고 다른 채널 head로의 SQL 교체를 거부한다', async () => {
    const v = await f.create(),
      proof = await f.capture(v),
      p = await f.price(v, proof)
    const publicResult = await app(v, 'public_assessment', proof),
      technicalResult = await app(v, 'technical_measurement', proof)
    expect(publicResult.status, publicResult.body as string).toBe(201)
    expect(technicalResult.status, technicalResult.body as string).toBe(201)
    const publicApp = publicResult.body as { id: string; payloadHash: string; entityId: string },
      technicalApp = technicalResult.body as { id: string; payloadHash: string }
    const r = await frozen(v, p, {
      publicAssessmentRevisionId: publicApp.id,
      technicalMeasurementRevisionId: technicalApp.id,
      purpose: 'approval_input',
    })
    expect(r.status, r.body as string).toBe(201)
    const value = r.body as ProviderFrozenInputView
    expect(value.input.inputManifest.publicAssessment).toEqual({
      id: publicApp.id,
      hash: publicApp.payloadHash,
    })
    expect(value.input.inputManifest.technicalMeasurement).toEqual({
      id: technicalApp.id,
      hash: technicalApp.payloadHash,
    })
    expect(value.approvalTarget.frozenInputHash).toBe(value.input.payloadHash)
    expect(await f.service.readFrozen(f.context, f.scope, v.offering.id, value.input.id)).toEqual(
      value,
    )
    await expect(
      f.database.client.query(
        'update provider_application_heads set current_revision_id=$1,generation=generation+1 where entity_id=$2',
        [technicalApp.id, publicApp.entityId],
      ),
    ).rejects.toBeDefined()
    expect((await f.service.read(f.context, f.scope, v.offering.id)).publicAssessment?.id).toBe(
      publicApp.id,
    )
  })
})
