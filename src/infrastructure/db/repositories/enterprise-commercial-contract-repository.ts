import {
  parseContractRecognitionPolicy,
  requireContractRecognitionMatch,
} from '@/infrastructure/persistence/contract-recognition-policy-schema'
import 'server-only'
import { sql } from 'drizzle-orm'
import { PlatformError } from '@/application/platform/platform-errors'
import type { CommercialContractRepository } from '@/application/enterprise/ports/commercial-contract-repository'
import type { EnterpriseEvidenceRepository } from '@/application/enterprise/ports/evidence-repository'
import {
  enterpriseEvidenceScopeKey,
  assertSameEvidenceContext,
} from '@/domain/enterprise/evidence-source'
import type { BusinessService } from '@/domain/enterprise/business-service'
import { assertSameEnterpriseScope, type EnterpriseScope } from '@/domain/enterprise/context'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import {
  commercialContractRevisionSchema,
  investmentJson,
} from '@/infrastructure/persistence/enterprise-investment-schema'
import type { PlatformDatabase } from './platform-database'
import { DrizzleEnterpriseEvidenceRepository } from './enterprise-evidence-repository'
import { readOwnedPlanningEvidence } from './owned-planning-evidence'
import {
  assertInvestmentRows,
  insertInvestmentIdentity,
  investmentIso,
  lockInvestmentHead,
  moveInvestmentHead,
  parseInvestmentRevision,
  readInvestmentIdentity,
  requireInvestmentWrite,
} from './investment-repository-support'

/** 민감 원문과 권리·적용 판단의 실제 reader를 연결할 때만 체결 근거를 채택합니다. */
export class DrizzleEnterpriseCommercialContractRepository implements CommercialContractRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
    private readonly executedEvidence?: Pick<
      EnterpriseEvidenceRepository,
      'readFixedEvidenceBinding' | 'requireCurrentRights'
    >,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}
  async insert(identity: BusinessService) {
    requireInvestmentWrite(this.writable)
    await insertInvestmentIdentity(this.database, 'enterprise_commercial_contracts', identity)
  }
  getById(scope: EnterpriseScope, id: string) {
    return readInvestmentIdentity(this.database, 'enterprise_commercial_contracts', scope, id)
  }
  private async evidence(value: CommercialContractRevision, writing: boolean) {
    // 과거 고정 자료는 읽기 그대로 유지하고 새 견적 채택에만 조직 근거를 요구합니다.
    if (
      writing &&
      value.status === 'quote' &&
      !value.evidence.some(
        (ref) =>
          ref.scope === 'organization' &&
          ref.dataType === 'commercial_contract' &&
          ref.organizationId.toLowerCase() === value.organizationId.toLowerCase() &&
          ref.dataMode === value.dataMode,
      )
    )
      throw new PlatformError(
        'VALIDATION_FAILED',
        '견적은 같은 조직의 고정 계약 근거가 필요합니다.',
      )
    if (value.recognitionPolicyRevisionId !== null) {
      const policy = (
        await this.database.execute(
          sql`select payload from enterprise_contract_recognition_policy_revisions where organization_id=${value.organizationId} and data_mode=${value.dataMode} and id=${value.recognitionPolicyRevisionId}`,
        )
      ).rows[0]
      if (!policy) throw new PlatformError('INTEGRITY_VIOLATION')
      requireContractRecognitionMatch(parseContractRecognitionPolicy(policy.payload), value)
    }
    if (value.publicPriceReleaseId !== null) {
      const release = await this.database.execute(
        sql`select scope,organization_id from reference_releases where id=${value.publicPriceReleaseId}`,
      )
      if (
        !release.rows[0] ||
        release.rows[0].scope !== 'public' ||
        release.rows[0].organization_id !== null
      )
        throw new PlatformError('VALIDATION_FAILED')
    }
    // 자체 작성한 계획은 견적·체결 근거로 승격하지 않고 보존 원문과 업무 적용을 확인합니다.
    if (
      value.status === 'hypothesis' &&
      value.dataMode === 'demo' &&
      value.evidence.every(
        (ref) => ref.scope === 'organization' && ref.dataType === 'user_assumption',
      )
    ) {
      const reader =
        this.executedEvidence ??
        new DrizzleEnterpriseEvidenceRepository(this.database, this.writable)
      return readOwnedPlanningEvidence(
        this.database,
        reader,
        value,
        value.evidence,
        writing ? ['read', 'store', 'process'] : [],
        this.now(),
      )
    }
    if (
      value.status === 'executed' ||
      value.evidence.some(
        (ref) => ref.scope === 'organization' && ref.dataType === 'commercial_contract',
      )
    ) {
      const reader =
        this.executedEvidence ??
        new DrizzleEnterpriseEvidenceRepository(this.database, this.writable)
      const context = {
        scope: 'organization' as const,
        organizationId: value.organizationId,
        dataMode: value.dataMode,
      }
      const references = []
      for (const ref of value.evidence.filter((ref) => ref.scope === 'organization')) {
        const binding = await reader.readFixedEvidenceBinding(
          context,
          ref.revisionId,
          ref.applicabilityRevisionId,
          value.id,
        )
        if (
          !binding ||
          binding.applicability.target.type !== 'commercial_contract' ||
          binding.applicability.target.entityId.toLowerCase() !== value.entityId.toLowerCase() ||
          binding.applicability.target.revisionId.toLowerCase() !== value.id.toLowerCase() ||
          binding.applicability.evidenceRevisionId.toLowerCase() !== ref.revisionId.toLowerCase() ||
          binding.evidence.provenance.sourceKind !== ref.dataType
        )
          throw new PlatformError('VALIDATION_FAILED')
        assertSameEvidenceContext(context, binding.source.context)
        assertSameEvidenceContext(context, binding.evidence.context)
        assertSameEvidenceContext(context, binding.capture.context)
        assertSameEvidenceContext(context, binding.applicability.context)
        if (
          value.status === 'executed' &&
          (value.dataMode !== 'customer' ||
            binding.source.sourceKind !== 'commercial_contract' ||
            binding.evidence.provenance.syntheticDependency ||
            binding.evidence.completeness !== 'complete' ||
            binding.capture.capture.mode !== 'stored' ||
            binding.capture.storage.kind !== 'native' ||
            binding.applicability.status !== 'exact' ||
            binding.applicability.reviewedAs !== 'executed_customer_contract')
        )
          throw new PlatformError('VALIDATION_FAILED')
        if (writing)
          await reader.requireCurrentRights(
            context,
            binding.source.id,
            ['read', 'store', 'process'],
            this.now(),
          )
        references.push({
          scopeKey: enterpriseEvidenceScopeKey(context),
          evidenceRevisionId: ref.revisionId,
          applicabilityId: ref.applicabilityRevisionId,
        })
      }
      if (references.length === 0) throw new PlatformError('VALIDATION_FAILED')
      return references
    }
    if (value.evidence.some((ref) => ref.scope === 'organization'))
      throw new PlatformError(
        'UNSUPPORTED_SCHEMA_VERSION',
        '조직 원문의 실제 증거 개정을 확인해야 합니다.',
      )
    return []
  }
  async requireCurrentEvidence(scope: EnterpriseScope, id: string) {
    const contract = await this.getRevision(scope, id)
    if (!contract) throw new PlatformError('NOT_FOUND')
    await this.evidence(contract, true)
  }
  async getRevision(
    scope: EnterpriseScope,
    id: string,
  ): Promise<CommercialContractRevision | null> {
    const rows = await this.database.execute(
      sql`select * from enterprise_commercial_contract_revisions where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const row = rows.rows[0]
    if (!row) return null
    const value = parseInvestmentRevision(row, commercialContractRevisionSchema)
    if (
      row.currency !== value.currency ||
      row.status !== value.status ||
      row.public_price_release_id !== value.publicPriceReleaseId ||
      Date.parse(investmentIso(row.period_start)) !== Date.parse(value.effectivePeriod.start) ||
      Date.parse(investmentIso(row.period_end)) !== Date.parse(value.effectivePeriod.end) ||
      row.time_zone !== value.effectivePeriod.timeZone
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const refs = await this.evidence(value, false)
    const evidence = await this.database.execute(
      sql`select scope_key,evidence_revision_id,applicability_id from enterprise_commercial_source_refs where contract_revision_id=${id} order by evidence_revision_id,applicability_id`,
    )
    assertInvestmentRows(
      evidence.rows,
      refs
        .map((ref) => ({
          scope_key: ref.scopeKey,
          evidence_revision_id: ref.evidenceRevisionId,
          applicability_id: ref.applicabilityId,
        }))
        .toSorted(
          (a, b) =>
            a.evidence_revision_id.localeCompare(b.evidence_revision_id) ||
            a.applicability_id.localeCompare(b.applicability_id),
        ),
    )
    const cash = await this.database.execute(
      sql`select id,at,amount,currency,kind,payment_status,confidence from enterprise_commercial_cash_events where contract_revision_id=${id} order by id`,
    )
    assertInvestmentRows(
      cash.rows.map((event) => ({ ...event, at: investmentIso(event.at) })),
      value.paymentEvents
        .map((event) => ({
          id: event.id,
          at: new Date(event.at).toISOString(),
          amount: event.amount.amount.toString(),
          currency: event.amount.currency,
          kind: event.kind,
          payment_status: event.paymentStatus,
          confidence: event.confidence,
        }))
        .toSorted((a, b) => a.id.localeCompare(b.id)),
    )
    return value
  }
  async saveRevision(
    scope: EnterpriseScope,
    input: Parameters<CommercialContractRepository['saveRevision']>[1],
  ): Promise<boolean> {
    requireInvestmentWrite(this.writable)
    const value = commercialContractRevisionSchema.parse(input.revision)
    assertSameEnterpriseScope(scope, value)
    const evidence = await this.evidence(value, true)
    if (
      !(await lockInvestmentHead(
        this.database,
        'enterprise_commercial_contracts',
        scope,
        value,
        input.expectedRevisionId,
        input.expectedGeneration,
      ))
    )
      return false
    await this.database.execute(
      sql`insert into enterprise_commercial_contract_revisions (id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,created_at,created_by,period_start,period_end,time_zone,currency,status,public_price_release_id,payload) values (${value.id},${scope.organizationId},${scope.dataMode},${value.entityId},${value.revisionNo},${value.parentRevisionId},1,${value.payloadHash},${new Date(value.createdAt)},${value.createdBy},${new Date(value.effectivePeriod.start)},${new Date(value.effectivePeriod.end)},${value.effectivePeriod.timeZone},${value.currency},${value.status},${value.publicPriceReleaseId},${JSON.stringify(investmentJson(value))}::jsonb)`,
    )
    for (const ref of evidence)
      await this.database.execute(
        sql`insert into enterprise_commercial_source_refs (organization_id,data_mode,scope_key,contract_revision_id,evidence_revision_id,applicability_id) values (${scope.organizationId},${scope.dataMode},${ref.scopeKey},${value.id},${ref.evidenceRevisionId},${ref.applicabilityId})`,
      )
    for (const event of value.paymentEvents)
      await this.database.execute(
        sql`insert into enterprise_commercial_cash_events (organization_id,data_mode,contract_revision_id,id,at,amount,currency,kind,payment_status,confidence) values (${scope.organizationId},${scope.dataMode},${value.id},${event.id},${new Date(event.at)},${event.amount.amount.toString()},${value.currency},${event.kind},${event.paymentStatus},${event.confidence})`,
      )
    await moveInvestmentHead(this.database, 'enterprise_commercial_contracts', scope, value)
    return true
  }
}
