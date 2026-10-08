import 'server-only'
import { sql } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  SupportChargeRepository,
  SupportChargePolicyIdentity,
} from '@/application/tca/ports/support-charge-repository'
import { projectSupportCharge } from '@/application/tca/project-support-charge'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  SupportChargeCalculation,
  SupportChargePolicyRevision,
} from '@/domain/tca/support-charge-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import {
  parseSupportChargePolicyRevision,
  parseSupportChargeCalculation,
  serializeSupportChargeCalculation,
} from '@/infrastructure/persistence/support-charge-revision-schema'
import { costLineRevisionSchema } from '@/infrastructure/persistence/tca-ledger-schema'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { DrizzleCostLedgerStore } from './tca-ledger-store'
import type { PlatformDatabase } from './platform-database'
const hasher = new Sha256Hasher()
const same = (a: unknown, b: unknown) => String(a).toLowerCase() === String(b).toLowerCase()
const iso = (value: unknown) => new Date(value as string | Date).toISOString()
export class DrizzleSupportChargeRepository implements SupportChargeRepository {
  private readonly visiting = new Set<string>()
  constructor(
    private readonly db: PlatformDatabase,
    private readonly writable = false,
  ) {}
  private write() {
    if (!this.writable) throw new Error('지원료 쓰기는 같은 쓰기 transaction에만 허용합니다.')
  }
  private metadata(
    row: Record<string, unknown>,
    value: SupportChargeCalculation | SupportChargePolicyRevision,
  ) {
    if (
      !same(row.id, value.id) ||
      !same(row.organization_id, value.organizationId) ||
      row.data_mode !== value.dataMode ||
      !same(row.entity_id, value.entityId) ||
      row.revision_no !== value.revisionNo ||
      row.schema_version !== value.schemaVersion ||
      (row.parent_revision_id === null
        ? value.parentRevisionId !== null
        : !same(row.parent_revision_id, value.parentRevisionId)) ||
      row.payload_hash !== value.payloadHash ||
      canonicalJson(row.payload) !==
        canonicalJson('result' in value ? serializeSupportChargeCalculation(value) : value) ||
      !same(row.created_by, value.createdBy) ||
      Date.parse(iso(row.created_at)) !== Date.parse(value.createdAt)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  async getPolicy(
    scope: EnterpriseScope,
    entityId: string,
  ): Promise<SupportChargePolicyIdentity | null> {
    const row = (
      await this.db.execute(
        sql`select * from tca_support_charge_policies where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${entityId}`,
      )
    ).rows[0]
    if (!row) return null
    const value: SupportChargePolicyIdentity = {
      ...scope,
      id: String(row.id),
      currentRevisionId: row.current_revision_id === null ? null : String(row.current_revision_id),
      generation: Number(row.generation),
      createdAt: iso(row.created_at),
      updatedAt: iso(row.updated_at),
      createdBy: String(row.created_by),
    }
    if (value.currentRevisionId !== null) {
      const head = await this.getPolicyRevision(scope, value.currentRevisionId)
      if (
        !head ||
        head.entityId !== value.id ||
        head.revisionNo !== value.generation ||
        Date.parse(head.createdAt) !== Date.parse(value.updatedAt)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
    } else if (value.generation !== 0) throw new PlatformError('INTEGRITY_VIOLATION')
    return value
  }
  async getPolicyRevision(
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<SupportChargePolicyRevision | null> {
    const row = (
      await this.db.execute(
        sql`select * from tca_support_charge_policy_revisions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${revisionId}`,
      )
    ).rows[0]
    if (!row) return null
    const value = parseSupportChargePolicyRevision(row.payload)
    this.metadata(row, value)
    if (!same(row.boundary_revision_id, value.boundaryRevisionId))
      throw new PlatformError('INTEGRITY_VIOLATION')
    const boundary = await new DrizzleCostLedgerStore(this.db).getBoundaryRevision(
      scope,
      value.boundaryRevisionId,
    )
    if (
      !boundary ||
      value.policy.currency !== boundary.reportingCurrency ||
      Date.parse(value.createdAt) < Date.parse(boundary.createdAt)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return value
  }
  async insertPolicy(value: SupportChargePolicyIdentity): Promise<void> {
    this.write()
    if (
      value.generation !== 0 ||
      value.currentRevisionId !== null ||
      value.createdAt !== value.updatedAt
    )
      throw new PlatformError('VALIDATION_FAILED')
    await this.db
      .execute(sql`insert into tca_support_charge_policies(id,organization_id,data_mode,current_revision_id,generation,created_at,updated_at,created_by)
      values(${value.id},${value.organizationId},${value.dataMode},null,0,${new Date(value.createdAt)},${new Date(value.updatedAt)},${value.createdBy})`)
  }
  async savePolicyRevision(input: {
    readonly revision: SupportChargePolicyRevision
    readonly expectedRevisionId: string | null
    readonly expectedGeneration: number
  }): Promise<boolean> {
    this.write()
    const value = parseSupportChargePolicyRevision(input.revision)
    const owner = await this.getPolicy(value, value.entityId)
    if (
      !owner ||
      owner.currentRevisionId !== input.expectedRevisionId ||
      owner.generation !== input.expectedGeneration
    )
      return false
    if (
      value.parentRevisionId !== input.expectedRevisionId ||
      value.revisionNo !== input.expectedGeneration + 1
    )
      throw new PlatformError('VALIDATION_FAILED')
    const boundary = await new DrizzleCostLedgerStore(this.db).getBoundaryRevision(
      value,
      value.boundaryRevisionId,
    )
    if (
      !boundary ||
      boundary.reportingCurrency !== value.policy.currency ||
      Date.parse(value.createdAt) < Date.parse(boundary.createdAt)
    )
      throw new PlatformError('VALIDATION_FAILED')
    await this.db
      .execute(sql`insert into tca_support_charge_policy_revisions(id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_by,created_at,boundary_revision_id)
      values(${value.id},${value.organizationId},${value.dataMode},${value.entityId},${value.revisionNo},${value.parentRevisionId},${value.schemaVersion},${value.payloadHash},${JSON.stringify(value)}::jsonb,${value.createdBy},${new Date(value.createdAt)},${value.boundaryRevisionId})`)
    const rows = await this.db
      .execute(sql`update tca_support_charge_policies set current_revision_id=${value.id},generation=${value.revisionNo},updated_at=${new Date(value.createdAt)}
      where organization_id=${value.organizationId} and data_mode=${value.dataMode} and id=${value.entityId} and generation=${input.expectedGeneration} and current_revision_id is not distinct from ${input.expectedRevisionId}::uuid returning id`)
    if (rows.rows.length !== 1) throw new PlatformError('STALE_REVISION')
    return true
  }
  private async verify(value: SupportChargeCalculation, output: CostLineRevision) {
    const ledgers = new DrizzleCostLedgerStore(this.db, false, this)
    const boundary = await ledgers.getBoundaryRevision(value, value.boundary.id)
    const ledger = await ledgers.getLedgerRevision(value, value.sourceLedger.id)
    const policy = await this.getPolicyRevision(value, value.policy.id)
    if (
      !boundary ||
      !ledger ||
      !policy ||
      boundary.payloadHash !== value.boundary.hash ||
      ledger.payloadHash !== value.sourceLedger.hash ||
      policy.payloadHash !== value.policy.hash ||
      output.id !== value.outputLine.id ||
      output.payloadHash !== value.outputLine.hash ||
      Date.parse(value.createdAt) <
        Math.max(
          Date.parse(boundary.createdAt),
          Date.parse(ledger.createdAt),
          Date.parse(policy.createdAt),
        )
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const dependencies: SupportChargeCalculation[] = []
    for (const ref of value.dependencyCalculations) {
      const dependency = await this.getCalculation(value, ref.id)
      if (!dependency || dependency.payloadHash !== ref.hash)
        throw new PlatformError('INTEGRITY_VIOLATION')
      dependencies.push(dependency)
    }
    const actual = await projectSupportCharge(
      {
        boundary,
        ledger,
        policy,
        baseLineRevisionIds: value.baseLines.map((ref) => ref.id),
        dependencies,
        metadata: {
          calculationId: value.id,
          lineId: output.id,
          entityId: output.entityId,
          economicEventId: output.economicEventId,
          createdAt: value.createdAt,
          createdBy: value.createdBy,
          cashDate: output.cashDate,
        },
      },
      hasher,
    )
    if (
      canonicalJson(serializeSupportChargeCalculation(actual.calculation)) !==
        canonicalJson(serializeSupportChargeCalculation(value)) ||
      canonicalJson(actual.line) !== canonicalJson(output)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  async insertCalculation(
    input: SupportChargeCalculation,
    output: CostLineRevision,
  ): Promise<void> {
    this.write()
    const value = parseSupportChargeCalculation(serializeSupportChargeCalculation(input))
    await this.verify(value, output)
    await this.db
      .execute(sql`insert into tca_support_charge_calculations(id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_by,created_at,boundary_revision_id,source_ledger_revision_id,policy_revision_id,output_line_revision_id)
      values(${value.id},${value.organizationId},${value.dataMode},${value.entityId},1,null,1,${value.payloadHash},${JSON.stringify(serializeSupportChargeCalculation(value))}::jsonb,${value.createdBy},${new Date(value.createdAt)},${value.boundary.id},${value.sourceLedger.id},${value.policy.id},${value.outputLine.id})`)
    for (const [position, ref] of value.baseLines.entries())
      await this.db
        .execute(sql`insert into tca_support_charge_base_lines(organization_id,data_mode,calculation_id,boundary_revision_id,position,line_revision_id,line_hash)
      values(${value.organizationId},${value.dataMode},${value.id},${value.boundary.id},${position},${ref.id},${ref.hash})`)
    for (const [position, ref] of value.dependencyCalculations.entries())
      await this.db
        .execute(sql`insert into tca_support_charge_dependencies(organization_id,data_mode,calculation_id,boundary_revision_id,position,dependency_calculation_id,dependency_hash)
      values(${value.organizationId},${value.dataMode},${value.id},${value.boundary.id},${position},${ref.id},${ref.hash})`)
  }
  async getCalculation(
    scope: EnterpriseScope,
    calculationId: string,
  ): Promise<SupportChargeCalculation | null> {
    const key = scope.organizationId + ':' + scope.dataMode + ':' + calculationId
    if (this.visiting.has(key)) throw new PlatformError('INTEGRITY_VIOLATION')
    this.visiting.add(key)
    try {
      const row = (
        await this.db.execute(
          sql`select * from tca_support_charge_calculations where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${calculationId}`,
        )
      ).rows[0]
      if (!row) return null
      const value = parseSupportChargeCalculation(row.payload)
      this.metadata(row, value)
      if (
        !same(row.boundary_revision_id, value.boundary.id) ||
        !same(row.source_ledger_revision_id, value.sourceLedger.id) ||
        !same(row.policy_revision_id, value.policy.id) ||
        !same(row.output_line_revision_id, value.outputLine.id)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const line = (
        await this.db.execute(
          sql`select payload from tca_cost_line_revisions where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and id=${value.outputLine.id}`,
        )
      ).rows[0]
      if (!line) throw new PlatformError('INTEGRITY_VIOLATION')
      const output = costLineRevisionSchema.parse(line.payload)
      for (const [table, column, refs] of [
        ['tca_support_charge_base_lines', 'line_revision_id', value.baseLines],
        [
          'tca_support_charge_dependencies',
          'dependency_calculation_id',
          value.dependencyCalculations,
        ],
      ] as const) {
        const rows = (
          await this.db.execute(
            sql`select * from ${sql.identifier(table)} where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and calculation_id=${value.id} order by position`,
          )
        ).rows
        if (
          rows.length !== refs.length ||
          rows.some(
            (r, index) =>
              r.position !== index ||
              !same(r[column], refs[index]!.id) ||
              r[column === 'line_revision_id' ? 'line_hash' : 'dependency_hash'] !==
                refs[index]!.hash ||
              !same(r.boundary_revision_id, value.boundary.id),
          )
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
      }
      await this.verify(value, output)
      return value
    } finally {
      this.visiting.delete(key)
    }
  }
  async findByOutputLine(
    scope: EnterpriseScope,
    lineRevisionId: string,
  ): Promise<SupportChargeCalculation | null> {
    const row = (
      await this.db.execute(
        sql`select id from tca_support_charge_calculations where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and output_line_revision_id=${lineRevisionId}`,
      )
    ).rows[0]
    return row ? this.getCalculation(scope, String(row.id)) : null
  }
}
