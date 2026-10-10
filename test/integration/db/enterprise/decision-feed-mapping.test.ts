import { randomUUID, createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DecisionFeedMappings } from '@/application/enterprise/use-cases/decision-feed-mappings'
import { normalizeDecisionFeedMappingFields } from '@/infrastructure/persistence/decision-feed-mapping-schema'
import { IngestDecisionFacts } from '@/application/enterprise/use-cases/ingest-decision-facts'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { parseDecisionFact } from '@/infrastructure/persistence/decision-fact-schema'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { DECISION_FACT_KINDS } from '@/domain/enterprise/decision-fact'
import { makeDecisionFact, factScope as scope } from '../../../support/decision-facts'
import { createTestDatabase, type TestDatabase } from '../../../support/db'
import { ORG_ID, USER_ID, seedPlatformIdentity } from '../../../support/platform-db'

const now = '2026-10-10T00:00:00.000Z',
  period = {
    start: '2026-01-01T00:00:00.000Z',
    end: '2027-01-01T00:00:00.000Z',
    timeZone: 'Asia/Seoul',
  }
const context = {
  actor: {
    kind: 'user' as const,
    userId: USER_ID,
    verifiedEmail: null,
    memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
    platformRoles: [],
  },
  requestId: 'feed-mapping',
  now: new Date(now),
}
const hasher = { sha256Hex: async (v: string) => createHash('sha256').update(v).digest('hex') },
  ids = { next: randomUUID },
  clock = { now: () => now }
describe('원천 업무 매핑의 저장·자동 재사용', () => {
  let db: TestDatabase, uow: DrizzleEnterpriseUnitOfWork
  beforeAll(async () => {
    db = await createTestDatabase()
    await seedPlatformIdentity(db)
    uow = new DrizzleEnterpriseUnitOfWork(db.db)
  })
  afterAll(async () => {
    await db?.close()
  })
  async function fixture(unitOfWork: EnterpriseUnitOfWork = uow) {
    const sourceId = `synthetic-${randomUUID()}`,
      source = { id: sourceId, connectionId: sourceId, factKinds: [...DECISION_FACT_KINDS] }
    const collector = new IngestDecisionFacts({
      unitOfWork: uow,
      feed: {
        adapterKind: 'synthetic',
        describe: async () => ({
          source,
          connection: {
            id: sourceId,
            adapterKind: 'synthetic',
            availability: 'available',
            effort: null,
          },
        }),
        readBatch: async () => {
          throw new Error('push fixture')
        },
      },
      codec: { parse: parseDecisionFact },
      clock,
      ids,
      hasher,
      delay: { wait: async () => {} },
    })
    const bill = makeDecisionFact({
      sourceId,
      kind: 'billing',
      data: {
        economicEventKey: 'bill-1',
        usageRecordKey: null,
        amount: '100',
        currency: 'KRW',
        recognitionBasis: 'period_cost',
        chargeType: 'usage',
        estimated: false,
        paidAt: null,
      },
    })
    await collector.ingestBatch(context, {
      scope,
      sourceId,
      batch: {
        format: 'ai-cost-dashboard/decision-fact-batch',
        version: 1,
        scope,
        sourceId,
        cursor: null,
        nextCursor: 'one',
        watermark: now,
        dataThrough: now,
        hasMore: false,
        records: [bill],
      },
    })
    const services = new BusinessServices({
      unitOfWork: uow,
      hasher,
      ids,
      capabilities: enterpriseCapabilities({ services: true }),
    })
    const targets = []
    for (const name of ['상담', '콘텐츠']) {
      const s = await services.create(context, {
        scope,
        fields: {
          name,
          purpose: '원천 배부 검증',
          ownerRole: '운영',
          consumerScope: '고객',
          organizationalUnitId: null,
          effectivePeriod: period,
        },
      })
      targets.push({ serviceId: s.service.id, serviceRevisionId: s.revision.id })
    }
    const fields = {
      syntheticDependency: true,
      reason: '공유 원천 배부',
      segments: [
        {
          period,
          moneyMinorUnit: '1',
          quantityMinorUnit: '1',
          recipients: targets.map((r, i) => ({ ...r, share: i === 0 ? '0.6' : '0.3' })),
        },
      ],
    }
    const mappings = new DecisionFeedMappings({
      unitOfWork,
      hasher,
      ids,
      clock,
      codec: { normalizeFields: normalizeDecisionFeedMappingFields },
    })
    const command = {
      scope,
      sourceId,
      serviceKey: bill.serviceKey,
      commandId: randomUUID(),
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields,
    }
    const resolve = () =>
      mappings.resolve(context, { scope, sourceId, key: bill, basis: 'current' })
    return { mappings, command, resolve, bill, sourceId, fields, collector }
  }
  it('최초 매핑 뒤 새 수량은 같은 정책으로 처리하고 합계와 고정 원천 참조를 보존한다', async () => {
    const f = await fixture()
    expect((await f.resolve()).allocation?.status).toBe('unmapped')
    const saved = await f.mappings.save(context, f.command)
    const first = await f.resolve()
    expect(first.allocation).toMatchObject({
      sourceValue: '100',
      unallocatedValue: '10',
      mappingRevisionId: saved.revision.id,
    })
    expect(first.allocation?.allocations.map((r) => r.value).sort()).toEqual(['30', '60'])
    const next = makeDecisionFact({
      ...f.bill,
      sourceRecordKey: 'bill-next',
      effectivePeriod: {
        ...f.bill.effectivePeriod,
        start: '2026-10-01T00:00:00.000Z',
        end: '2026-10-05T00:00:00.000Z',
      },
      eventTime: '2026-10-05T00:00:00.000Z',
      observedAt: '2026-10-06T00:00:00.000Z',
      data: { ...f.bill.data, economicEventKey: 'bill-next', amount: '200' },
    } as typeof f.bill)
    const usage = makeDecisionFact({ sourceId: f.sourceId, sourceRecordKey: 'usage-check' })
    await f.collector.ingestBatch(context, {
      scope,
      sourceId: f.sourceId,
      batch: {
        format: 'ai-cost-dashboard/decision-fact-batch',
        version: 1,
        scope,
        sourceId: f.sourceId,
        cursor: 'one',
        nextCursor: 'two',
        watermark: now,
        dataThrough: now,
        hasMore: false,
        records: [next, usage],
      },
    })
    const result = await f.mappings.resolve(context, {
      scope,
      sourceId: f.sourceId,
      key: next,
      basis: 'current',
    })
    expect(result.allocation?.unallocatedValue).toBe('20')
    expect(result.allocation?.mappingRevisionId).toBe(saved.revision.id)
    const quantity = await f.mappings.resolve(context, {
      scope,
      sourceId: f.sourceId,
      key: usage,
      basis: 'current',
    })
    expect(quantity.allocation).toMatchObject({
      valueKind: 'quantity',
      unit: 'request',
      sourceValue: '100',
      unallocatedValue: '10',
      currency: null,
    })
    expect(quantity.allocation?.allocations.map((r) => r.value).sort()).toEqual(['30', '60'])
  })
  it('매핑 변경 뒤에도 고정 개정으로 재현하며 같은 명령은 감사1회다', async () => {
    const f = await fixture(),
      old = await f.mappings.save(context, f.command)
    expect((await f.mappings.save(context, f.command)).revision.id).toBe(old.revision.id)
    const changed = await f.mappings.save(context, {
      ...f.command,
      commandId: randomUUID(),
      expectedRevisionId: old.revision.id,
      expectedGeneration: 1,
      fields: {
        ...f.fields,
        segments: [
          {
            ...f.fields.segments[0]!,
            recipients: [{ ...f.fields.segments[0]!.recipients[0]!, share: '1' }],
          },
        ],
      },
    })
    expect((await f.resolve()).allocation?.mappingRevisionId).toBe(changed.revision.id)
    const fixed = await f.mappings.resolve(context, {
      scope,
      sourceId: f.sourceId,
      key: f.bill,
      basis: 'fixed',
      factHash: f.bill.payloadHash,
      mappingRevisionId: old.revision.id,
    })
    expect(fixed.allocation?.unallocatedValue).toBe('10')
    expect(fixed.sourceState).toBe('fixed')
    expect(
      (
        await db.client.query<{ n: number }>(
          "select count(*)::int n from audit_events where action='enterprise.feed_mapping_revised' and target_id=$1",
          [old.revision.entityId],
        )
      ).rows[0]!.n,
    ).toBe(2)
    await expect(
      f.mappings.save(context, { ...f.command, fields: { ...f.fields, reason: '다른 요청' } }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' })
    await expect(
      f.mappings.save(context, { ...f.command, commandId: randomUUID() }),
    ).rejects.toMatchObject({ code: 'STALE_REVISION' })
  })
  it('기간 초과·교차 mode·없는 서비스 참조는 저장하지 않는다', async () => {
    const f = await fixture()
    const s = f.fields.segments[0]!
    for (const fields of [
      { ...f.fields, segments: [s, s] },
      { ...f.fields, segments: [{ ...s, period: { ...period, end: '2028-01-01T00:00:00.000Z' } }] },
      {
        ...f.fields,
        segments: [
          { ...s, recipients: [{ ...s.recipients[0]!, serviceRevisionId: randomUUID() }] },
        ],
      },
    ])
      await expect(
        f.mappings.save(context, { ...f.command, commandId: randomUUID(), fields }),
      ).rejects.toThrow()
    await expect(
      f.mappings.save(context, { ...f.command, scope: { ...scope, dataMode: 'customer' } }),
    ).rejects.toThrow()
    expect(
      (
        await db.client.query(
          'select id from enterprise_feed_mapping_revisions where source_id=$1',
          [f.sourceId],
        )
      ).rows,
    ).toHaveLength(0)
  })
  it('감사 실패는 매핑 개정을 rollback하며 읽기 포트에는 append가 없다', async () => {
    const broken: EnterpriseUnitOfWork = {
      readSnapshot: (fn) => uow.readSnapshot(fn),
      run: (fn) => uow.run(fn),
      writeSnapshot: (fn) =>
        uow.writeSnapshot((tx) =>
          fn({
            ...tx,
            audit: {
              append: async () => {
                throw new Error('audit failure')
              },
            },
          }),
        ),
    }
    const f = await fixture(broken)
    await expect(f.mappings.save(context, f.command)).rejects.toThrow('audit failure')
    expect(
      (
        await db.client.query(
          'select id from enterprise_feed_mapping_revisions where source_id=$1',
          [f.sourceId],
        )
      ).rows,
    ).toHaveLength(0)
    expect(await uow.readSnapshot(async (tx) => 'append' in tx.feedMappings!)).toBe(false)
  })
  it('저장한 정책도 현재 역할이 회수되면 재전송과 원가 조회를 차단한다', async () => {
    const f = await fixture()
    await f.mappings.save(context, f.command)
    await db.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    try {
      await expect(f.mappings.save(context, f.command)).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await expect(f.resolve()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    } finally {
      await db.client.query(
        "update memberships set roles=array['admin']::text[] where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
    }
  })
  it('매핑 개정은 SQL 직접 수정·삭제와 메타데이터 위조를 거부한다', async () => {
    const f = await fixture(),
      saved = await f.mappings.save(context, f.command),
      revision = saved.revision
    for (const statement of [
      'update enterprise_feed_mapping_revisions set payload=payload where id=$1',
      'delete from enterprise_feed_mapping_revisions where id=$1',
    ])
      await expect(db.client.query(statement, [revision.id])).rejects.toThrow()
    await expect(
      db.client.query(
        `insert into enterprise_feed_mapping_revisions
      (id,organization_id,data_mode,entity_id,source_id,service_key,revision_no,parent_revision_id,payload_hash,payload,created_at,created_by,command_id,request_hash)
      select $1,organization_id,data_mode,entity_id,source_id,service_key,revision_no+1,id,payload_hash,payload,created_at,created_by,$2,request_hash from enterprise_feed_mapping_revisions where id=$3`,
        [randomUUID(), randomUUID(), revision.id],
      ),
    ).rejects.toThrow()
    expect((await f.resolve()).allocation?.mappingRevisionId).toBe(revision.id)
  })
  it('같은 UUID의 대소문자를 다른 매핑 개정으로 처리하지 않는다', async () => {
    const f = await fixture(),
      first = await f.mappings.save(context, f.command)
    const second = await f.mappings.save(context, {
      ...f.command,
      commandId: randomUUID(),
      expectedRevisionId: first.revision.id.toUpperCase(),
      expectedGeneration: 1,
    })
    expect(second.revision.parentRevisionId).toBe(first.revision.id)
  })
  it('Clock의 ISO 오프셋 시각을 고정 hash 작성 전에 UTC로 정규화한다', async () => {
    const f = await fixture()
    const mapper = new DecisionFeedMappings({
      unitOfWork: uow,
      hasher,
      ids,
      clock: { now: () => '2026-10-10T09:00:00+09:00' },
      codec: { normalizeFields: normalizeDecisionFeedMappingFields },
    })
    const saved = await mapper.save(context, f.command)
    expect(saved.revision.createdAt).toBe(now)
    expect(
      await uow.readSnapshot((tx) => tx.feedMappings!.getRevision(scope, saved.revision.id)),
    ).toEqual(saved.revision)
  })
  it('서비스 보관 뒤에도 기존 매핑의 과거 원가는 유지하고 새 매핑 변경은 막는다', async () => {
    const f = await fixture(),
      saved = await f.mappings.save(context, f.command)
    await db.client.query('update business_services set archived_at=$1 where id=$2', [
      now,
      saved.revision.segments[0]!.recipients[0]!.serviceId,
    ])
    expect((await f.resolve()).allocation?.sourceValue).toBe('100')
    await expect(
      f.mappings.save(context, {
        ...f.command,
        commandId: randomUUID(),
        expectedRevisionId: saved.revision.id,
        expectedGeneration: 1,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
  })
  it('정상 hash를 붙인 SQL 입력도 초과 비율·없는 서비스·변조 명령은 차단한다', async () => {
    const f = await fixture(),
      first = (await f.mappings.save(context, f.command)).revision
    const segment = first.segments[0]!
    for (const change of ['shares', 'service', 'request']) {
      const fields = {
        segments:
          change === 'shares'
            ? [{ ...segment, recipients: segment.recipients.map((r) => ({ ...r, share: '0.6' })) }]
            : change === 'service'
              ? [
                  {
                    ...segment,
                    recipients: [{ ...segment.recipients[0]!, serviceRevisionId: randomUUID() }],
                  },
                ]
              : first.segments,
        reason: first.reason,
        syntheticDependency: first.syntheticDependency,
      }
      const unsigned = {
        ...first,
        ...fields,
        id: randomUUID(),
        revisionNo: 2,
        parentRevisionId: first.id,
      }
      const { payloadHash: omitted, ...body } = unsigned
      void omitted
      const revision = { ...unsigned, payloadHash: await hasher.sha256Hex(canonicalJson(body)) }
      const requestHash =
        change === 'request'
          ? 'f'.repeat(64)
          : await hasher.sha256Hex(
              canonicalJson({
                scope,
                sourceId: f.sourceId,
                serviceKey: first.serviceKey,
                expectedRevisionId: first.id,
                expectedGeneration: 1,
                fields,
              }),
            )
      await expect(
        db.client.query(
          `insert into enterprise_feed_mapping_revisions (id,organization_id,data_mode,entity_id,source_id,service_key,revision_no,parent_revision_id,payload_hash,payload,created_at,created_by,command_id,request_hash) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14)`,
          [
            revision.id,
            revision.organizationId,
            revision.dataMode,
            revision.entityId,
            revision.sourceId,
            revision.serviceKey,
            revision.revisionNo,
            revision.parentRevisionId,
            revision.payloadHash,
            JSON.stringify(revision),
            revision.createdAt,
            revision.createdBy,
            randomUUID(),
            requestHash,
          ],
        ),
      ).rejects.toThrow()
    }
    expect((await f.resolve()).allocation?.mappingRevisionId).toBe(first.id)
  })
  it('DB의 중복 명령 충돌은 재시도 가능한 업무 충돌로 반환한다', async () => {
    const f = await fixture(),
      first = (await f.mappings.save(context, f.command)).revision
    const fields = {
      segments: first.segments,
      reason: first.reason,
      syntheticDependency: first.syntheticDependency,
    }
    const unsigned = {
      ...first,
      id: randomUUID(),
      entityId: randomUUID(),
      serviceKey: 'other-service',
    }
    const { payloadHash: omitted, ...body } = unsigned
    void omitted
    const revision = { ...unsigned, payloadHash: await hasher.sha256Hex(canonicalJson(body)) }
    const requestHash = await hasher.sha256Hex(
      canonicalJson({
        scope,
        sourceId: f.sourceId,
        serviceKey: revision.serviceKey,
        expectedRevisionId: null,
        expectedGeneration: 0,
        fields,
      }),
    )
    await expect(
      uow.writeSnapshot((tx) =>
        tx.feedMappings!.append(revision, {
          commandId: f.command.commandId,
          requestHash,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
  })
})
