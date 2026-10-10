import 'server-only'
import { sql } from 'drizzle-orm'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionServiceQualityBindingRepository } from '@/application/enterprise/ports/decision-service-quality-bindings'
import type { DecisionServiceQualityBindingLookup } from '@/application/enterprise/dtos/decision-service-quality-binding'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import {
  parseDecisionServiceQualityBinding,
  parseDecisionServiceQualityBindingState,
} from '@/infrastructure/persistence/decision-service-quality-binding-schema'
import { classifyDatabaseError } from '../errors'
import type { PlatformDatabase } from './platform-database'
export class DrizzleDecisionServiceQualityBindingRepository implements DecisionServiceQualityBindingRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
  ) {}
  private binding(scope: EnterpriseScope, row: Record<string, unknown> | undefined) {
    if (!row) return null
    const value = parseDecisionServiceQualityBinding(row.document)
    if (
      value.organizationId !== scope.organizationId ||
      value.dataMode !== scope.dataMode ||
      value.id !== row.id ||
      value.serviceId !== row.service_id ||
      value.serviceRevisionId !== row.service_revision_id ||
      value.definitionRevisionId !== row.definition_revision_id ||
      value.requirementRevisionId !== row.requirement_revision_id ||
      value.definitionKey !== row.definition_key ||
      value.payloadHash !== row.payload_hash ||
      value.createdBy !== row.created_by ||
      value.createdAt !== new Date(row.created_at as string | Date).toISOString()
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return value
  }
  private state(scope: EnterpriseScope, row: Record<string, unknown> | undefined) {
    if (!row) return null
    const value = parseDecisionServiceQualityBindingState(row.document)
    if (
      value.organizationId !== scope.organizationId ||
      value.dataMode !== scope.dataMode ||
      value.id !== row.id ||
      value.bindingRevisionId !== row.binding_revision_id ||
      value.revisionNo !== row.revision_no ||
      value.parentRevisionId !== row.parent_revision_id ||
      value.state !== row.state ||
      value.payloadHash !== row.payload_hash ||
      value.createdBy !== row.created_by ||
      value.createdAt !== new Date(row.created_at as string | Date).toISOString()
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return value
  }
  async getById(scope: EnterpriseScope, id: string) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(id)
    const result = await this.database.execute(
      sql`select * from enterprise_service_quality_bindings where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and id=${id}::uuid`,
    )
    return this.binding(scope, result.rows[0])
  }
  async findFixed(scope: EnterpriseScope, lookup: DecisionServiceQualityBindingLookup) {
    assertEnterpriseScope(scope)
    for (const id of [
      lookup.serviceRevisionId,
      lookup.definitionRevisionId,
      lookup.requirementRevisionId,
    ])
      assertEnterpriseUuid(id)
    const result = await this.database.execute(
      sql`select * from enterprise_service_quality_bindings where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and service_revision_id=${lookup.serviceRevisionId}::uuid and definition_revision_id=${lookup.definitionRevisionId}::uuid and requirement_revision_id=${lookup.requirementRevisionId}::uuid and definition_key=${lookup.definitionKey}`,
    )
    return this.binding(scope, result.rows[0])
  }
  async currentState(scope: EnterpriseScope, bindingRevisionId: string) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(bindingRevisionId)
    const result = await this.database.execute(
      sql`select * from enterprise_service_quality_binding_states where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and binding_revision_id=${bindingRevisionId}::uuid order by revision_no desc limit 1`,
    )
    return this.state(scope, result.rows[0])
  }
  async insert(raw: Parameters<DecisionServiceQualityBindingRepository['insert']>[0]) {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
    const value = parseDecisionServiceQualityBinding(raw)
    try {
      await this.database.execute(
        sql`insert into enterprise_service_quality_bindings(id,organization_id,data_mode,service_id,service_revision_id,definition_revision_id,requirement_revision_id,definition_key,payload_hash,document,created_by,created_at) values(${value.id}::uuid,${value.organizationId}::uuid,${value.dataMode},${value.serviceId}::uuid,${value.serviceRevisionId}::uuid,${value.definitionRevisionId}::uuid,${value.requirementRevisionId}::uuid,${value.definitionKey},${value.payloadHash},${JSON.stringify(value)}::jsonb,${value.createdBy}::uuid,${new Date(value.createdAt)})`,
      )
    } catch (error) {
      if (classifyDatabaseError(error).kind === 'unique_violation')
        throw new PlatformError('REVISION_CONFLICT')
      throw error
    }
  }
  async appendState(
    raw: Parameters<DecisionServiceQualityBindingRepository['appendState']>[0],
    expectedStateRevisionId: string | null,
    expectedGeneration: number,
  ) {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
    const value = parseDecisionServiceQualityBindingState(raw)
    await this.database.execute(
      sql`select id from enterprise_service_quality_bindings where organization_id=${value.organizationId}::uuid and data_mode=${value.dataMode} and id=${value.bindingRevisionId}::uuid for update`,
    )
    const current = await this.currentState(value, value.bindingRevisionId)
    if (
      (current?.id ?? null) !== expectedStateRevisionId ||
      (current?.revisionNo ?? 0) !== expectedGeneration ||
      value.parentRevisionId !== expectedStateRevisionId ||
      value.revisionNo !== expectedGeneration + 1 ||
      current?.state === 'withdrawn'
    )
      return false
    try {
      await this.database.execute(
        sql`insert into enterprise_service_quality_binding_states(id,organization_id,data_mode,binding_revision_id,revision_no,parent_revision_id,state,payload_hash,document,created_by,created_at) values(${value.id}::uuid,${value.organizationId}::uuid,${value.dataMode},${value.bindingRevisionId}::uuid,${value.revisionNo},${value.parentRevisionId}::uuid,${value.state},${value.payloadHash},${JSON.stringify(value)}::jsonb,${value.createdBy}::uuid,${new Date(value.createdAt)})`,
      )
    } catch (error) {
      if (classifyDatabaseError(error).kind === 'unique_violation')
        throw new PlatformError('STALE_REVISION')
      throw error
    }
    return true
  }
}
