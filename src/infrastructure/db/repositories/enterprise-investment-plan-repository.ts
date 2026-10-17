import 'server-only'
import { sql } from 'drizzle-orm'
import { Decimal } from '@/domain/value-objects/decimal'
import { assertSameEvidenceContext } from '@/domain/enterprise/evidence-source'
import type { EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { InvestmentPlanRepository } from '@/application/enterprise/ports/investment-plan-repository'
import type { EnterpriseEvidenceRepository } from '@/application/enterprise/ports/evidence-repository'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { assertSameEnterpriseScope } from '@/domain/enterprise/context'
import type { BusinessService } from '@/domain/enterprise/business-service'
import {
  capitalPlanRevisionSchema,
  contractConsumptionRevisionSchema,
} from '@/infrastructure/persistence/enterprise-investment-plan-schema'
import { investmentJson } from '@/infrastructure/persistence/enterprise-investment-schema'
import type { PlatformDatabase } from './platform-database'
import {
  insertInvestmentIdentity,
  readInvestmentIdentity,
  parseInvestmentRevision,
  requireInvestmentWrite,
  lockInvestmentHead,
  moveInvestmentHead,
  sameInvestmentId,
} from './investment-repository-support'
import { DrizzleEnterpriseCommercialContractRepository } from './enterprise-commercial-contract-repository'
import { readOwnedPlanningEvidence } from './owned-planning-evidence'
import type { EnterpriseSourceUse } from '@/domain/enterprise/source-rights'
/** 소비·자본은 불변 개정·scope FK·head CAS와 별도 사건 claim으로 보존한다. */
export class DrizzleEnterpriseInvestmentPlanRepository implements InvestmentPlanRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
    private readonly evidence?: Pick<
      EnterpriseEvidenceRepository,
      'readFixedEvidenceBinding' | 'requireCurrentRights'
    >,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}
  private async requireEvidence(
    scope: EnterpriseScope,
    refs: readonly EnterpriseEvidenceRef[],
    targetRevisionId: string,
    writing: boolean,
    ownedPlanning = false,
    uses: readonly EnterpriseSourceUse[] = writing ? ['read', 'store', 'process'] : ['read'],
  ) {
    if (
      ownedPlanning &&
      scope.dataMode === 'demo' &&
      refs.every((ref) => ref.scope === 'organization' && ref.dataType === 'user_assumption')
    ) {
      if (!this.evidence) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      await readOwnedPlanningEvidence(this.database, this.evidence, scope, refs, uses, this.now())
      return
    }
    for (const ref of refs) {
      if (ref.scope === 'public') continue
      assertSameEnterpriseScope(scope, ref)
      if (!this.evidence) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const context = { scope: 'organization' as const, ...scope }
      const binding = await this.evidence.readFixedEvidenceBinding(
        context,
        ref.revisionId,
        ref.applicabilityRevisionId,
        targetRevisionId,
      )
      if (
        !binding ||
        binding.evidence.provenance.sourceKind !== ref.dataType ||
        !sameInvestmentId(binding.applicability.target.revisionId, targetRevisionId)
      )
        throw new PlatformError('VALIDATION_FAILED')
      for (const value of [
        binding.source,
        binding.evidence,
        binding.capture,
        binding.applicability,
      ])
        assertSameEvidenceContext(context, value.context)
      await this.evidence.requireCurrentRights(context, binding.source.id, uses, this.now())
    }
  }
  insertCapitalPlan(identity: BusinessService) {
    requireInvestmentWrite(this.writable)
    return insertInvestmentIdentity(this.database, 'enterprise_capital_plans', identity)
  }
  async insertConsumption(identity: BusinessService, contractRevisionId: string) {
    requireInvestmentWrite(this.writable)
    const contract = await new DrizzleEnterpriseCommercialContractRepository(
      this.database,
      this.writable,
      this.evidence,
      this.now,
    ).getRevision(identity, contractRevisionId)
    if (!contract) throw new PlatformError('NOT_FOUND')
    if (
      identity.currentRevisionId !== null ||
      identity.generation !== 0 ||
      identity.archivedAt !== null
    )
      throw new PlatformError('VALIDATION_FAILED')
    await this.database.execute(
      sql`insert into enterprise_contract_consumptions(id,organization_id,data_mode,current_revision_id,generation,created_at,updated_at,created_by,archived_at,contract_revision_id) values (${identity.id},${identity.organizationId},${identity.dataMode},null,0,${new Date(identity.createdAt)},${new Date(identity.updatedAt)},${identity.createdBy},null,${contractRevisionId})`,
    )
  }
  getCapitalPlan(scope: EnterpriseScope, id: string) {
    return readInvestmentIdentity(this.database, 'enterprise_capital_plans', scope, id)
  }
  getConsumption(scope: EnterpriseScope, id: string) {
    return readInvestmentIdentity(this.database, 'enterprise_contract_consumptions', scope, id)
  }
  getCapitalRevision(scope: EnterpriseScope, id: string) {
    return this.readCapitalRevision(scope, id, ['read'])
  }
  getCapitalRevisionForProcessing(scope: EnterpriseScope, id: string) {
    return this.readCapitalRevision(scope, id, ['read', 'process', 'internal_report'])
  }
  private async readCapitalRevision(
    scope: EnterpriseScope,
    id: string,
    uses: readonly EnterpriseSourceUse[],
  ) {
    const row = (
      await this.database.execute(
        sql`select * from enterprise_capital_plan_revisions where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
      )
    ).rows[0]
    if (!row) return null
    const value = parseInvestmentRevision(row, capitalPlanRevisionSchema)
    await this.requireEvidence(
      scope,
      [
        ...value.plan.evidence,
        ...value.payments.flatMap((event) => event.evidence),
        ...(value.quotedSale?.quotationEvidence ?? []),
      ],
      value.id,
      false,
      value.plan.confidence === 'hypothesis',
      uses,
    )
    return value
  }
  async getConsumptionRevision(scope: EnterpriseScope, id: string) {
    const row = (
      await this.database.execute(
        sql`select * from enterprise_contract_consumption_revisions where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
      )
    ).rows[0]
    if (!row) return null
    const value = parseInvestmentRevision(row, contractConsumptionRevisionSchema)
    if (!sameInvestmentId(row.contract_revision_id, value.consumption.contractRevision.revisionId))
      throw new PlatformError('INTEGRITY_VIOLATION')
    await this.requireEvidence(
      scope,
      value.consumption.events.flatMap((event) => event.evidence),
      value.consumption.contractRevision.revisionId,
      false,
    )
    return value
  }
  async saveCapitalRevision(
    scope: EnterpriseScope,
    input: Parameters<InvestmentPlanRepository['saveCapitalRevision']>[1],
  ) {
    requireInvestmentWrite(this.writable)
    const revision = capitalPlanRevisionSchema.parse(input.revision)
    assertSameEnterpriseScope(scope, revision)
    await this.requireEvidence(
      scope,
      [
        ...revision.plan.evidence,
        ...revision.payments.flatMap((event) => event.evidence),
        ...(revision.quotedSale?.quotationEvidence ?? []),
      ],
      revision.id,
      true,
      revision.plan.confidence === 'hypothesis',
    )
    if (revision.plan.confidence === 'confirmed')
      throw new PlatformError(
        'UNSUPPORTED_SCHEMA_VERSION',
        '실제 구매·회계 정책 확인은 연결 보류 상태입니다.',
      )
    if (
      !(await lockInvestmentHead(
        this.database,
        'enterprise_capital_plans',
        scope,
        revision,
        input.expectedRevisionId,
        input.expectedGeneration,
      ))
    )
      return false
    await this.database.execute(
      sql`insert into enterprise_capital_plan_revisions(id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,created_at,created_by,payload) values (${revision.id},${scope.organizationId},${scope.dataMode},${revision.entityId},${revision.revisionNo},${revision.parentRevisionId},1,${revision.payloadHash},${new Date(revision.createdAt)},${revision.createdBy},${JSON.stringify(investmentJson(revision))}::jsonb)`,
    )
    await moveInvestmentHead(this.database, 'enterprise_capital_plans', scope, revision)
    return true
  }
  async saveConsumptionRevision(
    scope: EnterpriseScope,
    input: Parameters<InvestmentPlanRepository['saveConsumptionRevision']>[1],
  ) {
    requireInvestmentWrite(this.writable)
    const revision = contractConsumptionRevisionSchema.parse(input.revision)
    assertSameEnterpriseScope(scope, revision)
    const contracts = new DrizzleEnterpriseCommercialContractRepository(
      this.database,
      this.writable,
      this.evidence,
      this.now,
    )
    const contract = await contracts.getRevision(
      scope,
      revision.consumption.contractRevision.revisionId,
    )
    const source = (
      await this.database.execute(
        sql`select contract_revision_id from enterprise_contract_consumptions where id=${revision.entityId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} for update`,
      )
    ).rows[0]
    if (
      !contract ||
      !source ||
      !sameInvestmentId(source.contract_revision_id, contract.id) ||
      !sameInvestmentId(contract.entityId, revision.consumption.contractRevision.entityId) ||
      Date.parse(revision.consumption.period.start) < Date.parse(contract.effectivePeriod.start) ||
      Date.parse(revision.consumption.period.end) > Date.parse(contract.effectivePeriod.end)
    )
      throw new PlatformError('VALIDATION_FAILED')
    if (revision.parentRevisionId) {
      const previous = await this.getConsumptionRevision(scope, revision.parentRevisionId)
      if (!previous) throw new PlatformError('NOT_FOUND')
      const a = previous.consumption,
        b = revision.consumption
      const corrected = a.period.start === b.period.start && a.period.end === b.period.end
      if (
        a.unit !== b.unit ||
        a.sku !== b.sku ||
        a.region !== b.region ||
        a.period.timeZone !== b.period.timeZone ||
        (corrected
          ? !Decimal.parse(a.opening).equals(Decimal.parse(b.opening))
          : Date.parse(a.period.end) !== Date.parse(b.period.start) ||
            !Decimal.parse(a.closing).equals(Decimal.parse(b.opening)))
      )
        throw new PlatformError('VALIDATION_FAILED')
    }
    if (
      !(await lockInvestmentHead(
        this.database,
        'enterprise_contract_consumptions',
        scope,
        revision,
        input.expectedRevisionId,
        input.expectedGeneration,
      ))
    )
      return false
    await contracts.requireCurrentEvidence(scope, contract.id)
    await this.requireEvidence(
      scope,
      revision.consumption.events.flatMap((event) => event.evidence),
      contract.id,
      true,
    )
    for (const event of revision.consumption.events) {
      const claim = (
        await this.database.execute(
          sql`select consumption_entity_id from enterprise_contract_consumption_event_claims where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and contract_revision_id=${contract.id} and event_id=${event.id}`,
        )
      ).rows[0]
      if (claim && !sameInvestmentId(claim.consumption_entity_id, revision.entityId))
        throw new PlatformError(
          'VALIDATION_FAILED',
          '같은 사용 배치는 다른 원장에 다시 차감할 수 없습니다.',
        )
      if (claim) {
        const periods = (
          await this.database.execute(
            sql`select distinct payload->'consumption'->'period' as period from enterprise_contract_consumption_revisions r where r.entity_id=${revision.entityId} and r.organization_id=${scope.organizationId} and r.data_mode=${scope.dataMode} and exists(select 1 from jsonb_array_elements(r.payload->'consumption'->'events') event where event->>'id'=${event.id})`,
          )
        ).rows
        if (
          periods.some((row) => {
            const period = row.period as { start: string; end: string; timeZone: string }
            return (
              Date.parse(period.start) !== Date.parse(revision.consumption.period.start) ||
              Date.parse(period.end) !== Date.parse(revision.consumption.period.end) ||
              period.timeZone !== revision.consumption.period.timeZone
            )
          })
        )
          throw new PlatformError(
            'VALIDATION_FAILED',
            '이미 차감한 배치는 다른 기간에 다시 차감할 수 없습니다.',
          )
      }
    }
    for (const event of revision.consumption.events) {
      await this.database.execute(
        sql`insert into enterprise_contract_consumption_event_claims(organization_id,data_mode,contract_revision_id,event_id,consumption_entity_id) values (${scope.organizationId},${scope.dataMode},${contract.id},${event.id},${revision.entityId}) on conflict do nothing`,
      )
      const claimed = (
        await this.database.execute(
          sql`select consumption_entity_id from enterprise_contract_consumption_event_claims where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and contract_revision_id=${contract.id} and event_id=${event.id}`,
        )
      ).rows[0]
      if (!claimed || !sameInvestmentId(claimed.consumption_entity_id, revision.entityId))
        throw new PlatformError(
          'VALIDATION_FAILED',
          '같은 사용 배치는 다른 원장에 다시 차감할 수 없습니다.',
        )
    }
    await this.database.execute(
      sql`insert into enterprise_contract_consumption_revisions(id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,created_at,created_by,payload,contract_revision_id) values (${revision.id},${scope.organizationId},${scope.dataMode},${revision.entityId},${revision.revisionNo},${revision.parentRevisionId},1,${revision.payloadHash},${new Date(revision.createdAt)},${revision.createdBy},${JSON.stringify(revision)}::jsonb,${contract.id})`,
    )
    await moveInvestmentHead(this.database, 'enterprise_contract_consumptions', scope, revision)
    return true
  }
}
