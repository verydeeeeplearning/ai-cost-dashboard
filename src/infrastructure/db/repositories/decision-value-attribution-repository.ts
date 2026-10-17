import 'server-only'
import { sql } from 'drizzle-orm'
import type { DecisionValueAttributionRepository } from '@/application/enterprise/ports/decision-value-attributions'
import type { StoredDecisionValueAttribution } from '@/application/enterprise/dtos/decision-value-attribution'
import type { DecisionValueEffectOwner } from '@/domain/enterprise/decision-value-attribution'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { PlatformError } from '@/application/platform/platform-errors'
import { parseDecisionValueAttribution } from '@/infrastructure/persistence/decision-value-attribution-schema'
import type { PlatformDatabase } from './platform-database'

export class DrizzleDecisionValueAttributionRepository implements DecisionValueAttributionRepository {
  constructor(
    private readonly db: PlatformDatabase,
    private readonly writable = false,
  ) {}
  private parse(row: Record<string, unknown>) {
    const p = parseDecisionValueAttribution(row.payload)
    if (
      p.id !== row.id ||
      p.organizationId !== row.organization_id ||
      p.dataMode !== row.data_mode ||
      p.serviceId !== row.service_id ||
      p.caseId !== row.case_id ||
      p.comparisonId !== row.comparison_id ||
      p.valueClaimRevisionId !== row.value_claim_revision_id ||
      p.effectKey !== row.effect_key ||
      p.logicalCommandId !== row.logical_command_id ||
      p.commandHash !== row.command_hash ||
      p.payloadHash !== row.payload_hash ||
      p.createdBy !== row.created_by ||
      p.createdAt !== new Date(row.created_at as Date).toISOString()
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return p
  }
  async getById(scope: EnterpriseScope, id: string) {
    const row = (
      await this.db.execute(
        sql`select * from enterprise_decision_value_attributions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
      )
    ).rows[0]
    return row ? this.parse(row) : null
  }
  async list(
    scope: EnterpriseScope,
    input: { caseId: string; comparisonId: string; limit: number },
  ) {
    if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100)
      throw new PlatformError('MALFORMED_REQUEST')
    const rows = (
      await this.db.execute(
        sql`select * from enterprise_decision_value_attributions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and case_id=${input.caseId} and comparison_id=${input.comparisonId} order by created_at desc,id desc limit ${input.limit}`,
      )
    ).rows
    return rows.map((row) => this.parse(row))
  }
  async findCommand(
    scope: EnterpriseScope,
    caseId: string,
    actorId: string,
    logicalCommandId: string,
  ) {
    const row = (
      await this.db.execute(
        sql`select * from enterprise_decision_value_attributions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and case_id=${caseId} and created_by=${actorId} and logical_command_id=${logicalCommandId}`,
      )
    ).rows[0]
    return row ? this.parse(row) : null
  }
  async getRepresentativeOwner(
    scope: EnterpriseScope,
    effectKey: string,
  ): Promise<DecisionValueEffectOwner | null> {
    const row = (
      await this.db.execute(
        sql`select * from enterprise_decision_value_effect_owners where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and effect_key=${effectKey}`,
      )
    ).rows[0]
    return row
      ? {
          effectKey: String(row.effect_key),
          caseId: String(row.case_id),
          valueEntityId: String(row.value_entity_id),
        }
      : null
  }
  async reserveRepresentative(scope: EnterpriseScope, owner: DecisionValueEffectOwner) {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
    await this.db.execute(
      sql`insert into enterprise_decision_value_effect_owners(organization_id,data_mode,effect_key,case_id,value_entity_id) values(${scope.organizationId},${scope.dataMode},${owner.effectKey},${owner.caseId},${owner.valueEntityId}) on conflict(organization_id,data_mode,effect_key) do nothing`,
    )
    const found = await this.getRepresentativeOwner(scope, owner.effectKey)
    return (
      found !== null && found.caseId === owner.caseId && found.valueEntityId === owner.valueEntityId
    )
  }
  async insert(document: StoredDecisionValueAttribution) {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
    const p = parseDecisionValueAttribution(document)
    await this.db.execute(
      sql`insert into enterprise_decision_value_attributions(id,organization_id,data_mode,service_id,case_id,comparison_id,value_claim_revision_id,effect_key,logical_command_id,command_hash,payload_hash,payload,created_at,created_by) values(${p.id},${p.organizationId},${p.dataMode},${p.serviceId},${p.caseId},${p.comparisonId},${p.valueClaimRevisionId},${p.effectKey},${p.logicalCommandId},${p.commandHash},${p.payloadHash},${JSON.stringify(p)}::jsonb,${p.createdAt},${p.createdBy})`,
    )
  }
}
