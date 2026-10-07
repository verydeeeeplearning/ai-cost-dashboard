import 'server-only'
import { createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  EnterpriseReviewShare,
  EnterpriseReviewShareEvent,
  EnterpriseReviewShareRepository,
} from '@/application/enterprise/ports/enterprise-review-share'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import {
  enterpriseReviewShareSchema,
  enterpriseReviewShareEventSchema,
} from '@/infrastructure/persistence/enterprise-review-share-schema'
import type { PlatformDatabase } from './platform-database'
import { classifyDatabaseError } from '../errors'
const hash = (v: unknown) => createHash('sha256').update(canonicalJson(v)).digest('hex')
const time = (v: unknown) => new Date(String(v)).getTime()
const integrity = () => new PlatformError('INTEGRITY_VIOLATION')
export class DrizzleEnterpriseReviewShareRepository implements EnterpriseReviewShareRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
  ) {}
  private write() {
    if (!this.writable) throw new Error('출력 참조는 쓰기 transaction에서만 저장합니다.')
  }
  private async execute(query: ReturnType<typeof sql>) {
    try {
      return await this.database.execute(query)
    } catch (error) {
      const classified = classifyDatabaseError(error)
      if (
        classified.kind === 'unique_violation' &&
        ['ux_review_share_command', 'ux_review_share_event_command'].includes(
          classified.constraint ?? '',
        )
      )
        throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
      if (
        classified.kind === 'unique_violation' &&
        classified.constraint === 'ux_review_share_event_action'
      )
        throw new PlatformError('STALE_REVISION')
      throw error
    }
  }
  private event(share: EnterpriseReviewShare, event: EnterpriseReviewShareEvent) {
    const p = enterpriseReviewShareEventSchema.safeParse(event)
    if (
      !p.success ||
      event.shareId !== share.id ||
      event.organizationId !== share.organizationId ||
      event.dataMode !== share.dataMode ||
      event.actorUserId !== share.createdBy ||
      Date.parse(event.occurredAt) < Date.parse(share.createdAt)
    )
      throw integrity()
  }
  private async insertEvent(event: EnterpriseReviewShareEvent) {
    await this
      .execute(sql`insert into enterprise_review_share_events(id,organization_id,data_mode,share_id,actor_user_id,logical_command_id,command_hash,action,occurred_at,payload,payload_hash)
      values(${event.id},${event.organizationId},${event.dataMode},${event.shareId},${event.actorUserId},${event.logicalCommandId},${event.commandHash},${event.action},${event.occurredAt}::timestamptz,${JSON.stringify(event)}::jsonb,${hash(event)})`)
  }
  async insert(share: EnterpriseReviewShare, event: EnterpriseReviewShareEvent) {
    this.write()
    const p = enterpriseReviewShareSchema.safeParse(share)
    if (
      !p.success ||
      share.revokedAt !== null ||
      share.revocationEventId !== null ||
      event.action !== 'created' ||
      event.logicalCommandId !== share.logicalCommandId ||
      event.commandHash !== share.commandHash ||
      event.occurredAt !== share.createdAt
    )
      throw integrity()
    this.event(share, event)
    await this
      .execute(sql`insert into enterprise_review_shares(id,organization_id,data_mode,export_id,created_by,logical_command_id,command_hash,created_at,payload,payload_hash)
      values(${share.id},${share.organizationId},${share.dataMode},${share.exportId},${share.createdBy},${share.logicalCommandId},${share.commandHash},${share.createdAt}::timestamptz,${JSON.stringify(share)}::jsonb,${hash(share)})`)
    await this.insertEvent(event)
  }
  private async read(query: ReturnType<typeof sql>): Promise<EnterpriseReviewShare | null> {
    const result = await this.database.execute(query),
      row = result.rows[0] as Record<string, unknown> | undefined
    if (!row) return null
    const parsed = enterpriseReviewShareSchema.safeParse(row.payload)
    if (!parsed.success) throw integrity()
    const share = parsed.data
    if (
      share.revokedAt !== null ||
      share.revocationEventId !== null ||
      row.id !== share.id ||
      row.organization_id !== share.organizationId ||
      row.data_mode !== share.dataMode ||
      row.export_id !== share.exportId ||
      row.created_by !== share.createdBy ||
      row.logical_command_id !== share.logicalCommandId ||
      row.command_hash !== share.commandHash ||
      row.payload_hash !== hash(share) ||
      time(row.created_at) !== Date.parse(share.createdAt)
    )
      throw integrity()
    const events = await this.database.execute(
      sql`select * from enterprise_review_share_events where organization_id=${share.organizationId} and data_mode=${share.dataMode} and share_id=${share.id}`,
    )
    let created = 0,
      revoked: EnterpriseReviewShareEvent | null = null
    for (const row of events.rows as Record<string, unknown>[]) {
      const p = enterpriseReviewShareEventSchema.safeParse(row.payload)
      if (!p.success) throw integrity()
      const e = p.data
      this.event(share, e)
      if (
        row.id !== e.id ||
        row.organization_id !== e.organizationId ||
        row.data_mode !== e.dataMode ||
        row.share_id !== e.shareId ||
        row.actor_user_id !== e.actorUserId ||
        row.logical_command_id !== e.logicalCommandId ||
        row.command_hash !== e.commandHash ||
        row.action !== e.action ||
        row.payload_hash !== hash(e) ||
        time(row.occurred_at) !== Date.parse(e.occurredAt)
      )
        throw integrity()
      if (e.action === 'created') {
        created++
        if (
          e.logicalCommandId !== share.logicalCommandId ||
          e.commandHash !== share.commandHash ||
          e.occurredAt !== share.createdAt
        )
          throw integrity()
      } else {
        if (revoked) throw integrity()
        revoked = e
      }
    }
    if (created !== 1) throw integrity()
    return {
      ...share,
      revokedAt: revoked?.occurredAt ?? null,
      revocationEventId: revoked?.id ?? null,
    }
  }
  getById(scope: EnterpriseScope, id: string) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(id)
    return this.read(
      sql`select * from enterprise_review_shares where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
    )
  }
  getByCommand(scope: EnterpriseScope, actorUserId: string, logicalCommandId: string) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(actorUserId)
    assertEnterpriseUuid(logicalCommandId)
    return this.read(
      sql`select * from enterprise_review_shares where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and created_by=${actorUserId} and logical_command_id=${logicalCommandId}`,
    )
  }
  async revoke(share: EnterpriseReviewShare, event: EnterpriseReviewShareEvent) {
    this.write()
    this.event(share, event)
    if (event.action !== 'revoked') throw integrity()
    const current = await this.getById(
      { organizationId: share.organizationId, dataMode: share.dataMode },
      share.id,
    )
    if (!current || current.exportId !== share.exportId) throw integrity()
    if (current.revokedAt !== null) return false
    await this.insertEvent(event)
    return true
  }
}
