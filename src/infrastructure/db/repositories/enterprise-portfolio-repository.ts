import 'server-only'
import { memoReadonlyFixedProof } from '../readonly-query-snapshot'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  PortfolioRepository,
  StoredPortfolioEvaluation,
} from '@/application/enterprise/ports/portfolio-repository'
import type { EvaluatePortfolioInput } from '@/application/enterprise/dtos/portfolio-evaluation'
import type { AlternativeRevision } from '@/domain/enterprise/alternative'
import type { ResourcePoolRevision, ResourceUsageRevision } from '@/domain/enterprise/resource-pool'
import { evaluatePortfolioAtArtifact } from '@/infrastructure/enterprise/portfolio-engine-registry'
import { DrizzleTcaEvaluationRepository } from './tca-evaluation-repository'
import { DrizzleCostLedgerRepository } from './tca-ledger-repository'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { assertSameEnterpriseScope, type EnterpriseScope } from '@/domain/enterprise/context'
import type { BusinessService } from '@/domain/enterprise/business-service'
import type { PortfolioRevision } from '@/domain/enterprise/portfolio'
import {
  assertPortfolioAuthorization,
  assertPortfolioDecisionRecord,
  type PortfolioAuthorizationRecord,
  type PortfolioDecisionRecord,
} from '@/domain/enterprise/portfolio-authorization'
import {
  investmentJson,
  portfolioRevisionSchema,
  portfolioAuthorizationSchema,
  portfolioDecisionRecordSchema,
} from '@/infrastructure/persistence/enterprise-investment-schema'
import { parsePortfolioEvaluationDocument } from '@/infrastructure/persistence/enterprise-portfolio-evaluation-schema'
import {
  enterpriseUuidSchema,
  enterpriseDataModeSchema,
} from '@/infrastructure/persistence/enterprise-context-schema'
import { DrizzleDecisionCaseRepository } from './decision-case-repository'
import { DrizzleEnterpriseEvaluationRepository } from './enterprise-evaluation-repository'
import { DrizzleEnterpriseResourceRepository } from './enterprise-resource-repository'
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

const cursorSchema = z.strictObject({
  version: z.literal(1),
  organizationId: enterpriseUuidSchema,
  dataMode: enterpriseDataModeSchema,
  portfolioId: enterpriseUuidSchema.nullable(),
  order: z.literal('createdAt-desc:id-desc'),
  createdAt: z.iso.datetime(),
  id: enterpriseUuidSchema,
})
export class DrizzleEnterprisePortfolioRepository implements PortfolioRepository {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly writable = false,
  ) {}
  async insert(identity: BusinessService) {
    requireInvestmentWrite(this.writable)
    await insertInvestmentIdentity(this.database, 'enterprise_portfolios', identity)
    await this.database.execute(
      sql`insert into enterprise_portfolio_authorization_heads (organization_id,data_mode,portfolio_id) values (${identity.organizationId},${identity.dataMode},${identity.id})`,
    )
  }
  getById(scope: EnterpriseScope, id: string) {
    return readInvestmentIdentity(this.database, 'enterprise_portfolios', scope, id)
  }
  private async inputs(value: PortfolioRevision) {
    const cases = new DrizzleDecisionCaseRepository(this.database),
      evaluations = new DrizzleEnterpriseEvaluationRepository(this.database),
      resources = new DrizzleEnterpriseResourceRepository(this.database)
    const alternatives: AlternativeRevision[] = [],
      decisionDocuments: EvaluatePortfolioInput['decisionDocuments'][number][] = [],
      pools: ResourcePoolRevision[] = [],
      usages: ResourceUsageRevision[] = [],
      workflowTcaSources: NonNullable<EvaluatePortfolioInput['workflowTcaSources']>[number][] = []
    const tcaEvaluations = new DrizzleTcaEvaluationRepository(this.database)
    const costLedgers = new DrizzleCostLedgerRepository(this.database)
    for (const choice of value.choices) {
      const alternative = await cases.getAlternativeRevision(value, choice.alternativeRevisionId),
        evaluation =
          (await evaluations.getById(value, choice.evaluationRunId)) ??
          (await evaluations.getWorkflowById(value, choice.evaluationRunId)) ??
          (await evaluations.getSupplyChainById(value, choice.evaluationRunId))
      const caseInput =
        evaluation?.document.format === 'ai-cost-dashboard/token-supply-chain-evaluation'
          ? {
              alternativeRevisions:
                evaluation.document.inputManifest.input.canonicalInput.alternatives,
            }
          : evaluation?.document.result.inputManifest &&
            ('caseInput' in evaluation.document.result.inputManifest
              ? evaluation.document.result.inputManifest.caseInput
              : evaluation.document.result.inputManifest)
      if (
        !alternative ||
        !evaluation ||
        !sameInvestmentId(alternative.caseRevisionId, choice.caseRevisionId) ||
        !sameInvestmentId(evaluation.caseRevisionId, choice.caseRevisionId) ||
        evaluation.document.fingerprint !== choice.evaluationFingerprint ||
        !caseInput?.alternativeRevisions.some(
          (ref) =>
            sameInvestmentId(ref.id, alternative.id) && ref.payloadHash === alternative.payloadHash,
        )
      )
        throw new PlatformError('NOT_FOUND')
      if (evaluation.document.format === 'ai-cost-dashboard/decision-workflow-evaluation')
        for (const pin of evaluation.document.result.inputManifest.tcaInputs) {
          if (workflowTcaSources.some((source) => source.runId === pin.runId)) continue
          const tca = await tcaEvaluations.getById(value, pin.runId)
          if (!tca) throw new PlatformError('INTEGRITY_VIOLATION')
          const boundary = await costLedgers.getBoundaryRevision(
            value,
            tca.document.inputManifest.boundaryRevisionId,
          )
          const ledger = await costLedgers.getLedgerRevision(
            value,
            tca.document.inputManifest.ledgerRevisionId,
          )
          if (!boundary || !ledger) throw new PlatformError('INTEGRITY_VIOLATION')
          workflowTcaSources.push({ runId: tca.id, document: tca.document, boundary, ledger })
        }
      if (!alternatives.some((row) => sameInvestmentId(row.id, alternative.id)))
        alternatives.push(alternative)
      if (!decisionDocuments.some((row) => sameInvestmentId(row.evaluationRunId, evaluation.id)))
        decisionDocuments.push({ evaluationRunId: evaluation.id, document: evaluation.document })
      const caseRevision = await cases.getRevision(value, choice.caseRevisionId)
      if (!caseRevision) throw new PlatformError('NOT_FOUND')
      const serviceIds = [
        ...caseRevision.targets,
        ...alternative.components.flatMap((component) =>
          component.target === null ? [] : [component.target],
        ),
      ].flatMap((target) => (target.type === 'service' ? [target.serviceRevisionId] : []))
      for (const id of choice.resourceUsageRevisionIds) {
        const usage = await resources.getUsageRevision(value, id)
        if (
          !usage ||
          !value.resourcePoolRevisionIds.some((poolId) =>
            sameInvestmentId(poolId, usage.poolRevisionId),
          ) ||
          !serviceIds.some((serviceId) => sameInvestmentId(serviceId, usage.serviceRevisionId))
        )
          throw new PlatformError('NOT_FOUND')
        if (!usages.some((row) => sameInvestmentId(row.id, usage.id))) usages.push(usage)
      }
    }
    for (const id of value.resourcePoolRevisionIds) {
      const pool = await resources.getRevision(value, id)
      if (!pool) throw new PlatformError('NOT_FOUND')
      pools.push(pool)
    }
    if (value.baselineRevisionId !== null) {
      const baselineRow = (
        await this.database.execute(
          sql`select * from enterprise_portfolio_revisions where id=${value.baselineRevisionId} and organization_id=${value.organizationId} and data_mode=${value.dataMode}`,
        )
      ).rows[0]
      if (!baselineRow) throw new PlatformError('NOT_FOUND')
      const baseline = parseInvestmentRevision(baselineRow, portfolioRevisionSchema)
      if (
        !sameInvestmentId(baseline.entityId, value.entityId) ||
        baseline.revisionNo >= value.revisionNo
      )
        throw new PlatformError('VALIDATION_FAILED')
    }
    return {
      portfolio: value,
      alternatives,
      resources: pools,
      usages,
      decisionDocuments,
      workflowTcaSources,
    }
  }
  async getRevision(scope: EnterpriseScope, id: string): Promise<PortfolioRevision | null> {
    const rows = await this.database.execute(
      sql`select * from enterprise_portfolio_revisions where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const row = rows.rows[0]
    if (!row) return null
    return memoReadonlyFixedProof(this.database, 'portfolio', { scope, id, row }, () =>
      this.revisionProof(scope, id, row),
    )
  }
  private async revisionProof(
    scope: EnterpriseScope,
    id: string,
    row: Record<string, unknown>,
  ): Promise<PortfolioRevision> {
    const value = parseInvestmentRevision(row, portfolioRevisionSchema)
    if (
      row.currency !== value.currency ||
      !sameInvestmentId(row.baseline_revision_id, value.baselineRevisionId) ||
      row.time_zone !== value.period.timeZone ||
      Date.parse(investmentIso(row.period_start)) !== Date.parse(value.period.start) ||
      Date.parse(investmentIso(row.period_end)) !== Date.parse(value.period.end)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const choices = await this.database.execute(
      sql`select id,case_revision_id,alternative_revision_id,evaluation_run_id,selected,evaluation_fingerprint from enterprise_portfolio_choices where portfolio_revision_id=${id} order by id`,
    )
    assertInvestmentRows(
      choices.rows,
      value.choices
        .map((choice) => ({
          id: choice.id,
          case_revision_id: choice.caseRevisionId,
          alternative_revision_id: choice.alternativeRevisionId,
          evaluation_run_id: choice.evaluationRunId,
          selected: value.selectedChoiceIds.some((selected) =>
            sameInvestmentId(selected, choice.id),
          ),
          evaluation_fingerprint: choice.evaluationFingerprint,
        }))
        .toSorted((a, b) => a.id.localeCompare(b.id)),
    )
    const dependencies = await this.database.execute(
      sql`select choice_id,prerequisite_choice_id from enterprise_portfolio_dependencies where portfolio_revision_id=${id} order by choice_id,prerequisite_choice_id`,
    )
    assertInvestmentRows(
      dependencies.rows,
      value.choices
        .flatMap((choice) =>
          choice.dependsOnChoiceIds.map((parent) => ({
            choice_id: choice.id,
            prerequisite_choice_id: parent,
          })),
        )
        .toSorted(
          (a, b) =>
            a.choice_id.localeCompare(b.choice_id) ||
            a.prerequisite_choice_id.localeCompare(b.prerequisite_choice_id),
        ),
    )
    const pools = await this.database.execute(
      sql`select pool_revision_id from enterprise_portfolio_resource_refs where portfolio_revision_id=${id} order by pool_revision_id`,
    )
    assertInvestmentRows(
      pools.rows,
      [...value.resourcePoolRevisionIds].sort().map((id) => ({ pool_revision_id: id })),
    )
    const usages = await this.database.execute(
      sql`select choice_id,usage_revision_id from enterprise_portfolio_usage_refs where portfolio_revision_id=${id} order by choice_id,usage_revision_id`,
    )
    assertInvestmentRows(
      usages.rows,
      value.choices
        .flatMap((choice) =>
          choice.resourceUsageRevisionIds.map((id) => ({
            choice_id: choice.id,
            usage_revision_id: id,
          })),
        )
        .toSorted(
          (a, b) =>
            a.choice_id.localeCompare(b.choice_id) ||
            a.usage_revision_id.localeCompare(b.usage_revision_id),
        ),
    )
    await this.inputs(value)
    return value
  }
  async saveRevision(
    scope: EnterpriseScope,
    input: Parameters<PortfolioRepository['saveRevision']>[1],
  ): Promise<boolean> {
    requireInvestmentWrite(this.writable)
    const value = portfolioRevisionSchema.parse(input.revision)
    assertSameEnterpriseScope(scope, value)
    if (value.baselineRevisionId !== null && sameInvestmentId(value.baselineRevisionId, value.id))
      throw new PlatformError('VALIDATION_FAILED')
    await this.inputs(value)
    if (
      !(await lockInvestmentHead(
        this.database,
        'enterprise_portfolios',
        scope,
        value,
        input.expectedRevisionId,
        input.expectedGeneration,
      ))
    )
      return false
    await this.database.execute(
      sql`insert into enterprise_portfolio_revisions (id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,created_at,created_by,period_start,period_end,time_zone,currency,baseline_revision_id,payload) values (${value.id},${scope.organizationId},${scope.dataMode},${value.entityId},${value.revisionNo},${value.parentRevisionId},1,${value.payloadHash},${new Date(value.createdAt)},${value.createdBy},${new Date(value.period.start)},${new Date(value.period.end)},${value.period.timeZone},${value.currency},${value.baselineRevisionId},${JSON.stringify(investmentJson(value))}::jsonb)`,
    )
    for (const choice of value.choices)
      await this.database.execute(
        sql`insert into enterprise_portfolio_choices (organization_id,data_mode,portfolio_revision_id,id,case_revision_id,alternative_revision_id,evaluation_run_id,selected,evaluation_fingerprint) values (${scope.organizationId},${scope.dataMode},${value.id},${choice.id},${choice.caseRevisionId},${choice.alternativeRevisionId},${choice.evaluationRunId},${value.selectedChoiceIds.some((id) => sameInvestmentId(id, choice.id))},${choice.evaluationFingerprint})`,
      )
    for (const choice of value.choices) {
      for (const prerequisite of choice.dependsOnChoiceIds)
        await this.database.execute(
          sql`insert into enterprise_portfolio_dependencies (organization_id,data_mode,portfolio_revision_id,choice_id,prerequisite_choice_id) values (${scope.organizationId},${scope.dataMode},${value.id},${choice.id},${prerequisite})`,
        )
      for (const usage of choice.resourceUsageRevisionIds)
        await this.database.execute(
          sql`insert into enterprise_portfolio_usage_refs (organization_id,data_mode,portfolio_revision_id,choice_id,usage_revision_id) values (${scope.organizationId},${scope.dataMode},${value.id},${choice.id},${usage})`,
        )
    }
    for (const pool of value.resourcePoolRevisionIds)
      await this.database.execute(
        sql`insert into enterprise_portfolio_resource_refs (organization_id,data_mode,portfolio_revision_id,pool_revision_id) values (${scope.organizationId},${scope.dataMode},${value.id},${pool})`,
      )
    await moveInvestmentHead(this.database, 'enterprise_portfolios', scope, value)
    return true
  }
  private async validateEvaluation(value: StoredPortfolioEvaluation) {
    const document = parsePortfolioEvaluationDocument(value.document),
      portfolio = await this.getRevision(value, value.portfolioRevisionId)
    if (
      !portfolio ||
      !sameInvestmentId(document.result.organizationId, value.organizationId) ||
      document.result.dataMode !== value.dataMode ||
      !sameInvestmentId(
        document.result.inputManifest.portfolioRevisionId,
        value.portfolioRevisionId,
      ) ||
      document.result.inputManifest.portfolioPayloadHash !== portfolio.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const recomputed = await evaluatePortfolioAtArtifact(
      document,
      await this.inputs(portfolio),
      new NodeSha256Hasher(),
    )
    assertInvestmentRows(document, recomputed)
    return document
  }
  async insertEvaluation(value: StoredPortfolioEvaluation) {
    requireInvestmentWrite(this.writable)
    enterpriseUuidSchema.parse(value.id)
    enterpriseUuidSchema.parse(value.createdBy)
    const document = await this.validateEvaluation(value)
    await this.database.execute(
      sql`insert into enterprise_portfolio_evaluations (id,organization_id,data_mode,portfolio_revision_id,fingerprint,input_manifest_hash,result_hash,format,version,engine_version,created_at,created_by,payload) values (${value.id},${value.organizationId},${value.dataMode},${value.portfolioRevisionId},${document.fingerprint},${document.inputManifestHash},${document.resultHash},${document.format},${document.version},${document.engineVersion},${new Date(value.createdAt)},${value.createdBy},${JSON.stringify(document)}::jsonb)`,
    )
  }
  async getEvaluation(
    scope: EnterpriseScope,
    id: string,
  ): Promise<StoredPortfolioEvaluation | null> {
    const rows = await this.database.execute(
      sql`select * from enterprise_portfolio_evaluations where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const row = rows.rows[0]
    if (!row) return null
    const document = parsePortfolioEvaluationDocument(row.payload)
    if (
      row.format !== document.format ||
      row.version !== document.version ||
      row.engine_version !== document.engineVersion ||
      row.fingerprint !== document.fingerprint ||
      row.input_manifest_hash !== document.inputManifestHash ||
      row.result_hash !== document.resultHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const value = {
      ...scope,
      id: String(row.id),
      portfolioRevisionId: String(row.portfolio_revision_id),
      document,
      createdAt: investmentIso(row.created_at),
      createdBy: String(row.created_by),
    }
    await this.validateEvaluation(value)
    return value
  }
  async listEvaluations(
    scope: EnterpriseScope,
    input: Parameters<PortfolioRepository['listEvaluations']>[1],
  ) {
    if (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 100)
      throw new PlatformError('VALIDATION_FAILED')
    let cursor: z.output<typeof cursorSchema> | null = null
    if (input.cursor !== null) {
      try {
        cursor = cursorSchema.parse(
          JSON.parse(Buffer.from(input.cursor, 'base64url').toString('utf8')),
        )
        if (
          !sameInvestmentId(cursor.organizationId, scope.organizationId) ||
          cursor.dataMode !== scope.dataMode ||
          !sameInvestmentId(cursor.portfolioId, input.portfolioId)
        )
          throw new Error('scope')
      } catch {
        throw new PlatformError('VALIDATION_FAILED')
      }
    }
    const rows = await this.database.execute(
      sql`select e.id from enterprise_portfolio_evaluations e join enterprise_portfolio_revisions r on r.id=e.portfolio_revision_id and r.organization_id=e.organization_id and r.data_mode=e.data_mode where e.organization_id=${scope.organizationId} and e.data_mode=${scope.dataMode} ${input.portfolioId === null ? sql`` : sql`and r.entity_id=${input.portfolioId}`} ${cursor === null ? sql`` : sql`and (e.created_at,e.id)<(${new Date(cursor.createdAt)},${cursor.id}::uuid)`} order by e.created_at desc,e.id desc limit ${input.limit + 1}`,
    )
    const items = []
    for (const row of rows.rows.slice(0, input.limit)) {
      const value = await this.getEvaluation(scope, String(row.id))
      if (!value) throw new PlatformError('INTEGRITY_VIOLATION')
      items.push(value)
    }
    const last = items.at(-1)
    return {
      items,
      nextCursor:
        rows.rows.length > input.limit && last
          ? Buffer.from(
              JSON.stringify({
                version: 1,
                ...scope,
                portfolioId: input.portfolioId,
                order: 'createdAt-desc:id-desc',
                createdAt: last.createdAt,
                id: last.id,
              }),
            ).toString('base64url')
          : null,
    }
  }
  private async lockPortfolio(scope: EnterpriseScope, portfolioId: string) {
    const rows = await this.database.execute(
      sql`select id from enterprise_portfolios where id=${portfolioId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} for update`,
    )
    if (!rows.rows[0]) throw new PlatformError('NOT_FOUND')
  }
  async getAuthorization(
    scope: EnterpriseScope,
    id: string,
  ): Promise<PortfolioAuthorizationRecord | null> {
    const rows = await this.database.execute(
      sql`select * from enterprise_portfolio_authorizations where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const row = rows.rows[0]
    if (!row) return null
    const value = portfolioAuthorizationSchema.parse(row.payload),
      evaluation = await this.getEvaluation(scope, value.evaluationRunId)
    if (
      !evaluation ||
      !sameInvestmentId(row.id, value.id) ||
      !sameInvestmentId(row.portfolio_revision_id, value.portfolioRevisionId) ||
      !sameInvestmentId(row.evaluation_run_id, value.evaluationRunId) ||
      row.payload_hash !== investmentDigest(value) ||
      !sameInvestmentId(row.supersedes_authorization_id, value.supersedesAuthorizationId) ||
      row.currency !== value.limit.currency ||
      row.limit !== value.limit.amount.toString() ||
      row.budget_basis !== value.budgetBasis ||
      row.time_zone !== value.period.timeZone ||
      Date.parse(investmentIso(row.period_start)) !== Date.parse(value.period.start) ||
      Date.parse(investmentIso(row.period_end)) !== Date.parse(value.period.end) ||
      !sameInvestmentId(row.approved_by, value.approvedBy) ||
      Date.parse(investmentIso(row.approved_at)) !== Date.parse(value.approvedAt)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    assertPortfolioAuthorization(value, {
      ...scope,
      portfolioRevisionId: evaluation.portfolioRevisionId,
      evaluationRunId: evaluation.id,
      fingerprint: evaluation.document.fingerprint,
    })
    return value
  }
  async getCurrentAuthorization(scope: EnterpriseScope, portfolioId: string) {
    const row = (
      await this.database.execute(
        sql`select authorization_id from enterprise_portfolio_authorization_heads where portfolio_id=${portfolioId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
      )
    ).rows[0]
    return row?.authorization_id ? this.getAuthorization(scope, String(row.authorization_id)) : null
  }
  async insertAuthorization(
    record: PortfolioAuthorizationRecord,
    input: { expectedCurrentAuthorizationId: string | null },
  ): Promise<boolean> {
    requireInvestmentWrite(this.writable)
    const value = portfolioAuthorizationSchema.parse(record),
      portfolio = await this.getRevision(value, value.portfolioRevisionId),
      evaluation = await this.getEvaluation(value, value.evaluationRunId)
    if (!portfolio || !evaluation) throw new PlatformError('NOT_FOUND')
    await this.lockPortfolio(value, portfolio.entityId)
    const identity = await this.getById(
      { organizationId: value.organizationId, dataMode: value.dataMode },
      portfolio.entityId,
    )
    if (
      !identity ||
      identity.archivedAt !== null ||
      !sameInvestmentId(identity.currentRevisionId, value.portfolioRevisionId)
    )
      throw new PlatformError('STALE_REVISION')
    const current = await this.getCurrentAuthorization(value, portfolio.entityId)
    if (!sameInvestmentId(current?.id ?? null, input.expectedCurrentAuthorizationId)) return false
    const active = (
      await this.database.execute(
        sql`select link.id from enterprise_budget_allocations allocation join enterprise_budget_links link on link.id=allocation.current_link_id where allocation.portfolio_id=${portfolio.entityId} and allocation.organization_id=${value.organizationId} and allocation.data_mode=${value.dataMode} and link.status in ('reserved','linked') limit 1`,
      )
    ).rows[0]
    if (active)
      throw new PlatformError(
        'VALIDATION_FAILED',
        '현재 예약·연결을 명시 해제한 뒤 투자 승인을 대체해야 합니다.',
      )
    if (
      !sameInvestmentId(value.supersedesAuthorizationId, input.expectedCurrentAuthorizationId) ||
      value.limit.currency !== portfolio.currency ||
      canonicalJson(value.period) !== canonicalJson(portfolio.period)
    )
      throw new PlatformError('VALIDATION_FAILED')
    assertPortfolioAuthorization(value, {
      ...value,
      evaluationRunId: evaluation.id,
      portfolioRevisionId: evaluation.portfolioRevisionId,
      fingerprint: evaluation.document.fingerprint,
    })
    await this.database.execute(
      sql`insert into enterprise_portfolio_authorizations (id,organization_id,data_mode,portfolio_id,portfolio_revision_id,evaluation_run_id,supersedes_authorization_id,period_start,period_end,time_zone,budget_basis,currency,"limit",approved_at,approved_by,payload_hash,payload) values (${value.id},${value.organizationId},${value.dataMode},${portfolio.entityId},${value.portfolioRevisionId},${value.evaluationRunId},${value.supersedesAuthorizationId},${new Date(value.period.start)},${new Date(value.period.end)},${value.period.timeZone},${value.budgetBasis},${value.limit.currency},${value.limit.amount.toString()},${new Date(value.approvedAt)},${value.approvedBy},${investmentDigest(value)},${JSON.stringify(investmentJson(value))}::jsonb)`,
    )
    await this.database.execute(
      sql`update enterprise_portfolio_authorization_heads set authorization_id=${value.id} where portfolio_id=${portfolio.entityId}`,
    )
    return true
  }
  async getCurrentDecision(
    scope: EnterpriseScope,
    portfolioId: string,
  ): Promise<PortfolioDecisionRecord | null> {
    const row = (
      await this.database.execute(
        sql`select head.decision_record_id from enterprise_portfolio_authorization_heads head join enterprise_portfolios portfolio on portfolio.id=head.portfolio_id where portfolio.id=${portfolioId} and portfolio.organization_id=${scope.organizationId} and portfolio.data_mode=${scope.dataMode}`,
      )
    ).rows[0]
    return row?.decision_record_id ? this.getDecision(scope, String(row.decision_record_id)) : null
  }
  async getDecision(scope: EnterpriseScope, id: string): Promise<PortfolioDecisionRecord | null> {
    const rows = await this.database.execute(
      sql`select * from enterprise_portfolio_decisions where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const row = rows.rows[0]
    if (!row) return null
    const value = portfolioDecisionRecordSchema.parse(row.payload),
      evaluation = await this.getEvaluation(scope, value.evaluationRunId)
    if (
      !evaluation ||
      !sameInvestmentId(row.id, value.id) ||
      !sameInvestmentId(row.portfolio_revision_id, value.portfolioRevisionId) ||
      !sameInvestmentId(row.evaluation_run_id, value.evaluationRunId) ||
      row.payload_hash !== investmentDigest(value) ||
      !sameInvestmentId(row.supersedes_record_id, value.supersedesRecordId) ||
      !sameInvestmentId(row.recorded_by, value.recordedBy) ||
      Date.parse(investmentIso(row.recorded_at)) !== Date.parse(value.recordedAt)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    assertPortfolioDecisionRecord(
      value,
      {
        ...scope,
        portfolioRevisionId: evaluation.portfolioRevisionId,
        evaluationRunId: evaluation.id,
        fingerprint: evaluation.document.fingerprint,
      },
      evaluation.document.result.inputManifest.choices.map((choice) => choice.id),
    )
    return value
  }
  async insertDecision(record: PortfolioDecisionRecord) {
    requireInvestmentWrite(this.writable)
    const value = portfolioDecisionRecordSchema.parse(record),
      portfolio = await this.getRevision(value, value.portfolioRevisionId),
      evaluation = await this.getEvaluation(value, value.evaluationRunId)
    if (!portfolio || !evaluation) throw new PlatformError('NOT_FOUND')
    await this.lockPortfolio(value, portfolio.entityId)
    const identity = await this.getById(
      { organizationId: value.organizationId, dataMode: value.dataMode },
      portfolio.entityId,
    )
    if (
      !identity ||
      identity.archivedAt !== null ||
      !sameInvestmentId(identity.currentRevisionId, value.portfolioRevisionId)
    )
      throw new PlatformError('STALE_REVISION')
    const head = (
      await this.database.execute(
        sql`select decision_record_id from enterprise_portfolio_authorization_heads where portfolio_id=${portfolio.entityId}`,
      )
    ).rows[0]
    if (!head || !sameInvestmentId(head.decision_record_id, value.supersedesRecordId))
      throw new PlatformError('STALE_REVISION')
    assertPortfolioDecisionRecord(
      value,
      {
        ...value,
        evaluationRunId: evaluation.id,
        portfolioRevisionId: evaluation.portfolioRevisionId,
        fingerprint: evaluation.document.fingerprint,
      },
      evaluation.document.result.inputManifest.choices.map((choice) => choice.id),
    )
    await this.database.execute(
      sql`insert into enterprise_portfolio_decisions (id,organization_id,data_mode,portfolio_id,portfolio_revision_id,evaluation_run_id,supersedes_record_id,recorded_at,recorded_by,payload_hash,payload) values (${value.id},${value.organizationId},${value.dataMode},${portfolio.entityId},${value.portfolioRevisionId},${value.evaluationRunId},${value.supersedesRecordId},${new Date(value.recordedAt)},${value.recordedBy},${investmentDigest(value)},${JSON.stringify(value)}::jsonb)`,
    )
    await this.database.execute(
      sql`update enterprise_portfolio_authorization_heads set decision_record_id=${value.id} where portfolio_id=${portfolio.entityId}`,
    )
  }
}
