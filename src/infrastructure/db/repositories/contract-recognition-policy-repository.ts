import 'server-only'
import { sql } from 'drizzle-orm'
import type { ContractRecognitionPolicyRepository } from '@/application/enterprise/ports/contract-recognition-policy-repository'
import type { ContractTransitionRecognitionRevision } from '@/domain/enterprise/contract-transition-timeline'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  parseContractRecognitionPolicy,
  requireContractRecognitionMatch,
} from '@/infrastructure/persistence/contract-recognition-policy-schema'
import { commercialContractRevisionSchema } from '@/infrastructure/persistence/enterprise-investment-schema'
import { parseInvestmentRevision } from './investment-repository-support'
import type { PlatformDatabase } from './platform-database'

export class DrizzleContractRecognitionPolicyRepository implements ContractRecognitionPolicyRepository {
  constructor(
    private readonly db: PlatformDatabase,
    private readonly writable = false,
  ) {}
  async getRevision(scope: EnterpriseScope, id: string) {
    const row = (
      await this.db.execute(
        sql`select * from enterprise_contract_recognition_policy_revisions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${id}`,
      )
    ).rows[0]
    if (!row) return null
    const p = parseContractRecognitionPolicy(row.payload)
    if (
      p.id !== row.id ||
      p.organizationId !== row.organization_id ||
      p.dataMode !== row.data_mode ||
      p.entityId !== row.entity_id ||
      p.revisionNo !== row.revision_no ||
      p.parentRevisionId !== row.parent_revision_id ||
      p.schemaVersion !== row.schema_version ||
      p.payloadHash !== row.payload_hash ||
      p.createdBy !== row.created_by ||
      p.createdAt !== new Date(row.created_at as Date).toISOString() ||
      p.contractRevision.entityId !== row.contract_entity_id ||
      p.contractRevision.revisionId !== row.contract_revision_id
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const target = (
      await this.db.execute(
        sql`select * from enterprise_commercial_contract_revisions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${p.contractRevision.revisionId}`,
      )
    ).rows[0]
    if (!target) throw new PlatformError('INTEGRITY_VIOLATION')
    const contract = parseInvestmentRevision(target, commercialContractRevisionSchema)
    requireContractRecognitionMatch(p, contract)
    return p
  }
  async insert(
    policy: ContractTransitionRecognitionRevision,
    contract: CommercialContractRevision,
  ) {
    if (!this.writable) throw new PlatformError('INTEGRITY_VIOLATION')
    const p = parseContractRecognitionPolicy(policy)
    const owner = (
      await this.db.execute(
        sql`select current_revision_id,generation,archived_at from enterprise_commercial_contracts where organization_id=${contract.organizationId} and data_mode=${contract.dataMode} and id=${contract.entityId} for update`,
      )
    ).rows[0]
    if (
      !owner ||
      owner.archived_at !== null ||
      owner.current_revision_id !== contract.parentRevisionId ||
      Number(owner.generation) + 1 !== contract.revisionNo
    )
      throw new PlatformError('REVISION_CONFLICT')
    requireContractRecognitionMatch(p, contract)
    await this.db.execute(
      sql`insert into enterprise_contract_recognition_policy_revisions(id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_at,created_by,contract_entity_id,contract_revision_id) values(${p.id},${p.organizationId},${p.dataMode},${p.entityId},${p.revisionNo},${p.parentRevisionId},${p.schemaVersion},${p.payloadHash},${JSON.stringify(p)}::jsonb,${p.createdAt},${p.createdBy},${p.contractRevision.entityId},${p.contractRevision.revisionId})`,
    )
  }
}
