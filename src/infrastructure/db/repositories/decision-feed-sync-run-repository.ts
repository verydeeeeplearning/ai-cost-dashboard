import 'server-only'
import { sql } from 'drizzle-orm'
import type { DecisionFeedSyncRunRepository } from '@/application/enterprise/ports/decision-feed-sync-runs'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionFeedSyncRun } from '@/domain/enterprise/decision-feed-sync-run'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import type { PlatformDatabase } from './platform-database'

const iso = (value: unknown) =>
  value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString()
function parse(row: Record<string, unknown> | undefined): DecisionFeedSyncRun | null {
  if (!row) return null
  return {
    id: String(row.id),
    organizationId: String(row.organization_id),
    dataMode: row.data_mode as 'demo',
    commandId: String(row.command_id),
    requestedBy: String(row.requested_by),
    requestHash: String(row.request_hash),
    through: iso(row.through),
    retryFailed: row.retry_failed as boolean,
    generatorVersion: String(row.generator_version),
    policyVersion: String(row.policy_version),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    state: row.state as DecisionFeedSyncRun['state'],
    attempt: Number(row.attempt),
    leaseGeneration: Number(row.lease_generation),
    leaseOwner: row.lease_owner as string | null,
    leaseUntil: row.lease_until === null ? null : iso(row.lease_until),
    finishedAt: row.finished_at === null ? null : iso(row.finished_at),
    outcome: row.outcome as DecisionFeedSyncRun['outcome'],
    receiptIds: row.receipt_ids as string[],
    errorCode: row.error_code as DecisionFeedSyncRun['errorCode'],
  }
}
export class DrizzleDecisionFeedSyncRunRepository implements DecisionFeedSyncRunRepository {
  constructor(
    private readonly db: PlatformDatabase,
    private readonly writable = false,
  ) {}
  private check(scope: EnterpriseScope, write = false) {
    assertEnterpriseScope(scope)
    if (scope.dataMode !== 'demo' || (write && !this.writable))
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  async get(scope: EnterpriseScope, id: string) {
    this.check(scope)
    assertEnterpriseUuid(id)
    return parse(
      (
        await this.db.execute(
          sql`select * from enterprise_feed_sync_runs where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
        )
      ).rows[0],
    )
  }
  async latest(scope: EnterpriseScope) {
    this.check(scope)
    return parse(
      (
        await this.db.execute(
          sql`select * from enterprise_feed_sync_runs where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} order by sequence desc limit 1`,
        )
      ).rows[0],
    )
  }
  async findCommand(scope: EnterpriseScope, actorId: string, commandId: string) {
    this.check(scope)
    assertEnterpriseUuid(actorId)
    assertEnterpriseUuid(commandId)
    return parse(
      (
        await this.db.execute(
          sql`select * from enterprise_feed_sync_runs where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and requested_by=${actorId} and command_id=${commandId}`,
        )
      ).rows[0],
    )
  }
  async insert(run: DecisionFeedSyncRun) {
    this.check(run, true)
    await this.db
      .execute(sql`insert into enterprise_feed_sync_runs (id,organization_id,data_mode,command_id,requested_by,request_hash,"through",retry_failed,generator_version,policy_version,created_at,updated_at,state,attempt,lease_generation,receipt_ids)
      values (${run.id},${run.organizationId},${run.dataMode},${run.commandId},${run.requestedBy},${run.requestHash},${new Date(run.through)},${run.retryFailed},${run.generatorVersion},${run.policyVersion},${new Date(run.createdAt)},${new Date(run.updatedAt)},'queued',0,0,'[]'::jsonb)`)
  }
  async claim(scope: EnterpriseScope, id: string, owner: string, now: string, until: string) {
    this.check(scope, true)
    return parse(
      (
        await this.db
          .execute(sql`update enterprise_feed_sync_runs set state='running',attempt=attempt+1,lease_generation=lease_generation+1,lease_owner=${owner},lease_until=${new Date(until)},updated_at=${new Date(now)},finished_at=null,outcome=null,error_code=null,receipt_ids='[]'::jsonb
      where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id} and attempt<3 and updated_at<=${new Date(now)} and (state in ('queued','failed') or (state='running' and lease_until<=${new Date(now)})) returning *`)
      ).rows[0],
    )
  }
  async finish(
    scope: EnterpriseScope,
    id: string,
    input: Parameters<DecisionFeedSyncRunRepository['finish']>[2],
  ) {
    this.check(scope, true)
    return parse(
      (
        await this.db
          .execute(sql`update enterprise_feed_sync_runs set state=${input.failed ? 'failed' : 'completed'},updated_at=${new Date(input.now)},finished_at=${new Date(input.now)},outcome=${input.outcome},error_code=${input.failed ? 'FEED_SYNC_FAILED' : null},receipt_ids=${JSON.stringify(input.receiptIds)}::jsonb,lease_owner=null,lease_until=null
      where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id} and state='running' and lease_owner=${input.owner} and lease_generation=${input.leaseGeneration} and updated_at<=${new Date(input.now)} and (lease_until>${new Date(input.now)} or (${input.failed} and attempt=3)) returning *`)
      ).rows[0],
    )
  }
}
