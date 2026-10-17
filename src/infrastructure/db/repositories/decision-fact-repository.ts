import 'server-only'
import { createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  CommitDecisionFactBatch,
  DecisionFactRepository,
  DecisionFactReceipt,
  DecisionFeedCheckpoint,
} from '@/application/enterprise/ports/decision-fact-repository'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertEnterprisePeriod,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import { parseDecisionFact } from '@/infrastructure/persistence/decision-fact-schema'
import { DECISION_FACT_KINDS, type DecisionFactKind } from '@/domain/enterprise/decision-fact'
import {
  assertDecisionFactIdentity,
  MAX_DECISION_FACT_LINEAGE_NODES,
  resolveDecisionFactLineage,
  type DecisionFactIdentity,
} from '@/domain/enterprise/decision-fact-lineage'
import type { PlatformDatabase } from './platform-database'
import { memoReadonlyFixedProof } from '../readonly-query-snapshot'

const iso = (value: unknown) =>
  value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString()
const date = (value: unknown) => (value === null ? null : iso(value))
const identity = (key: string, revision: string) =>
  createHash('sha256')
    .update(canonicalJson([key, revision]))
    .digest('hex')
const scopeCheck = (scope: EnterpriseScope, sourceId: string) => {
  assertEnterpriseScope(scope)
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.test(sourceId))
    throw new PlatformError('MALFORMED_REQUEST')
}
export class DrizzleDecisionFactRepository implements DecisionFactRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
  ) {}
  async listServiceCandidates(
    scope: EnterpriseScope,
    sourceId: string,
    input: Parameters<DecisionFactRepository['listServiceCandidates']>[2],
  ) {
    scopeCheck(scope, sourceId)
    assertDecisionFactIdentity({ sourceRecordKey: input.serviceKey, sourceRevision: '1' })
    assertEnterprisePeriod(input.period)
    if (
      !Number.isInteger(input.limit) ||
      input.limit < 1 ||
      input.limit > 1001 ||
      input.kinds.length < 1 ||
      input.kinds.length > DECISION_FACT_KINDS.length ||
      new Set(input.kinds).size !== input.kinds.length ||
      input.kinds.some((kind) => !DECISION_FACT_KINDS.includes(kind)) ||
      (input.periodBasis !== undefined && !['service', 'cash'].includes(input.periodBasis))
    )
      throw new PlatformError('MALFORMED_REQUEST')
    const rows = await this.database.execute(sql`
      select * from enterprise_fact_records where organization_id=${scope.organizationId} and data_mode=${scope.dataMode}
      and source_id=${sourceId} and service_key=${input.serviceKey}
      and ((period_start < ${new Date(input.period.end)} and period_end > ${new Date(input.period.start)})
        or (${input.periodBasis === 'cash'} and kind='billing' and payload->'data'->>'recognitionBasis'='cash'
          and (payload->'data'->>'paidAt')::timestamptz >= ${new Date(input.period.start)}
          and (payload->'data'->>'paidAt')::timestamptz < ${new Date(input.period.end)}))
      and kind in (${sql.join(
        input.kinds.map((kind) => sql`${kind}`),
        sql`,`,
      )})
      order by source_record_key,source_revision limit ${input.limit}`)
    return Promise.all(rows.rows.map((row) => this.parseFactRow(row)))
  }
  async readLineage(scope: EnterpriseScope, sourceId: string, key: DecisionFactIdentity) {
    scopeCheck(scope, sourceId)
    assertDecisionFactIdentity(key)
    const result = await this.database.execute(sql`
      with recursive connected(identity_hash,source_record_key) as (
        select identity_hash,source_record_key from enterprise_fact_records
        where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and source_id=${sourceId} and identity_hash=${identity(key.sourceRecordKey, key.sourceRevision)}
        union
        select n.identity_hash,n.source_record_key from connected c cross join lateral (
          select f.identity_hash,f.source_record_key from enterprise_fact_records f
          where f.organization_id=${scope.organizationId} and f.data_mode=${scope.dataMode} and f.source_id=${sourceId}
            and (f.source_record_key=c.source_record_key or f.parent_identity_hash=c.identity_hash)
          union
          select f.parent_identity_hash,f.payload->'supersedes'->>'sourceRecordKey' from enterprise_fact_records f
          where f.organization_id=${scope.organizationId} and f.data_mode=${scope.dataMode} and f.source_id=${sourceId}
            and f.identity_hash=c.identity_hash and f.parent_identity_hash is not null
        ) n
      ), bounded as materialized (select * from connected limit ${MAX_DECISION_FACT_LINEAGE_NODES + 1})
      select f.* from bounded b left join enterprise_fact_records f
        on f.organization_id=${scope.organizationId} and f.data_mode=${scope.dataMode} and f.source_id=${sourceId} and f.identity_hash=b.identity_hash`)
    if (!result.rows.length) return null
    if (result.rows.length > MAX_DECISION_FACT_LINEAGE_NODES)
      throw new PlatformError('PAYLOAD_TOO_LARGE')
    return resolveDecisionFactLineage(
      scope,
      sourceId,
      key,
      await Promise.all(
        result.rows.filter((row) => row.id !== null).map((row) => this.parseFactRow(row)),
      ),
    )
  }
  private receipt(r: Record<string, unknown>): DecisionFactReceipt {
    const hasMore = (r.manifest as { hasMore?: unknown } | null)?.hasMore
    if (typeof hasMore !== 'boolean') throw new PlatformError('INTEGRITY_VIOLATION')
    return {
      id: String(r.id),
      organizationId: String(r.organization_id),
      dataMode: r.data_mode as 'demo' | 'customer',
      sourceId: String(r.source_id),
      batchHash: String(r.batch_hash),
      status: r.status as 'applied' | 'rejected',
      generation: Number(r.generation),
      acceptedCount: Number(r.accepted_count),
      duplicateCount: Number(r.duplicate_count),
      rejectedCount: Number(r.rejected_count),
      inputCursor: r.input_cursor as string | null,
      nextCursor: r.next_cursor as string | null,
      watermark: date(r.watermark),
      dataThrough: date(r.data_through),
      receivedAt: iso(r.received_at),
      rejectionCode: r.rejection_code as string | null,
      retryAfter: date(r.retry_after),
      requestedThrough: date(r.requested_through),
      hasMore,
    }
  }
  async getCheckpoint(
    scope: EnterpriseScope,
    sourceId: string,
  ): Promise<DecisionFeedCheckpoint | null> {
    scopeCheck(scope, sourceId)
    const rows = await this.database.execute(
      sql`select c.*, coalesce(s.accepted,0)::text as accepted_total,coalesce(s.duplicates,0)::text as duplicate_total,coalesce(s.rejected,0)::text as rejected_total from enterprise_fact_checkpoints c left join lateral (select sum(accepted_count) as accepted,sum(duplicate_count) as duplicates,sum(rejected_count) as rejected from enterprise_fact_batches b where b.organization_id=c.organization_id and b.data_mode=c.data_mode and b.source_id=c.source_id) s on true where c.organization_id=${scope.organizationId} and c.data_mode=${scope.dataMode} and c.source_id=${sourceId}`,
    )
    const r = rows.rows[0]
    return r
      ? {
          ...scope,
          sourceId,
          cursor: r.cursor as string | null,
          watermark: date(r.watermark),
          dataThrough: date(r.data_through),
          generation: Number(r.generation),
          lastBatchId: r.last_batch_id as string | null,
          updatedAt: iso(r.updated_at),
          acceptedTotal: String(r.accepted_total),
          duplicateTotal: String(r.duplicate_total),
          rejectedTotal: String(r.rejected_total),
        }
      : null
  }
  async getFact(
    scope: EnterpriseScope,
    sourceId: string,
    key: { sourceRecordKey: string; sourceRevision: string },
  ) {
    scopeCheck(scope, sourceId)
    const rows = await this.database.execute(
      sql`select f.*, exists(select 1 from enterprise_fact_records p where p.organization_id=f.organization_id and p.data_mode=f.data_mode and p.source_id=f.source_id and p.identity_hash=f.parent_identity_hash) as parent_present from enterprise_fact_records f where f.organization_id=${scope.organizationId} and f.data_mode=${scope.dataMode} and f.source_id=${sourceId} and f.identity_hash=${identity(key.sourceRecordKey, key.sourceRevision)}`,
    )
    const row = rows.rows[0]
    if (!row) return null
    const fact = await this.parseFactRow(row)
    if (fact.sourceRecordKey !== key.sourceRecordKey || fact.sourceRevision !== key.sourceRevision)
      throw new PlatformError('INTEGRITY_VIOLATION')
    return {
      id: String(row.id),
      fact,
      ingestedAt: iso(row.ingested_at),
      parentPresent: row.parent_identity_hash === null ? null : Boolean(row.parent_present),
    }
  }
  /** 하나의 검증 호출에 필요한 고정 identity를 source별로 조회합니다. 쓰기 cache는 만들지 않습니다. */
  async getFacts(
    scope: EnterpriseScope,
    sourceId: string,
    keys: readonly DecisionFactIdentity[],
  ): Promise<readonly Awaited<ReturnType<DrizzleDecisionFactRepository['getFact']>>[]> {
    scopeCheck(scope, sourceId)
    const requested = new Map<string, DecisionFactIdentity>()
    for (const key of keys) {
      assertDecisionFactIdentity(key)
      requested.set(identity(key.sourceRecordKey, key.sourceRevision), key)
    }
    const found = new Map<
      string,
      NonNullable<Awaited<ReturnType<DrizzleDecisionFactRepository['getFact']>>>
    >()
    const hashes = [...requested.keys()]
    for (let offset = 0; offset < hashes.length; offset += 500) {
      const chunk = hashes.slice(offset, offset + 500)
      const result = await this.database.execute(sql`
        select f.*, exists(select 1 from enterprise_fact_records p where p.organization_id=f.organization_id and p.data_mode=f.data_mode and p.source_id=f.source_id and p.identity_hash=f.parent_identity_hash) as parent_present
        from enterprise_fact_records f where f.organization_id=${scope.organizationId} and f.data_mode=${scope.dataMode} and f.source_id=${sourceId}
        and f.identity_hash in (${sql.join(
          chunk.map((hash) => sql`${hash}`),
          sql`, `,
        )})
      `)
      for (const row of result.rows) {
        const fact = await this.parseFactRow(row)
        const hash = identity(fact.sourceRecordKey, fact.sourceRevision)
        const key = requested.get(hash)
        if (
          !key ||
          !chunk.includes(hash) ||
          found.has(hash) ||
          fact.organizationId.toLowerCase() !== scope.organizationId.toLowerCase() ||
          fact.dataMode !== scope.dataMode ||
          fact.sourceId !== sourceId ||
          fact.sourceRecordKey !== key.sourceRecordKey ||
          fact.sourceRevision !== key.sourceRevision
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        found.set(hash, {
          id: String(row.id),
          fact,
          ingestedAt: iso(row.ingested_at),
          parentPresent: row.parent_identity_hash === null ? null : Boolean(row.parent_present),
        })
      }
    }
    return keys.map((key) => found.get(identity(key.sourceRecordKey, key.sourceRevision)) ?? null)
  }
  async getReceipt(scope: EnterpriseScope, sourceId: string, id: string) {
    scopeCheck(scope, sourceId)
    assertEnterpriseUuid(id)
    const result = await this.database.execute(
      sql`select * from enterprise_fact_batches where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and source_id=${sourceId} and id=${id}`,
    )
    return result.rows[0] ? this.receipt(result.rows[0]) : null
  }
  async listKindActivity(scope: EnterpriseScope, sourceId: string) {
    scopeCheck(scope, sourceId)
    const result = await this.database.execute(
      sql`select kind,max(event_time) as latest_event_at,max(observed_at) as latest_observed_at,count(*)::text as record_count from enterprise_fact_records where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and source_id=${sourceId} group by kind order by kind`,
    )
    return result.rows.map((row) => ({
      kind: row.kind as DecisionFactKind,
      latestEventAt: iso(row.latest_event_at),
      latestObservedAt: iso(row.latest_observed_at),
      recordCount: String(row.record_count),
    }))
  }
  private async parseFactRow(row: Record<string, unknown>) {
    // 본문·고정 열 대사만 공유하며 scope/parent/current 권리 판정은 호출 경로에 남깁니다.
    if (this.writable) return this.decodeFactRow(row)
    return memoReadonlyFixedProof(this.database, 'fact', row, async () => this.decodeFactRow(row))
  }
  private decodeFactRow(row: Record<string, unknown>) {
    const fact = parseDecisionFact(row.payload)
    const expected = {
      organization_id: fact.organizationId,
      data_mode: fact.dataMode,
      source_id: fact.sourceId,
      source_record_key: fact.sourceRecordKey,
      source_revision: fact.sourceRevision,
      identity_hash: identity(fact.sourceRecordKey, fact.sourceRevision),
      parent_identity_hash: fact.supersedes
        ? identity(fact.supersedes.sourceRecordKey, fact.supersedes.sourceRevision)
        : null,
      kind: fact.kind,
      service_key: fact.serviceKey,
      payload_hash: fact.payloadHash,
    }
    const times = {
      period_start: fact.effectivePeriod.start,
      period_end: fact.effectivePeriod.end,
      event_time: fact.eventTime,
      observed_at: fact.observedAt,
    }
    if (
      Object.entries(expected).some(([k, v]) => row[k] !== v) ||
      Object.entries(times).some(([k, v]) => iso(row[k]) !== v) ||
      Date.parse(iso(row.ingested_at)) < Date.parse(fact.observedAt)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return fact
  }
  async listReceipts(scope: EnterpriseScope, sourceId: string, limit: number) {
    scopeCheck(scope, sourceId)
    if (!Number.isInteger(limit) || limit < 1 || limit > 99)
      throw new PlatformError('MALFORMED_REQUEST')
    const result = await this.database.execute(
      sql`select * from enterprise_fact_batches where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and source_id=${sourceId} order by sequence desc limit ${limit}`,
    )
    return result.rows.map((r) => this.receipt(r))
  }
  async commitBatch(input: CommitDecisionFactBatch) {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
    const { scope, sourceId, batch } = input
    scopeCheck(scope, sourceId)
    assertEnterpriseUuid(input.receiptId)
    assertEnterpriseUuid(input.actorUserId)
    if (
      !/^[a-f0-9]{64}$/.test(input.batchHash) ||
      createHash('sha256').update(input.canonicalPayload).digest('hex') !== input.batchHash
    )
      throw new PlatformError('VALIDATION_FAILED')
    await this.database.execute(
      sql`insert into enterprise_fact_checkpoints (organization_id,data_mode,source_id,generation,updated_at) values (${scope.organizationId},${scope.dataMode},${sourceId},0,${new Date(input.receivedAt)}) on conflict do nothing`,
    )
    const locked = await this.database.execute(
      sql`select * from enterprise_fact_checkpoints where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and source_id=${sourceId} for update`,
    )
    const head = locked.rows[0]!
    const prior = await this.database.execute(
      sql`select * from enterprise_fact_batches where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and source_id=${sourceId} and batch_hash=${input.batchHash} order by status asc limit 1`,
    )
    const previous = prior.rows[0]
    // 형식 검증기를 고친 경우에만 같은 격리 원문을 다시 적용할 수 있습니다.
    if (
      previous &&
      (previous.status === 'applied' ||
        input.rejectionCode !== null ||
        previous.rejection_code !== 'INVALID_FACT_BATCH')
    )
      return { receipt: this.receipt(previous), replayed: true }
    if (Number(head.generation) !== input.expectedGeneration || head.cursor !== batch.cursor)
      throw new PlatformError('REVISION_CONFLICT')
    let rejected = input.rejectionCode,
      duplicates = 0
    const pending = new Map<string, CommitDecisionFactBatch['facts'][number]>()
    const keys = [
      ...new Set(
        input.facts.map(({ fact }) => identity(fact.sourceRecordKey, fact.sourceRevision)),
      ),
    ]
    const existingRows = keys.length
      ? await this.database.execute(
          sql`select identity_hash,source_record_key,source_revision,payload_hash from enterprise_fact_records where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and source_id=${sourceId} and identity_hash in (${sql.join(
            keys.map((key) => sql`${key}`),
            sql`,`,
          )})`,
        )
      : { rows: [] }
    const existing = new Map(existingRows.rows.map((r) => [String(r.identity_hash), r]))
    if (!rejected)
      for (const item of input.facts) {
        const f = parseDecisionFact(item.fact),
          k = identity(f.sourceRecordKey, f.sourceRevision),
          saved = existing.get(k),
          earlier = pending.get(k)?.fact
        if (
          f.organizationId !== scope.organizationId ||
          f.dataMode !== scope.dataMode ||
          f.sourceId !== sourceId
        )
          throw new PlatformError('NOT_FOUND')
        if (
          (saved &&
            (saved.source_record_key !== f.sourceRecordKey ||
              saved.source_revision !== f.sourceRevision ||
              saved.payload_hash !== f.payloadHash)) ||
          (earlier && earlier.payloadHash !== f.payloadHash)
        ) {
          rejected = 'FACT_REVISION_CONFLICT'
          break
        }
        if (saved || earlier) duplicates++
        else pending.set(k, { id: item.id, fact: f })
      }
    if (
      !rejected &&
      (batch.records.length !== input.facts.length ||
        (pending.size > 0 && batch.nextCursor === batch.cursor) ||
        (head.watermark !== null &&
          (batch.watermark === null ||
            Date.parse(batch.watermark) < Date.parse(iso(head.watermark)))) ||
        (head.data_through !== null &&
          (batch.dataThrough === null ||
            Date.parse(batch.dataThrough) < Date.parse(iso(head.data_through)))))
    )
      rejected = 'FACT_CURSOR_INVALID'
    if (rejected) {
      const priorRejected = await this.database.execute(
        sql`select * from enterprise_fact_batches where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and source_id=${sourceId} and batch_hash=${input.batchHash} and status='rejected'`,
      )
      if (priorRejected.rows[0])
        return { receipt: this.receipt(priorRejected.rows[0]), replayed: true }
    }
    const receipt: DecisionFactReceipt = {
      ...scope,
      id: input.receiptId,
      sourceId,
      batchHash: input.batchHash,
      status: rejected ? 'rejected' : 'applied',
      generation: Number(head.generation) + (rejected ? 0 : 1),
      acceptedCount: rejected ? 0 : pending.size,
      duplicateCount: rejected ? 0 : duplicates,
      rejectedCount: rejected ? batch.records.length : 0,
      inputCursor: batch.cursor,
      nextCursor: batch.nextCursor,
      watermark: batch.watermark,
      dataThrough: batch.dataThrough,
      receivedAt: input.receivedAt,
      rejectionCode: rejected,
      retryAfter: input.retryAfter,
      requestedThrough: input.requestedThrough ?? null,
      hasMore: batch.hasMore,
    }
    const manifest = {
      ...batch,
      records: rejected
        ? []
        : batch.records.map((f) => ({
            key: f.sourceRecordKey,
            revision: f.sourceRevision,
            hash: f.payloadHash,
          })),
    }
    await this.database.execute(
      sql`insert into enterprise_fact_batches (id,organization_id,data_mode,source_id,batch_hash,status,generation,accepted_count,duplicate_count,rejected_count,input_cursor,next_cursor,watermark,data_through,received_at,actor_user_id,rejection_code,retry_after,requested_through,manifest,quarantined_payload) values (${receipt.id},${scope.organizationId},${scope.dataMode},${sourceId},${receipt.batchHash},${receipt.status},${receipt.generation},${receipt.acceptedCount},${receipt.duplicateCount},${receipt.rejectedCount},${batch.cursor},${batch.nextCursor},${batch.watermark === null ? null : new Date(batch.watermark)},${batch.dataThrough === null ? null : new Date(batch.dataThrough)},${new Date(input.receivedAt)},${input.actorUserId},${rejected},${input.retryAfter === null ? null : new Date(input.retryAfter)},${input.requestedThrough === undefined ? null : new Date(input.requestedThrough)},${JSON.stringify(manifest)}::jsonb,${rejected ? input.canonicalPayload : null})`,
    )
    if (!rejected) {
      if (pending.size)
        await this.database.execute(
          sql`insert into enterprise_fact_records (id,organization_id,data_mode,source_id,source_record_key,source_revision,identity_hash,parent_identity_hash,kind,service_key,period_start,period_end,event_time,observed_at,payload_hash,payload,batch_id,ingested_at) values ${sql.join(
            [...pending].map(
              ([key, { id, fact: f }]) =>
                sql`(${id},${scope.organizationId},${scope.dataMode},${sourceId},${f.sourceRecordKey},${f.sourceRevision},${key},${f.supersedes ? identity(f.supersedes.sourceRecordKey, f.supersedes.sourceRevision) : null},${f.kind},${f.serviceKey},${new Date(f.effectivePeriod.start)},${new Date(f.effectivePeriod.end)},${new Date(f.eventTime)},${new Date(f.observedAt)},${f.payloadHash},${JSON.stringify(f)}::jsonb,${receipt.id},${new Date(input.receivedAt)})`,
            ),
            sql`,`,
          )}`,
        )
      const updated = await this.database.execute(
        sql`update enterprise_fact_checkpoints set cursor=${batch.nextCursor},watermark=${batch.watermark === null ? null : new Date(batch.watermark)},data_through=${batch.dataThrough === null ? null : new Date(batch.dataThrough)},generation=${receipt.generation},last_batch_id=${receipt.id},updated_at=${new Date(input.receivedAt)} where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and source_id=${sourceId} and generation=${input.expectedGeneration} returning generation`,
      )
      if (updated.rows.length !== 1) throw new PlatformError('REVISION_CONFLICT')
    }
    return { receipt, replayed: false }
  }
}
