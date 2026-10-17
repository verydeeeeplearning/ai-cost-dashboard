import { enterpriseApplicabilityRevisionSchema } from '@/infrastructure/persistence/enterprise-evidence-schema'
import { DrizzleEnterpriseEvidenceRepository } from './enterprise-evidence-repository'
import { enterpriseEvidenceScopeKey } from '@/domain/enterprise/evidence-source'
import 'server-only'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  PortfolioBudgetLinkRepository,
  PortfolioBudgetLinkReadRow,
  CurrentProjectBaselineOption,
} from '@/application/enterprise/ports/portfolio-budget-link-repository'
import type { ProjectBaselineMappingRepository } from '@/application/enterprise/ports/project-baseline-mapping-repository'
import type { EnterpriseEvidenceRepository } from '@/application/enterprise/ports/evidence-repository'
import type { BusinessService } from '@/domain/enterprise/business-service'
import {
  assertEnterpriseEvidenceRef,
  assertSameEnterpriseScope,
  type EnterpriseScope,
  type EnterpriseEvidenceRef,
} from '@/domain/enterprise/context'
import type { ProjectBaselineMappingRevision } from '@/domain/enterprise/project-baseline-mapping'
import {
  assertBudgetCommitmentLink,
  summarizeBudgetCommitments,
  type BudgetCommitmentLink,
  type FixedProjectBaselineRef,
  type AllocationCashPayment,
} from '@/domain/enterprise/budget-commitment-link'
import type { PortfolioAuthorizationRecord } from '@/domain/enterprise/portfolio-authorization'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  budgetCommitmentLinkSchema,
  investmentJson,
  projectBaselineMappingRevisionSchema,
} from '@/infrastructure/persistence/enterprise-investment-schema'
import { DrizzleEnterprisePortfolioRepository } from './enterprise-portfolio-repository'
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
  requireInvestmentWrite,
  sameInvestmentId,
} from './investment-repository-support'

const snapshotSchema = z.strictObject({
  calculationCurrency: z.string(),
  periods: z
    .array(z.strictObject({ periodId: z.string().min(1), label: z.string(), amount: z.string() }))
    .min(1),
  cumulative: z.string(),
  display: z.strictObject({
    currency: z.string(),
    exchangeRate: z.string().nullable(),
    exchangeRateAsOf: z.string().nullable(),
    userInput: z.boolean(),
    periods: z.array(z.strictObject({ periodId: z.string(), amount: z.string() })),
    cumulative: z.string(),
  }),
  calculationKey: z.string(),
  engineVersion: z.string(),
  catalogReleaseId: z.string(),
  resultHash: z.string().regex(/^[a-f0-9]{64}$/),
})
export class DrizzleEnterpriseBudgetLinkRepository
  implements PortfolioBudgetLinkRepository, ProjectBaselineMappingRepository
{
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
    private readonly evidence?: Pick<
      EnterpriseEvidenceRepository,
      'readFixedEvidenceBinding' | 'requireCurrentRights'
    >,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}
  private portfolios() {
    return new DrizzleEnterprisePortfolioRepository(this.database, this.writable)
  }
  private async baselineRow(scope: EnterpriseScope, id: string) {
    const rows = await this.database.execute(
      sql`select * from budget_baselines where id=${id} and organization_id=${scope.organizationId}`,
    )
    const row = rows.rows[0]
    if (!row) return null
    const snapshot = snapshotSchema.safeParse(row.snapshot)
    if (!snapshot.success) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    if (
      new Set(snapshot.data.periods.map((period) => period.periodId)).size !==
      snapshot.data.periods.length
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const sum = snapshot.data.periods.reduce(
      (total, period) => total.plus(Decimal.parse(period.amount)),
      Decimal.ZERO,
    )
    if (!sum.equals(Decimal.parse(snapshot.data.cumulative)))
      throw new PlatformError('INTEGRITY_VIOLATION')
    return { row, snapshot: snapshot.data }
  }
  private async mappingAmount(value: ProjectBaselineMappingRevision) {
    const baseline = await this.baselineRow(value, value.baselineId)
    if (!baseline || !sameInvestmentId(baseline.row.project_id, value.projectId))
      throw new PlatformError('NOT_FOUND')
    if (investmentDigest(baseline.snapshot) !== value.sourceSnapshotHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    const selected = value.selectedPeriodIds.map((id) =>
      baseline.snapshot.periods.find((period) => period.periodId === id),
    )
    if (selected.some((period) => period === undefined))
      throw new PlatformError('VALIDATION_FAILED')
    const amount = Money.of(
      selected.reduce((total, period) => total.plus(Decimal.parse(period!.amount)), Decimal.ZERO),
      baseline.snapshot.calculationCurrency,
    )
    if (
      amount.isNegative() ||
      amount.amount.compare(Decimal.parse(baseline.snapshot.cumulative)) > 0
    )
      throw new PlatformError('VALIDATION_FAILED')
    return { amount, baseline }
  }
  async insertMapping(
    identity: BusinessService,
    source: { baselineId: string; projectId: string },
  ) {
    requireInvestmentWrite(this.writable)
    const baseline = await this.baselineRow(identity, source.baselineId)
    if (!baseline || !sameInvestmentId(baseline.row.project_id, source.projectId))
      throw new PlatformError('NOT_FOUND')
    await insertInvestmentIdentity(this.database, 'enterprise_baseline_mappings', identity)
    await this.database.execute(
      sql`insert into enterprise_baseline_mapping_sources (organization_id,data_mode,mapping_id,baseline_id,project_id) values (${identity.organizationId},${identity.dataMode},${identity.id},${source.baselineId},${source.projectId})`,
    )
  }
  async saveMappingRevision(
    scope: EnterpriseScope,
    input: Parameters<ProjectBaselineMappingRepository['saveMappingRevision']>[1],
  ): Promise<boolean> {
    requireInvestmentWrite(this.writable)
    const value = projectBaselineMappingRevisionSchema.parse(input.revision)
    assertSameEnterpriseScope(scope, value)
    const source = await this.database.execute(
      sql`select baseline_id,project_id from enterprise_baseline_mapping_sources where mapping_id=${value.entityId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    assertInvestmentRows(source.rows, [
      { baseline_id: value.baselineId, project_id: value.projectId },
    ])
    const { amount, baseline } = await this.mappingAmount(value)
    if (baseline.row.status !== 'approved') throw new PlatformError('STALE_REVISION')
    for (const ref of value.evidence) {
      assertEnterpriseEvidenceRef(ref, value)
      if (ref.dataType !== 'user_assumption')
        throw new PlatformError(
          'UNSUPPORTED_SCHEMA_VERSION',
          '기간 해석은 명시한 고정 검토 가정이며 원본 체결 근거로 승격하지 않습니다.',
        )
      if (ref.scope === 'organization') {
        const binding = await this.mappingEvidenceBinding(scope, ref)
        await (
          this.evidence ?? new DrizzleEnterpriseEvidenceRepository(this.database, false)
        ).requireCurrentRights(
          binding.source.context,
          binding.source.id,
          ['read', 'process', 'internal_report'],
          value.createdAt,
        )
      }
    }
    const project = await this.database.execute(
      sql`select id from projects where id=${value.projectId} and organization_id=${scope.organizationId} for update`,
    )
    if (!project.rows[0]) throw new PlatformError('NOT_FOUND')
    if (
      !(await lockInvestmentHead(
        this.database,
        'enterprise_baseline_mappings',
        scope,
        value,
        input.expectedRevisionId,
        input.expectedGeneration,
      ))
    )
      return false
    await this.database.execute(
      sql`insert into enterprise_baseline_mapping_revisions (id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,created_at,created_by,baseline_id,project_id,source_snapshot_hash,period_start,period_end,time_zone,budget_basis,amount,currency,payload) values (${value.id},${scope.organizationId},${scope.dataMode},${value.entityId},${value.revisionNo},${value.parentRevisionId},1,${value.payloadHash},${new Date(value.createdAt)},${value.createdBy},${value.baselineId},${value.projectId},${value.sourceSnapshotHash},${new Date(value.period.start)},${new Date(value.period.end)},${value.period.timeZone},${value.budgetBasis},${amount.amount.toString()},${amount.currency},${JSON.stringify(value)}::jsonb)`,
    )
    await moveInvestmentHead(this.database, 'enterprise_baseline_mappings', scope, value)
    return true
  }
  async getMappingRevision(
    scope: EnterpriseScope,
    id: string,
  ): Promise<ProjectBaselineMappingRevision | null> {
    const rows = await this.database.execute(
      sql`select * from enterprise_baseline_mapping_revisions where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const row = rows.rows[0]
    if (!row) return null
    const value = parseInvestmentRevision(row, projectBaselineMappingRevisionSchema),
      { amount } = await this.mappingAmount(value)
    if (
      !sameInvestmentId(row.baseline_id, value.baselineId) ||
      !sameInvestmentId(row.project_id, value.projectId) ||
      row.source_snapshot_hash !== value.sourceSnapshotHash ||
      row.budget_basis !== value.budgetBasis ||
      row.amount !== amount.amount.toString() ||
      row.currency !== amount.currency ||
      row.time_zone !== value.period.timeZone ||
      Date.parse(investmentIso(row.period_start)) !== Date.parse(value.period.start) ||
      Date.parse(investmentIso(row.period_end)) !== Date.parse(value.period.end)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return value
  }
  private async fixedBaseline(
    scope: EnterpriseScope,
    mappingRevisionId: string,
  ): Promise<FixedProjectBaselineRef | null> {
    const mapping = await this.getMappingRevision(scope, mappingRevisionId)
    if (!mapping) return null
    const { amount, baseline } = await this.mappingAmount(mapping)
    const status = baseline.row.status
    if (status !== 'approved' && status !== 'superseded' && status !== 'withdrawn')
      throw new PlatformError('INTEGRITY_VIOLATION')
    return {
      ...scope,
      id: mapping.baselineId,
      projectId: mapping.projectId,
      status,
      amount,
      period: mapping.period,
      budgetBasis: mapping.budgetBasis,
    }
  }
  async readFixedApprovedBaseline(scope: EnterpriseScope, baselineId: string) {
    if (!(await this.baselineRow(scope, baselineId))) return null
    const rows = await this.database.execute(
      sql`select m.current_revision_id from enterprise_baseline_mapping_sources s join enterprise_baseline_mappings m on m.id=s.mapping_id and m.organization_id=s.organization_id and m.data_mode=s.data_mode where s.baseline_id=${baselineId} and s.organization_id=${scope.organizationId} and s.data_mode=${scope.dataMode}`,
    )
    if (!rows.rows[0]?.current_revision_id)
      throw new PlatformError(
        'UNSUPPORTED_SCHEMA_VERSION',
        '구형 승인 예산의 고정 기간·자료 모드·기준 매핑이 필요합니다.',
      )
    return this.fixedBaseline(scope, String(rows.rows[0].current_revision_id))
  }
  async lockCurrentApprovedBaseline(scope: EnterpriseScope, projectId: string) {
    requireInvestmentWrite(this.writable)
    const project = await this.database.execute(
      sql`select id from projects where id=${projectId} and organization_id=${scope.organizationId} and status='active' for update`,
    )
    if (!project.rows[0]) return null
    const baseline = await this.database.execute(
      sql`select id from budget_baselines where project_id=${projectId} and organization_id=${scope.organizationId} and status='approved'`,
    )
    return baseline.rows[0]
      ? this.readFixedApprovedBaseline(scope, String(baseline.rows[0].id))
      : null
  }
  async lockCurrentAuthorization(scope: EnterpriseScope, portfolioId: string) {
    requireInvestmentWrite(this.writable)
    const row = (
      await this.database.execute(
        // 같은 repeatable snapshot에서 대기한 예약도 새 합계를 읽도록 행 버전을 갱신합니다.
        // 고정 개정·generation·updated_at는 유지하며 경쟁 요청은 기존 40001 재시도를 사용합니다.
        sql`update enterprise_portfolios set current_revision_id=current_revision_id where id=${portfolioId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} returning id`,
      )
    ).rows[0]
    return row ? this.portfolios().getCurrentAuthorization(scope, portfolioId) : null
  }
  private async readLink(scope: EnterpriseScope, id: string): Promise<BudgetCommitmentLink | null> {
    const rows = await this.database.execute(
      sql`select * from enterprise_budget_links where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const row = rows.rows[0]
    if (!row) return null
    const value = budgetCommitmentLinkSchema.parse(row.payload),
      authorization = await this.portfolios().getAuthorization(scope, value.authorizationId)
    if (
      !authorization ||
      !sameInvestmentId(row.id, value.id) ||
      !sameInvestmentId(row.allocation_id, value.allocationId) ||
      !sameInvestmentId(row.authorization_id, value.authorizationId) ||
      !sameInvestmentId(row.portfolio_revision_id, value.portfolioRevisionId) ||
      !sameInvestmentId(row.supersedes_link_id, value.supersedesLinkId) ||
      row.status !== value.status ||
      row.amount !== value.amount.amount.toString() ||
      row.currency !== value.amount.currency ||
      row.budget_basis !== value.budgetBasis ||
      row.payload_hash !== investmentDigest(value) ||
      row.time_zone !== value.period.timeZone ||
      Date.parse(investmentIso(row.period_start)) !== Date.parse(value.period.start) ||
      Date.parse(investmentIso(row.period_end)) !== Date.parse(value.period.end)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    assertBudgetCommitmentLink(authorization, value)
    if (value.baseline !== null) {
      const baseline = await this.fixedBaseline(scope, String(row.baseline_mapping_revision_id))
      if (!baseline || !sameInvestmentId(row.baseline_id, value.baseline.id))
        throw new PlatformError('INTEGRITY_VIOLATION')
      assertInvestmentRows(
        investmentJson({ ...baseline, status: value.baseline.status }),
        investmentJson(value.baseline),
      )
    } else if (row.baseline_id !== null || row.baseline_mapping_revision_id !== null)
      throw new PlatformError('INTEGRITY_VIOLATION')
    return value
  }
  private async mappingEvidenceBinding(scope: EnterpriseScope, ref: EnterpriseEvidenceRef) {
    assertEnterpriseEvidenceRef(ref, scope)
    const context =
      ref.scope === 'public'
        ? { scope: 'public' as const }
        : { scope: 'organization' as const, ...scope }
    const found = await this.database.execute(
      sql`select payload from enterprise_applicability_revisions where scope_key=${enterpriseEvidenceScopeKey(context)} and id::text=lower(${ref.applicabilityRevisionId})`,
    )
    if (!found.rows[0]) throw new PlatformError('VALIDATION_REQUIRED')
    const application = enterpriseApplicabilityRevisionSchema.parse(found.rows[0].payload)
    const binding = await (
      this.evidence ?? new DrizzleEnterpriseEvidenceRepository(this.database, false)
    ).readFixedEvidenceBinding(
      context,
      ref.revisionId,
      ref.applicabilityRevisionId,
      application.target.revisionId,
    )
    if (!binding || binding.source.sourceKind !== ref.dataType)
      throw new PlatformError('VALIDATION_REQUIRED')
    return binding
  }
  async readMappingEvidenceTargets(scope: EnterpriseScope, revisionId: string) {
    const mapping = await this.getMappingRevision(scope, revisionId)
    if (!mapping) throw new PlatformError('NOT_FOUND')
    const targets: import('@/domain/enterprise/evidence-source').EnterpriseApplicabilityTarget[] =
      []
    for (const ref of mapping.evidence) {
      if (
        scope.dataMode === 'demo' &&
        ref.scope === 'public' &&
        ref.dataType === 'user_assumption' &&
        !/^[a-f0-9-]{36}$/i.test(ref.revisionId)
      )
        continue
      const binding = await this.mappingEvidenceBinding(scope, ref)
      targets.push(binding.applicability.target)
    }
    return targets
  }
  async listCurrentProjectBaselines(
    scope: EnterpriseScope,
  ): Promise<readonly CurrentProjectBaselineOption[]> {
    const rows = await this.database.execute(
      sql`select p.id project_id,p.name project_name,b.id baseline_id,m.current_revision_id mapping_revision_id from projects p join budget_baselines b on b.project_id=p.id and b.organization_id=p.organization_id and b.status='approved' left join enterprise_baseline_mapping_sources s on s.baseline_id=b.id and s.project_id=p.id and s.organization_id=p.organization_id and s.data_mode=${scope.dataMode} left join enterprise_baseline_mappings m on m.id=s.mapping_id and m.organization_id=s.organization_id and m.data_mode=s.data_mode where p.organization_id=${scope.organizationId} and p.status='active' order by p.name,p.id,b.id limit 101`,
    )
    if (rows.rows.length > 100)
      throw new PlatformError(
        'VALIDATION_FAILED',
        '승인 예산 선택 목록이 100개를 넘습니다. 조회 범위를 나누어야 합니다.',
      )
    const result: CurrentProjectBaselineOption[] = []
    for (const row of rows.rows) {
      const id = row.mapping_revision_id == null ? null : String(row.mapping_revision_id)
      result.push({
        projectId: String(row.project_id),
        projectName: String(row.project_name),
        baselineId: String(row.baseline_id),
        mapping: id ? await this.getMappingRevision(scope, id) : null,
        baseline: id ? await this.fixedBaseline(scope, id) : null,
        evidenceTargets: id ? await this.readMappingEvidenceTargets(scope, id) : [],
      })
    }
    return result
  }
  async lockCurrentAllocationLink(scope: EnterpriseScope, allocationId: string) {
    requireInvestmentWrite(this.writable)
    const row = (
      await this.database.execute(
        sql`select current_link_id from enterprise_budget_allocations where id=${allocationId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} for update`,
      )
    ).rows[0]
    return row?.current_link_id ? this.readLink(scope, String(row.current_link_id)) : null
  }
  async listAuthorizationLinks(
    scope: EnterpriseScope,
    authorizationId: string,
  ): Promise<readonly PortfolioBudgetLinkReadRow[]> {
    const rows = await this.database.execute(
      sql`select l.id,l.baseline_mapping_revision_id,a.current_link_id from enterprise_budget_links l join enterprise_budget_allocations a on a.id=l.allocation_id and a.organization_id=l.organization_id and a.data_mode=l.data_mode where l.organization_id=${scope.organizationId} and l.data_mode=${scope.dataMode} and l.authorization_id=${authorizationId} order by l.id`,
    )
    const links = []
    for (const row of rows.rows) {
      const link = await this.readLink(scope, String(row.id))
      if (!link) throw new PlatformError('INTEGRITY_VIOLATION')
      const mappingId =
        row.baseline_mapping_revision_id === null ? null : String(row.baseline_mapping_revision_id)
      const targets: PortfolioBudgetLinkReadRow['baselineMappingEvidenceTargets'][number][] = []
      if (mappingId !== null) {
        const mapping = await this.getMappingRevision(scope, mappingId)
        if (!mapping) throw new PlatformError('INTEGRITY_VIOLATION')
        for (const ref of mapping.evidence) {
          if (
            scope.dataMode === 'demo' &&
            ref.scope === 'public' &&
            ref.dataType === 'user_assumption' &&
            !/^[a-f0-9-]{36}$/i.test(ref.revisionId)
          )
            continue
          const binding = await this.mappingEvidenceBinding(scope, ref)
          targets.push({
            evidenceRevisionId: ref.revisionId,
            applicabilityRevisionId: ref.applicabilityRevisionId,
            target: binding.applicability.target,
          })
        }
      }
      links.push({
        ...link,
        status: sameInvestmentId(row.current_link_id, link.id)
          ? link.status
          : ('superseded' as const),
        baselineMappingRevisionId: mappingId,
        baselineMappingEvidenceTargets: targets,
      })
    }
    return links
  }
  private async currentLinks(scope: EnterpriseScope, portfolioId: string) {
    const rows = await this.database.execute(
      sql`select current_link_id from enterprise_budget_allocations where portfolio_id=${portfolioId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and current_link_id is not null order by id`,
    )
    const links = []
    for (const row of rows.rows) {
      const link = await this.readLink(scope, String(row.current_link_id))
      if (!link) throw new PlatformError('INTEGRITY_VIOLATION')
      links.push(link)
    }
    return links.filter((link) => link.status === 'reserved' || link.status === 'linked')
  }
  private async insertLink(
    scope: EnterpriseScope,
    authorization: PortfolioAuthorizationRecord,
    next: BudgetCommitmentLink,
    splitGroupId: string | null = null,
  ) {
    const value = budgetCommitmentLinkSchema.parse(next)
    assertBudgetCommitmentLink(authorization, value)
    const portfolio = await this.portfolios().getRevision(scope, authorization.portfolioRevisionId)
    if (!portfolio) throw new PlatformError('NOT_FOUND')
    let mappingRevisionId: string | null = null
    if (value.baseline !== null) {
      const baseline = await this.lockCurrentApprovedBaseline(scope, value.baseline.projectId)
      if (
        !baseline ||
        baseline.status !== 'approved' ||
        canonicalJson(investmentJson(baseline)) !== canonicalJson(investmentJson(value.baseline))
      )
        throw new PlatformError('STALE_REVISION')
      const row = (
        await this.database.execute(
          sql`select m.current_revision_id from enterprise_baseline_mapping_sources s join enterprise_baseline_mappings m on m.id=s.mapping_id and m.organization_id=s.organization_id and m.data_mode=s.data_mode where s.baseline_id=${baseline.id} and s.organization_id=${scope.organizationId} and s.data_mode=${scope.dataMode}`,
        )
      ).rows[0]
      mappingRevisionId = String(row!.current_revision_id)
    }
    const existing = (
      await this.database.execute(
        sql`select portfolio_id,current_link_id from enterprise_budget_allocations where id=${value.allocationId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
      )
    ).rows[0]
    if (!existing)
      await this.database.execute(
        sql`insert into enterprise_budget_allocations (id,organization_id,data_mode,portfolio_id) values (${value.allocationId},${scope.organizationId},${scope.dataMode},${portfolio.entityId})`,
      )
    else if (!sameInvestmentId(existing.portfolio_id, portfolio.entityId))
      throw new PlatformError('NOT_FOUND')
    await this.database.execute(
      sql`insert into enterprise_budget_links (id,organization_id,data_mode,allocation_id,authorization_id,portfolio_revision_id,supersedes_link_id,split_group_id,baseline_mapping_revision_id,baseline_id,period_start,period_end,time_zone,amount,currency,budget_basis,status,payload_hash,payload) values (${value.id},${scope.organizationId},${scope.dataMode},${value.allocationId},${value.authorizationId},${value.portfolioRevisionId},${value.supersedesLinkId},${splitGroupId},${mappingRevisionId},${value.baseline?.id ?? null},${new Date(value.period.start)},${new Date(value.period.end)},${value.period.timeZone},${value.amount.amount.toString()},${value.amount.currency},${value.budgetBasis},${value.status},${investmentDigest(value)},${JSON.stringify(investmentJson(value))}::jsonb)`,
    )
    await this.database.execute(
      sql`update enterprise_budget_allocations set current_link_id=${value.id} where id=${value.allocationId}`,
    )
  }
  async replaceCurrentLink(
    scope: EnterpriseScope,
    input: Parameters<PortfolioBudgetLinkRepository['replaceCurrentLink']>[1],
  ): Promise<boolean> {
    requireInvestmentWrite(this.writable)
    const authorization = await this.portfolios().getAuthorization(
      scope,
      input.expectedAuthorizationId,
    )
    if (!authorization) throw new PlatformError('NOT_FOUND')
    const portfolio = await this.portfolios().getRevision(scope, authorization.portfolioRevisionId)
    if (!portfolio) throw new PlatformError('NOT_FOUND')
    if (
      !sameInvestmentId(
        (await this.lockCurrentAuthorization(scope, portfolio.entityId))?.id ?? null,
        input.expectedAuthorizationId,
      )
    )
      return false
    const current = await this.lockCurrentAllocationLink(scope, input.next.allocationId)
    if (!sameInvestmentId(current?.id ?? null, input.expectedCurrentLinkId)) return false
    if (!sameInvestmentId(input.next.supersedesLinkId, current?.id ?? null))
      throw new PlatformError('VALIDATION_FAILED')
    if (current) {
      if (!input.superseded || !current.amount.equals(input.next.amount))
        throw new PlatformError('VALIDATION_FAILED')
      assertInvestmentRows(
        investmentJson(input.superseded),
        investmentJson({ ...current, status: 'superseded' }),
      )
    } else {
      if (input.superseded !== null) throw new PlatformError('VALIDATION_FAILED')
      const previous = await this.database.execute(
        sql`select id from enterprise_budget_links where allocation_id=${input.next.allocationId} limit 1`,
      )
      if (previous.rows[0]) throw new PlatformError('STALE_REVISION')
    }
    if (input.expectedMappingRevisionId !== undefined && input.next.baseline !== null) {
      await this.lockCurrentApprovedBaseline(scope, input.next.baseline.projectId)
      const row = (
        await this.database.execute(
          sql`select m.current_revision_id from enterprise_baseline_mapping_sources s join enterprise_baseline_mappings m on m.id=s.mapping_id and m.organization_id=s.organization_id and m.data_mode=s.data_mode where s.baseline_id=${input.next.baseline.id} and s.organization_id=${scope.organizationId} and s.data_mode=${scope.dataMode}`,
        )
      ).rows[0]
      if (!sameInvestmentId(row?.current_revision_id ?? null, input.expectedMappingRevisionId))
        throw new PlatformError('STALE_REVISION')
    }
    const links = await this.currentLinks(scope, portfolio.entityId)
    summarizeBudgetCommitments(
      authorization,
      [
        ...links.filter((link) => !sameInvestmentId(link.allocationId, input.next.allocationId)),
        input.next,
      ],
      [],
    )
    await this.insertLink(scope, authorization, input.next)
    return true
  }
  async splitCurrentAllocation(
    scope: EnterpriseScope,
    input: Parameters<PortfolioBudgetLinkRepository['splitCurrentAllocation']>[1],
  ): Promise<boolean> {
    requireInvestmentWrite(this.writable)
    const authorization = await this.portfolios().getAuthorization(
      scope,
      input.expectedAuthorizationId,
    )
    if (!authorization) throw new PlatformError('NOT_FOUND')
    const portfolio = await this.portfolios().getRevision(scope, authorization.portfolioRevisionId)
    if (!portfolio) throw new PlatformError('NOT_FOUND')
    if (
      !sameInvestmentId(
        (await this.lockCurrentAuthorization(scope, portfolio.entityId))?.id ?? null,
        authorization.id,
      )
    )
      return false
    const current = await this.lockCurrentAllocationLink(scope, input.superseded.allocationId)
    if (!current || !sameInvestmentId(current.id, input.expectedCurrentLinkId)) return false
    assertInvestmentRows(
      investmentJson(input.superseded),
      investmentJson({ ...current, status: 'superseded' }),
    )
    if (
      current.status !== 'reserved' ||
      input.next.length < 2 ||
      new Set(input.next.map((link) => link.allocationId.toLowerCase())).size !==
        input.next.length ||
      input.next.some(
        (link) =>
          sameInvestmentId(link.allocationId, current.allocationId) ||
          !sameInvestmentId(link.supersedesLinkId, current.id) ||
          !link.amount.amount.isPositive(),
      ) ||
      !input.next
        .reduce((total, link) => total.plus(link.amount), Money.zero(current.amount.currency))
        .equals(current.amount)
    )
      throw new PlatformError('VALIDATION_FAILED')
    for (const link of input.next)
      if (
        (
          await this.database.execute(
            sql`select id from enterprise_budget_allocations where id=${link.allocationId}`,
          )
        ).rows[0]
      )
        throw new PlatformError('STALE_REVISION')
    summarizeBudgetCommitments(
      authorization,
      [
        ...(await this.currentLinks(scope, portfolio.entityId)).filter(
          (link) => !sameInvestmentId(link.allocationId, current.allocationId),
        ),
        ...input.next,
      ],
      [],
    )
    const digest = investmentDigest({
        current: current.id,
        next: input.next.map((link) => link.id).sort(),
      }),
      groupId = `${digest.slice(0, 8)}-${digest.slice(8, 12)}-8${digest.slice(13, 16)}-8${digest.slice(17, 20)}-${digest.slice(20, 32)}`
    await this.database.execute(
      sql`update enterprise_budget_allocations set current_link_id=null where id=${current.allocationId}`,
    )
    for (const next of input.next) await this.insertLink(scope, authorization, next, groupId)
    return true
  }
  async appendAllocationPayment(
    scope: EnterpriseScope,
    input: { allocationId: string; contractRevisionId: string; cashEventId: string },
  ) {
    requireInvestmentWrite(this.writable)
    const link = await this.lockCurrentAllocationLink(scope, input.allocationId)
    if (!link || link.status !== 'linked') throw new PlatformError('VALIDATION_FAILED')
    const contracts = new DrizzleEnterpriseCommercialContractRepository(
      this.database,
      this.writable,
      this.evidence,
      this.now,
    )
    const contract = await contracts.getRevision(scope, input.contractRevisionId)
    if (!contract) throw new PlatformError('NOT_FOUND')
    const event = contract.paymentEvents.find((event) => event.id === input.cashEventId)
    if (
      !event ||
      event.paymentStatus !== 'paid' ||
      !this.paymentConfidence(scope, contract.status, event.confidence) ||
      event.kind !== 'payment' ||
      event.amount.currency !== link.amount.currency ||
      Date.parse(event.at) < Date.parse(link.period.start) ||
      Date.parse(event.at) >= Date.parse(link.period.end)
    )
      throw new PlatformError('VALIDATION_FAILED')
    await contracts.requireCurrentEvidence(scope, contract.id)
    const previous = (
      await this.database.execute(
        sql`select refs.allocation_id,refs.contract_revision_id from enterprise_allocation_cash_refs refs join enterprise_commercial_contract_revisions source on source.id=refs.contract_revision_id where refs.organization_id=${scope.organizationId} and refs.data_mode=${scope.dataMode} and source.entity_id=${contract.entityId} and refs.cash_event_id=${event.id}`,
      )
    ).rows[0]
    if (previous) {
      if (!sameInvestmentId(previous.allocation_id, input.allocationId))
        throw new PlatformError('VALIDATION_FAILED')
      if (!sameInvestmentId(previous.contract_revision_id, contract.id)) {
        const original = await contracts.getRevision(scope, String(previous.contract_revision_id)),
          originalEvent = original?.paymentEvents.find((payment) => payment.id === event.id)
        if (
          !originalEvent ||
          !originalEvent.amount.equals(event.amount) ||
          Date.parse(originalEvent.at) !== Date.parse(event.at) ||
          originalEvent.kind !== event.kind ||
          originalEvent.paymentStatus !== event.paymentStatus ||
          originalEvent.confidence !== event.confidence
        )
          throw new PlatformError('VALIDATION_FAILED')
        await contracts.requireCurrentEvidence(scope, String(previous.contract_revision_id))
      }
      return
    }
    await this.database.execute(
      sql`insert into enterprise_allocation_cash_refs (organization_id,data_mode,allocation_id,contract_revision_id,cash_event_id) values (${scope.organizationId},${scope.dataMode},${input.allocationId},${contract.id},${event.id})`,
    )
  }
  private paymentConfidence(
    scope: EnterpriseScope,
    status: 'hypothesis' | 'quote' | 'executed',
    confidence: 'hypothesis' | 'confirmed',
  ) {
    return (
      (scope.dataMode === 'demo' && status !== 'executed' && confidence === 'hypothesis') ||
      (scope.dataMode === 'customer' && status === 'executed' && confidence === 'confirmed')
    )
  }
  async listAllocationPayments(
    scope: EnterpriseScope,
    authorizationId: string,
  ): Promise<readonly AllocationCashPayment[]> {
    const authorization = await this.portfolios().getAuthorization(scope, authorizationId)
    if (!authorization) return []
    const portfolio = await this.portfolios().getRevision(scope, authorization.portfolioRevisionId)
    if (!portfolio) throw new PlatformError('INTEGRITY_VIOLATION')
    const rows = await this.database.execute(
      sql`select refs.allocation_id,refs.contract_revision_id,refs.cash_event_id from enterprise_allocation_cash_refs refs join enterprise_budget_allocations allocation on allocation.id=refs.allocation_id and allocation.organization_id=refs.organization_id and allocation.data_mode=refs.data_mode where refs.organization_id=${scope.organizationId} and refs.data_mode=${scope.dataMode} and allocation.portfolio_id=${portfolio.entityId} and exists (select 1 from enterprise_budget_links link where link.allocation_id=allocation.id and link.authorization_id=${authorizationId}) order by refs.allocation_id,refs.contract_revision_id,refs.cash_event_id`,
    )
    const payments: AllocationCashPayment[] = []
    for (const row of rows.rows) {
      const contract = await new DrizzleEnterpriseCommercialContractRepository(
        this.database,
        false,
        this.evidence,
        this.now,
      ).getRevision(scope, String(row.contract_revision_id))
      const event = contract?.paymentEvents.find((event) => event.id === row.cash_event_id)
      if (
        !contract ||
        !event ||
        event.paymentStatus !== 'paid' ||
        !this.paymentConfidence(scope, contract.status, event.confidence) ||
        event.kind !== 'payment' ||
        event.amount.currency !== authorization.limit.currency ||
        Date.parse(event.at) < Date.parse(authorization.period.start) ||
        Date.parse(event.at) >= Date.parse(authorization.period.end)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      payments.push({ allocationId: String(row.allocation_id), event })
    }
    return payments
  }
}
