import 'server-only'
import { sql } from 'drizzle-orm'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionFeedMappingRepository } from '@/application/enterprise/ports/decision-feed-mapping-repository'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import type { DecisionFeedMappingRevision } from '@/domain/enterprise/decision-feed-mapping'
import { parseDecisionFeedMappingRevision } from '@/infrastructure/persistence/decision-feed-mapping-schema'
import type { PlatformDatabase } from './platform-database'
import { classifyDatabaseError } from '../errors'
export class DrizzleDecisionFeedMappingRepository implements DecisionFeedMappingRepository {
  constructor(
    private readonly db: PlatformDatabase,
    private readonly writable = false,
  ) {}
  private parse(row: Record<string, unknown>) {
    const revision = parseDecisionFeedMappingRevision(row.payload)
    const values = {
      id: revision.id,
      organization_id: revision.organizationId,
      data_mode: revision.dataMode,
      entity_id: revision.entityId,
      source_id: revision.sourceId,
      service_key: revision.serviceKey,
      revision_no: revision.revisionNo,
      parent_revision_id: revision.parentRevisionId,
      payload_hash: revision.payloadHash,
      created_by: revision.createdBy,
    }
    if (
      Object.entries(values).some(([k, v]) => row[k] !== v) ||
      new Date(String(row.created_at)).toISOString() !== revision.createdAt
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return revision
  }
  async current(scope: EnterpriseScope, sourceId: string, serviceKey: string) {
    assertEnterpriseScope(scope)
    const rows = await this.db.execute(
      sql`select * from enterprise_feed_mapping_revisions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and source_id=${sourceId} and service_key=${serviceKey} order by revision_no desc limit 1`,
    )
    return rows.rows[0] ? this.parse(rows.rows[0]) : null
  }
  async listCurrentForService(scope: EnterpriseScope, serviceId: string, limit: number) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(serviceId)
    if (!Number.isInteger(limit) || limit < 1 || limit > 65)
      throw new PlatformError('MALFORMED_REQUEST')
    const rows = await this.db.execute(sql`
      with latest as (
        select distinct on (source_id,service_key) * from enterprise_feed_mapping_revisions
        where organization_id=${scope.organizationId} and data_mode=${scope.dataMode}
        order by source_id,service_key,revision_no desc
      ) select * from latest
      where payload @> jsonb_build_object('segments',jsonb_build_array(jsonb_build_object('recipients',jsonb_build_array(jsonb_build_object('serviceId',${serviceId.toLowerCase()}::text)))))
      order by source_id,service_key limit ${limit}`)
    return rows.rows.map((row) => this.parse(row))
  }
  async getRevision(scope: EnterpriseScope, id: string) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(id)
    const rows = await this.db.execute(
      sql`select * from enterprise_feed_mapping_revisions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
    )
    return rows.rows[0] ? this.parse(rows.rows[0]) : null
  }
  async findCommand(scope: EnterpriseScope, actorId: string, commandId: string) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(actorId)
    assertEnterpriseUuid(commandId)
    const rows = await this.db.execute(
      sql`select * from enterprise_feed_mapping_revisions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and created_by=${actorId} and command_id=${commandId}`,
    )
    return rows.rows[0]
      ? { revision: this.parse(rows.rows[0]), requestHash: String(rows.rows[0].request_hash) }
      : null
  }
  async append(
    input: DecisionFeedMappingRevision,
    command: {
      commandId: string
      requestHash: string
      expectedRevisionId: string | null
      expectedGeneration: number
    },
  ) {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
    const r = parseDecisionFeedMappingRevision(input)
    const locked = await this.db.execute(
      sql`select source_id from enterprise_fact_checkpoints where organization_id=${r.organizationId} and data_mode=${r.dataMode} and source_id=${r.sourceId} for update`,
    )
    if (!locked.rows.length) throw new PlatformError('NOT_FOUND')
    const previous = await this.current(r, r.sourceId, r.serviceKey)
    if (
      (previous?.id ?? null) !== command.expectedRevisionId ||
      (previous?.revisionNo ?? 0) !== command.expectedGeneration
    )
      throw new PlatformError('STALE_REVISION')
    try {
      await this.db.execute(
        sql`insert into enterprise_feed_mapping_revisions (id,organization_id,data_mode,entity_id,source_id,service_key,revision_no,parent_revision_id,payload_hash,payload,created_at,created_by,command_id,request_hash) values (${r.id},${r.organizationId},${r.dataMode},${r.entityId},${r.sourceId},${r.serviceKey},${r.revisionNo},${r.parentRevisionId},${r.payloadHash},${JSON.stringify(r)}::jsonb,${new Date(r.createdAt)},${r.createdBy},${command.commandId},${command.requestHash})`,
      )
    } catch (error) {
      const classified = classifyDatabaseError(error)
      if (
        classified.kind === 'unique_violation' &&
        ['ux_feed_mapping_revision', 'ux_feed_mapping_command'].includes(
          classified.constraint ?? '',
        )
      )
        throw new PlatformError('REVISION_CONFLICT')
      throw error
    }
  }
}
