import 'server-only'
import { sql } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ResourcePoolRepository } from '@/application/enterprise/ports/resource-pool-repository'
import type { ResourceAllocationRepository } from '@/application/enterprise/ports/resource-allocation-repository'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import {
  assertEnterpriseEvidenceRef,
  assertSameEnterpriseScope,
  parseEnterpriseDecimal,
} from '@/domain/enterprise/context'
import type { BusinessService } from '@/domain/enterprise/business-service'
import {
  summarizeResourceUsage,
  type ResourcePoolRevision,
  type ResourceUsageRevision,
} from '@/domain/enterprise/resource-pool'
import type { ResourceUsageSource } from '@/domain/enterprise/resource-usage-source'
import {
  evaluateResourceAllocation,
  type ResourceAllocationRevision,
} from '@/domain/enterprise/resource-allocation-revision'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  decimalRational,
  addRational,
  rational,
  type Rational,
} from '@/domain/enterprise/discount-factor'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import {
  investmentJson,
  resourcePoolRevisionSchema,
  resourceUsageRevisionSchema,
  resourceUsageSourceSchema,
  resourceAllocationRevisionSchema,
} from '@/infrastructure/persistence/enterprise-investment-schema'
import { DrizzleBusinessServiceRepository } from './business-service-repository'
import { DrizzleEnterpriseMeasurementRepository } from './enterprise-measurement-repository'
import { DrizzleEnterpriseCommercialContractRepository } from './enterprise-commercial-contract-repository'
import type { PlatformDatabase } from './platform-database'
import {
  assertInvestmentRows,
  insertInvestmentIdentity,
  investmentDigest,
  investmentIso,
  lockInvestmentHead,
  moveInvestmentHead,
  parseInvestmentRevision,
  readInvestmentIdentity,
  requireInvestmentWrite,
  sameInvestmentId,
} from './investment-repository-support'

export class DrizzleEnterpriseResourceRepository
  implements ResourcePoolRepository, ResourceAllocationRepository
{
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
  ) {}
  async insert(identity: BusinessService) {
    requireInvestmentWrite(this.writable)
    await insertInvestmentIdentity(this.database, 'enterprise_resource_pools', identity)
  }
  getById(scope: EnterpriseScope, id: string) {
    return readInvestmentIdentity(this.database, 'enterprise_resource_pools', scope, id)
  }
  async getRevision(scope: EnterpriseScope, id: string): Promise<ResourcePoolRevision | null> {
    const rows = await this.database.execute(
      sql`select * from enterprise_resource_pool_revisions where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const row = rows.rows[0]
    if (!row) return null
    const value = parseInvestmentRevision(row, resourcePoolRevisionSchema)
    if (
      row.currency !== value.currency ||
      row.lifecycle !== value.lifecycle ||
      row.unit !== value.unit ||
      row.population_id !== value.populationId ||
      row.capacity !== (value.capacity?.value ?? null) ||
      Date.parse(investmentIso(row.period_start)) !== Date.parse(value.period.start) ||
      Date.parse(investmentIso(row.period_end)) !== Date.parse(value.period.end) ||
      row.time_zone !== value.period.timeZone
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const costs = await this.database.execute(
      sql`select id,economic_event_id,recognition_basis,source_line_key,cost_status,amount,currency,inclusion,included_in_economic_event_id from enterprise_resource_cost_lines where pool_revision_id=${id} order by id`,
    )
    assertInvestmentRows(
      costs.rows,
      value.costLines
        .map((line) => ({
          id: line.id,
          economic_event_id: line.economicEventId,
          recognition_basis: line.recognitionBasis,
          source_line_key: line.sourceLineKey,
          cost_status: line.cost.status,
          amount:
            line.cost.status === 'calculated'
              ? line.cost.value.amount.toString()
              : line.cost.status === 'unknown'
                ? (line.cost.knownPartial?.amount.toString() ?? null)
                : null,
          currency: value.currency,
          inclusion: line.inclusion,
          included_in_economic_event_id: line.includedInEconomicEventId,
        }))
        .toSorted((a, b) => a.id.localeCompare(b.id)),
    )
    return value
  }
  async saveRevision(
    scope: EnterpriseScope,
    input: Parameters<ResourcePoolRepository['saveRevision']>[1],
  ): Promise<boolean> {
    requireInvestmentWrite(this.writable)
    const value = resourcePoolRevisionSchema.parse(input.revision)
    assertSameEnterpriseScope(scope, value)
    const included = new Set(
      value.costLines
        .filter((line) => line.inclusion === 'included')
        .map((line) => `${line.recognitionBasis}:${line.economicEventId.toLowerCase()}`),
    )
    if (
      new Set(value.costLines.map((line) => line.id.toLowerCase())).size !==
        value.costLines.length ||
      new Set(
        value.costLines.map(
          (line) => `${line.recognitionBasis}:${line.economicEventId.toLowerCase()}`,
        ),
      ).size !== value.costLines.length ||
      value.costLines.some(
        (line) =>
          line.inclusion === 'included' &&
          line.includedInEconomicEventId !== null &&
          included.has(`${line.recognitionBasis}:${line.includedInEconomicEventId.toLowerCase()}`),
      )
    )
      throw new PlatformError('VALIDATION_FAILED')
    if (
      !(await lockInvestmentHead(
        this.database,
        'enterprise_resource_pools',
        scope,
        value,
        input.expectedRevisionId,
        input.expectedGeneration,
      ))
    )
      return false
    await this.database.execute(
      sql`insert into enterprise_resource_pool_revisions (id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,created_at,created_by,period_start,period_end,time_zone,currency,lifecycle,unit,population_id,capacity,payload) values (${value.id},${scope.organizationId},${scope.dataMode},${value.entityId},${value.revisionNo},${value.parentRevisionId},1,${value.payloadHash},${new Date(value.createdAt)},${value.createdBy},${new Date(value.period.start)},${new Date(value.period.end)},${value.period.timeZone},${value.currency},${value.lifecycle},${value.unit},${value.populationId},${value.capacity?.value ?? null},${JSON.stringify(investmentJson(value))}::jsonb)`,
    )
    for (const line of value.costLines)
      await this.database.execute(
        sql`insert into enterprise_resource_cost_lines (organization_id,data_mode,pool_revision_id,id,economic_event_id,recognition_basis,source_line_key,cost_status,amount,currency,inclusion,included_in_economic_event_id) values (${scope.organizationId},${scope.dataMode},${value.id},${line.id},${line.economicEventId},${line.recognitionBasis},${line.sourceLineKey},${line.cost.status},${line.cost.status === 'calculated' ? line.cost.value.amount.toString() : line.cost.status === 'unknown' ? (line.cost.knownPartial?.amount.toString() ?? null) : null},${value.currency},${line.inclusion},${line.includedInEconomicEventId})`,
      )
    await moveInvestmentHead(this.database, 'enterprise_resource_pools', scope, value)
    return true
  }
  private async validateSource(value: ResourceUsageSource) {
    const pool = await this.getRevision(value, value.poolRevisionId)
    const service = await new DrizzleBusinessServiceRepository(this.database).getRevision(
      value,
      value.serviceRevisionId,
    )
    if (!pool || !service || !sameInvestmentId(service.entityId, value.serviceId))
      throw new PlatformError('NOT_FOUND')
    summarizeResourceUsage(pool, [
      {
        ...value,
        id: '11111111-1111-4111-8111-000000000001',
        entityId: '11111111-1111-4111-8111-000000000002',
        revisionNo: 1,
        parentRevisionId: null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdAt: service.createdAt,
        createdBy: service.createdBy,
        sourceUsageId: value.id,
      },
    ])
    for (const evidence of value.evidence) assertEnterpriseEvidenceRef(evidence, value)
    if (
      value.evidence.some((evidence) => evidence.dataType === 'synthetic_fixture') &&
      !value.syntheticDependency
    )
      throw new PlatformError('VALIDATION_FAILED')
    if (value.kind !== 'actual') {
      if (
        value.measurementDatasetRevisionId !== null ||
        value.datumBasis !== 'assumed' ||
        value.completeness !== 'complete' ||
        (value.dataMode === 'demo' && !value.syntheticDependency)
      )
        throw new PlatformError('VALIDATION_FAILED')
      return
    }
    if (value.measurementDatasetRevisionId === null) {
      if (
        value.dataMode === 'demo' &&
        value.datumBasis === 'assumed' &&
        value.syntheticDependency &&
        value.completeness === 'complete' &&
        value.evidence.some((evidence) => evidence.dataType === 'synthetic_fixture')
      )
        return
      throw new PlatformError('VALIDATION_FAILED')
    }
    const dataset = await new DrizzleEnterpriseMeasurementRepository(
      this.database,
    ).getDatasetRevision(value, value.measurementDatasetRevisionId)
    if (
      !dataset ||
      !sameInvestmentId(dataset.serviceId, value.serviceId) ||
      dataset.measurementKind !== 'labor' ||
      dataset.unit !== value.quantity.unit ||
      dataset.populationId !== value.quantity.populationId ||
      !sameEnterprisePeriod(dataset.period, value.quantity.period) ||
      dataset.datumBasis !== value.datumBasis ||
      dataset.completeness.kind !== value.completeness ||
      dataset.provenance.syntheticDependency !== value.syntheticDependency
    )
      throw new PlatformError('VALIDATION_FAILED')
    let amount = Decimal.ZERO
    for (const record of dataset.records) {
      if (
        record.kind !== 'labor' ||
        record.value.status !== 'known' ||
        record.value.unit !== dataset.unit ||
        !sameInvestmentId(record.serviceId, value.serviceId)
      )
        throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      amount = amount.plus(parseEnterpriseDecimal(record.value.quantity))
    }
    if (!amount.equals(parseEnterpriseDecimal(value.quantity.value)))
      throw new PlatformError('VALIDATION_FAILED')
  }
  async registerUsageSource(source: ResourceUsageSource) {
    requireInvestmentWrite(this.writable)
    const value = resourceUsageSourceSchema.parse(source)
    await this.validateSource(value)
    await this.database.execute(
      sql`insert into enterprise_resource_usage_sources (id,organization_id,data_mode,pool_revision_id,service_id,service_revision_id,kind,measurement_dataset_revision_id,payload_hash,payload) values (${value.id},${value.organizationId},${value.dataMode},${value.poolRevisionId},${value.serviceId},${value.serviceRevisionId},${value.kind},${value.measurementDatasetRevisionId},${investmentDigest(value)},${JSON.stringify(value)}::jsonb)`,
    )
  }
  async getUsageSource(scope: EnterpriseScope, id: string): Promise<ResourceUsageSource | null> {
    const rows = await this.database.execute(
      sql`select * from enterprise_resource_usage_sources where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const row = rows.rows[0]
    if (!row) return null
    const value = resourceUsageSourceSchema.parse(row.payload)
    if (
      !sameInvestmentId(row.id, value.id) ||
      row.data_mode !== value.dataMode ||
      !sameInvestmentId(row.organization_id, value.organizationId) ||
      !sameInvestmentId(row.pool_revision_id, value.poolRevisionId) ||
      !sameInvestmentId(row.service_id, value.serviceId) ||
      !sameInvestmentId(row.service_revision_id, value.serviceRevisionId) ||
      row.kind !== value.kind ||
      !sameInvestmentId(row.measurement_dataset_revision_id, value.measurementDatasetRevisionId) ||
      row.payload_hash !== investmentDigest(value)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await this.validateSource(value)
    return value
  }
  async saveUsageRevision(scope: EnterpriseScope, revision: ResourceUsageRevision) {
    requireInvestmentWrite(this.writable)
    const value = resourceUsageRevisionSchema.parse(revision)
    assertSameEnterpriseScope(scope, value)
    const source = await this.getUsageSource(scope, value.sourceUsageId)
    if (!source) throw new PlatformError('NOT_FOUND')
    if (
      !sameInvestmentId(source.poolRevisionId, value.poolRevisionId) ||
      !sameInvestmentId(source.serviceRevisionId, value.serviceRevisionId) ||
      source.kind !== value.kind ||
      canonicalJson(source.quantity) !== canonicalJson(value.quantity)
    )
      throw new PlatformError('VALIDATION_FAILED')
    if (
      value.kind === 'actual' &&
      !(
        source.dataMode === 'demo' &&
        source.datumBasis === 'assumed' &&
        source.syntheticDependency &&
        source.completeness === 'complete'
      ) &&
      (source.datumBasis !== 'observed' ||
        source.completeness !== 'complete' ||
        source.syntheticDependency)
    )
      throw new PlatformError(
        'UNSUPPORTED_SCHEMA_VERSION',
        '일부·가정·합성 수입을 완전 실사용으로 채택할 수 없습니다.',
      )
    if (
      value.revisionNo === 1 &&
      !(await readInvestmentIdentity(
        this.database,
        'enterprise_resource_usage_identities',
        scope,
        value.entityId,
      ))
    )
      await insertInvestmentIdentity(this.database, 'enterprise_resource_usage_identities', {
        ...scope,
        id: value.entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt: value.createdAt,
        updatedAt: value.createdAt,
        createdBy: value.createdBy,
        archivedAt: null,
      })
    if (
      !(await lockInvestmentHead(
        this.database,
        'enterprise_resource_usage_identities',
        scope,
        value,
        value.parentRevisionId,
        value.revisionNo - 1,
      ))
    )
      throw new PlatformError('STALE_REVISION')
    await this.database.execute(
      sql`insert into enterprise_resource_usage_revisions (id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,created_at,created_by,pool_revision_id,service_revision_id,source_usage_id,kind,payload) values (${value.id},${scope.organizationId},${scope.dataMode},${value.entityId},${value.revisionNo},${value.parentRevisionId},1,${value.payloadHash},${new Date(value.createdAt)},${value.createdBy},${value.poolRevisionId},${value.serviceRevisionId},${value.sourceUsageId},${value.kind},${JSON.stringify(value)}::jsonb)`,
    )
    await this.database.execute(
      sql`insert into enterprise_resource_usage_source_refs (organization_id,data_mode,usage_revision_id,source_usage_id) values (${scope.organizationId},${scope.dataMode},${value.id},${value.sourceUsageId})`,
    )
    await moveInvestmentHead(this.database, 'enterprise_resource_usage_identities', scope, value)
  }
  async getUsageRevision(
    scope: EnterpriseScope,
    id: string,
  ): Promise<ResourceUsageRevision | null> {
    const rows = await this.database.execute(
      sql`select * from enterprise_resource_usage_revisions where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const row = rows.rows[0]
    if (!row) return null
    const value = parseInvestmentRevision(row, resourceUsageRevisionSchema)
    const source = await this.getUsageSource(scope, value.sourceUsageId)
    if (
      !source ||
      !sameInvestmentId(row.pool_revision_id, value.poolRevisionId) ||
      !sameInvestmentId(row.service_revision_id, value.serviceRevisionId) ||
      !sameInvestmentId(row.source_usage_id, value.sourceUsageId) ||
      row.kind !== value.kind ||
      canonicalJson(source.quantity) !== canonicalJson(value.quantity)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const refs = await this.database.execute(
      sql`select source_usage_id from enterprise_resource_usage_source_refs where usage_revision_id=${id}`,
    )
    assertInvestmentRows(refs.rows, [{ source_usage_id: value.sourceUsageId }])
    return value
  }
  async insertAllocation(
    identity: BusinessService,
    source: { poolRevisionId: string; sourceCostLineId: string },
  ) {
    requireInvestmentWrite(this.writable)
    const pool = await this.getRevision(identity, source.poolRevisionId)
    if (!pool || !pool.costLines.some((line) => sameInvestmentId(line.id, source.sourceCostLineId)))
      throw new PlatformError('NOT_FOUND')
    await insertInvestmentIdentity(this.database, 'enterprise_resource_allocations', identity)
    await this.database.execute(
      sql`insert into enterprise_resource_allocation_sources (organization_id,data_mode,allocation_id,pool_revision_id,source_cost_line_id) values (${identity.organizationId},${identity.dataMode},${identity.id},${source.poolRevisionId},${source.sourceCostLineId})`,
    )
  }
  private allocationRows(value: ResourceAllocationRevision, pool: ResourcePoolRevision) {
    const computed = evaluateResourceAllocation(value, pool)
    const weights = value.recipients.map((recipient) => ({
      ...recipient,
      ratio: decimalRational(parseEnterpriseDecimal(recipient.weight)),
    }))
    const sum = weights.reduce((total, row) => addRational(total, row.ratio), rational(0n))
    const total = decimalRational(computed.total.amount)
    const multiply = (ratio: Rational) =>
      rational(total.numerator * ratio.numerator, total.denominator * ratio.denominator)
    const shares = weights.map((recipient) => ({
      recipient,
      share:
        value.policy.kind === 'fixed_ratio'
          ? recipient.ratio
          : sum.numerator === 0n
            ? rational(0n)
            : rational(
                recipient.ratio.numerator * sum.denominator,
                recipient.ratio.denominator * sum.numerator,
              ),
    }))
    const allocated = shares.reduce((total, row) => addRational(total, row.share), rational(0n))
    const unroundedUnallocated = multiply(
      rational(allocated.denominator - allocated.numerator, allocated.denominator),
    )
    return {
      computed,
      unroundedUnallocated,
      recipients: shares
        .map(({ recipient, share }) => {
          const amount = multiply(share)
          return {
            service_revision_id: recipient.serviceRevisionId,
            weight: recipient.weight,
            amount: computed.allocations
              .find((row) => sameInvestmentId(row.id, recipient.serviceRevisionId))!
              .amount.amount.toString(),
            unrounded_numerator: amount.numerator.toString(),
            unrounded_denominator: amount.denominator.toString(),
          }
        })
        .toSorted((a, b) => a.service_revision_id.localeCompare(b.service_revision_id)),
    }
  }
  async saveAllocationRevision(
    scope: EnterpriseScope,
    input: Parameters<ResourceAllocationRepository['saveAllocationRevision']>[1],
  ): Promise<boolean> {
    requireInvestmentWrite(this.writable)
    const value = resourceAllocationRevisionSchema.parse(input.revision)
    assertSameEnterpriseScope(scope, value)
    const pool = await this.getRevision(scope, value.poolRevisionId)
    if (!pool) throw new PlatformError('NOT_FOUND')
    const source = await this.database.execute(
      sql`select pool_revision_id,source_cost_line_id from enterprise_resource_allocation_sources where allocation_id=${value.entityId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    assertInvestmentRows(source.rows, [
      { pool_revision_id: value.poolRevisionId, source_cost_line_id: value.sourceCostLineId },
    ])
    const calculated = this.allocationRows(value, pool)
    const recipients = []
    for (const recipient of calculated.recipients) {
      const service = await new DrizzleBusinessServiceRepository(this.database).getRevision(
        scope,
        recipient.service_revision_id,
      )
      if (
        !service ||
        Date.parse(pool.period.start) < Date.parse(service.effectivePeriod.start) ||
        Date.parse(pool.period.end) > Date.parse(service.effectivePeriod.end)
      )
        throw new PlatformError('VALIDATION_FAILED')
      recipients.push({ ...recipient, service_id: service.entityId })
    }
    if (
      !(await lockInvestmentHead(
        this.database,
        'enterprise_resource_allocations',
        scope,
        value,
        input.expectedRevisionId,
        input.expectedGeneration,
      ))
    )
      return false
    await this.database.execute(
      sql`insert into enterprise_resource_allocation_revisions (id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,created_at,created_by,pool_revision_id,source_cost_line_id,total_amount,unallocated_amount,currency,unrounded_unallocated_numerator,unrounded_unallocated_denominator,payload) values (${value.id},${scope.organizationId},${scope.dataMode},${value.entityId},${value.revisionNo},${value.parentRevisionId},1,${value.payloadHash},${new Date(value.createdAt)},${value.createdBy},${value.poolRevisionId},${value.sourceCostLineId},${calculated.computed.total.amount.toString()},${calculated.computed.unallocated.amount.toString()},${pool.currency},${calculated.unroundedUnallocated.numerator.toString()},${calculated.unroundedUnallocated.denominator.toString()},${JSON.stringify(value)}::jsonb)`,
    )
    for (const row of recipients)
      await this.database.execute(
        sql`insert into enterprise_resource_allocation_recipients (organization_id,data_mode,allocation_revision_id,service_id,service_revision_id,weight,amount,unrounded_numerator,unrounded_denominator) values (${scope.organizationId},${scope.dataMode},${value.id},${row.service_id},${row.service_revision_id},${row.weight},${row.amount},${row.unrounded_numerator},${row.unrounded_denominator})`,
      )
    await moveInvestmentHead(this.database, 'enterprise_resource_allocations', scope, value)
    return true
  }
  async getAllocationRevision(
    scope: EnterpriseScope,
    id: string,
  ): Promise<ResourceAllocationRevision | null> {
    const rows = await this.database.execute(
      sql`select * from enterprise_resource_allocation_revisions where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const row = rows.rows[0]
    if (!row) return null
    const value = parseInvestmentRevision(row, resourceAllocationRevisionSchema)
    const pool = await this.getRevision(scope, value.poolRevisionId)
    if (!pool) throw new PlatformError('INTEGRITY_VIOLATION')
    const calculated = this.allocationRows(value, pool)
    if (
      !sameInvestmentId(row.pool_revision_id, value.poolRevisionId) ||
      !sameInvestmentId(row.source_cost_line_id, value.sourceCostLineId) ||
      row.total_amount !== calculated.computed.total.amount.toString() ||
      row.unallocated_amount !== calculated.computed.unallocated.amount.toString() ||
      row.currency !== pool.currency ||
      row.unrounded_unallocated_numerator !==
        calculated.unroundedUnallocated.numerator.toString() ||
      row.unrounded_unallocated_denominator !==
        calculated.unroundedUnallocated.denominator.toString()
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const refs = await this.database.execute(
      sql`select service_revision_id,weight,amount,unrounded_numerator,unrounded_denominator from enterprise_resource_allocation_recipients where allocation_revision_id=${id} order by service_revision_id`,
    )
    assertInvestmentRows(refs.rows, calculated.recipients)
    for (const recipient of calculated.recipients)
      if (
        !(await new DrizzleBusinessServiceRepository(this.database).getRevision(
          scope,
          recipient.service_revision_id,
        ))
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
    return value
  }
  getContractRevision(scope: EnterpriseScope, id: string) {
    return new DrizzleEnterpriseCommercialContractRepository(
      this.database,
      this.writable,
    ).getRevision(scope, id)
  }
  async saveContractRevision(
    scope: EnterpriseScope,
    revision: Parameters<ResourcePoolRepository['saveContractRevision']>[1],
  ) {
    const contracts = new DrizzleEnterpriseCommercialContractRepository(
      this.database,
      this.writable,
    )
    if (revision.revisionNo === 1 && !(await contracts.getById(scope, revision.entityId)))
      await contracts.insert({
        ...scope,
        id: revision.entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt: revision.createdAt,
        updatedAt: revision.createdAt,
        createdBy: revision.createdBy,
        archivedAt: null,
      })
    if (
      !(await contracts.saveRevision(scope, {
        revision,
        expectedRevisionId: revision.parentRevisionId,
        expectedGeneration: revision.revisionNo - 1,
      }))
    )
      throw new PlatformError('STALE_REVISION')
  }
}
