import 'server-only'
import { sql } from 'drizzle-orm'
import type {
  DecisionTargetReader,
  FixedDecisionTargetRevision,
} from '@/application/enterprise/ports/decision-target-reader'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import { decisionTargetRevision, type DecisionTarget } from '@/domain/enterprise/decision-case'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import type { PortfolioRevision } from '@/domain/enterprise/portfolio'
import {
  decisionTargetSchema,
  decisionCaseRevisionSchema,
  alternativeRevisionSchema,
  computeDecisionCaseRevisionHash,
  computeAlternativeRevisionHash,
} from '@/infrastructure/persistence/decision-case-schema'
import { portfolioRevisionSchema } from '@/infrastructure/persistence/enterprise-investment-schema'
import { parseEnterpriseDecisionEvaluationDocument } from '@/infrastructure/persistence/enterprise-evaluation-schema'
import { DrizzleBusinessServiceRepository } from './business-service-repository'
import { DrizzleEnterpriseResourceRepository } from './enterprise-resource-repository'
import { DrizzleEnterpriseCommercialContractRepository } from './enterprise-commercial-contract-repository'
import {
  parseInvestmentRevision,
  sameInvestmentId as sameId,
  assertInvestmentRows,
  investmentIso,
} from './investment-repository-support'
import { assertCaseTargetRows, assertComponentExternalTargetRows } from './decision-target-storage'
import type { PlatformDatabase } from './platform-database'

type Row = Record<string, unknown>
type Graph = {
  active: Set<string>
  done: Map<string, FixedDecisionTargetRevision>
  visited: number
}
const integrity = () => new PlatformError('INTEGRITY_VIOLATION')
function metadata(row: Row, value: EnterpriseScope & EnterpriseRevision, owner: string) {
  if (
    !sameId(row.id, value.id) ||
    !sameId(row[owner], value.entityId) ||
    !sameId(row.organization_id, value.organizationId) ||
    row.data_mode !== value.dataMode ||
    row.revision_no !== value.revisionNo ||
    !sameId(row.parent_revision_id, value.parentRevisionId) ||
    row.schema_version !== value.schemaVersion ||
    row.payload_hash !== value.payloadHash ||
    !sameId(row.created_by, value.createdBy) ||
    Date.parse(investmentIso(row.created_at)) !== Date.parse(value.createdAt)
  )
    throw integrity()
}
function periodColumns(row: Row, period: EnterprisePeriod, currency: string) {
  if (
    row.currency !== currency ||
    row.time_zone !== period.timeZone ||
    Date.parse(investmentIso(row.period_start)) !== Date.parse(period.start) ||
    Date.parse(investmentIso(row.period_end)) !== Date.parse(period.end)
  )
    throw integrity()
}
/** 저장 시 외부 대상 범위는 고정 안건/대안 기간을 포함해야 합니다. 구형 service 정책은 유지합니다. */
export function assertExternalTargetCompatibility(
  ref: FixedDecisionTargetRevision,
  period: EnterprisePeriod,
  currency: string,
) {
  if (ref.type === 'service') return
  const source = ref.type === 'contract' ? ref.revision.effectivePeriod : ref.revision.period
  if (
    ref.revision.currency !== currency ||
    source.timeZone !== period.timeZone ||
    Date.parse(source.start) > Date.parse(period.start) ||
    Date.parse(source.end) < Date.parse(period.end)
  )
    throw new PlatformError(
      'VALIDATION_FAILED',
      '고정 대상의 기간·시간대·통화가 안건 범위를 포함해야 합니다.',
    )
}
/** 일반 PortfolioRepository의 계산 재귀를 호출하지 않고 고정 typed 대상 그래프만 읽습니다. */
export class DrizzleDecisionTargetReader implements DecisionTargetReader {
  constructor(private readonly database: PlatformDatabase) {}
  async readRevision(
    scope: EnterpriseScope,
    input: DecisionTarget,
  ): Promise<FixedDecisionTargetRevision | null> {
    const target = decisionTargetSchema.parse(input)
    if (!sameId(scope.organizationId, target.organizationId) || scope.dataMode !== target.dataMode)
      return null
    return this.visit(scope, target, { active: new Set(), done: new Map(), visited: 0 })
  }
  private async visit(
    scope: EnterpriseScope,
    target: DecisionTarget,
    graph: Graph,
  ): Promise<FixedDecisionTargetRevision | null> {
    const fixed = decisionTargetRevision(target),
      key = [target.type, fixed.entityId, fixed.revisionId].join(':').toLowerCase()
    if (graph.active.has(key))
      throw new PlatformError('INTEGRITY_VIOLATION', '고정 투자 조합 대상에 재귀 순환이 있습니다.')
    const cached = graph.done.get(key)
    if (cached) return cached
    if (++graph.visited > 1000 || graph.active.size >= 64)
      throw new PlatformError('INTEGRITY_VIOLATION', '고정 대상 그래프의 검증 한도를 초과했습니다.')
    graph.active.add(key)
    try {
      let ref: FixedDecisionTargetRevision | null
      if (target.type === 'service') {
        const revision = await new DrizzleBusinessServiceRepository(this.database).getRevision(
          scope,
          target.serviceRevisionId,
        )
        ref = revision ? { type: 'service', revision } : null
      } else if (target.type === 'resource') {
        const revision = await new DrizzleEnterpriseResourceRepository(this.database).getRevision(
          scope,
          target.resourceRevisionId,
        )
        ref = revision ? { type: 'resource', revision } : null
      } else if (target.type === 'contract') {
        const revision = await new DrizzleEnterpriseCommercialContractRepository(
          this.database,
        ).getRevision(scope, target.contractRevisionId)
        ref = revision ? { type: 'contract', revision } : null
      } else {
        const revision = await this.portfolio(scope, target.portfolioRevisionId, graph)
        ref = revision ? { type: 'portfolio', revision } : null
      }
      if (
        !ref ||
        !sameId(ref.revision.entityId, fixed.entityId) ||
        !sameId(ref.revision.organizationId, scope.organizationId) ||
        ref.revision.dataMode !== scope.dataMode
      )
        return null
      graph.done.set(key, ref)
      return ref
    } finally {
      graph.active.delete(key)
    }
  }
  private async portfolio(
    scope: EnterpriseScope,
    id: string,
    graph: Graph,
  ): Promise<PortfolioRevision | null> {
    const rows = await this.database.execute(
      sql`select * from enterprise_portfolio_revisions where id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
    )
    const row = rows.rows[0]
    if (!row) return null
    const value = parseInvestmentRevision(row, portfolioRevisionSchema)
    periodColumns(row, value.period, value.currency)
    if (!sameId(row.baseline_revision_id, value.baselineRevisionId)) throw integrity()
    const choices = await this.database.execute(
      sql`select id,case_revision_id,alternative_revision_id,evaluation_run_id,selected,evaluation_fingerprint from enterprise_portfolio_choices where portfolio_revision_id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} order by id`,
    )
    assertInvestmentRows(
      choices.rows,
      value.choices
        .map((choice) => ({
          id: choice.id,
          case_revision_id: choice.caseRevisionId,
          alternative_revision_id: choice.alternativeRevisionId,
          evaluation_run_id: choice.evaluationRunId,
          selected: value.selectedChoiceIds.some((id) => sameId(id, choice.id)),
          evaluation_fingerprint: choice.evaluationFingerprint,
        }))
        .toSorted((a, b) => a.id.localeCompare(b.id)),
    )
    const dependencies = await this.database.execute(
      sql`select choice_id,prerequisite_choice_id from enterprise_portfolio_dependencies where portfolio_revision_id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} order by choice_id,prerequisite_choice_id`,
    )
    assertInvestmentRows(
      dependencies.rows,
      value.choices
        .flatMap((choice) =>
          choice.dependsOnChoiceIds.map((id) => ({
            choice_id: choice.id,
            prerequisite_choice_id: id,
          })),
        )
        .toSorted(
          (a, b) =>
            a.choice_id.localeCompare(b.choice_id) ||
            a.prerequisite_choice_id.localeCompare(b.prerequisite_choice_id),
        ),
    )
    const pools = await this.database.execute(
      sql`select pool_revision_id from enterprise_portfolio_resource_refs where portfolio_revision_id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} order by pool_revision_id`,
    )
    assertInvestmentRows(
      pools.rows,
      [...value.resourcePoolRevisionIds].sort().map((id) => ({ pool_revision_id: id })),
    )
    const usages = await this.database.execute(
      sql`select choice_id,usage_revision_id from enterprise_portfolio_usage_refs where portfolio_revision_id=${id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} order by choice_id,usage_revision_id`,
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
    if (value.baselineRevisionId !== null) {
      const baselineRows = await this.database.execute(
        sql`select * from enterprise_portfolio_revisions where id=${value.baselineRevisionId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
      )
      if (!baselineRows.rows[0]) throw integrity()
      const baseline = parseInvestmentRevision(baselineRows.rows[0], portfolioRevisionSchema)
      if (!sameId(baseline.entityId, value.entityId) || baseline.revisionNo >= value.revisionNo)
        throw integrity()
    }
    const resources = new DrizzleEnterpriseResourceRepository(this.database)
    for (const id of value.resourcePoolRevisionIds)
      if (!(await resources.getRevision(scope, id))) throw integrity()
    for (const choice of value.choices) {
      const caseRows = await this.database.execute(
        sql`select * from enterprise_decision_case_revisions where id=${choice.caseRevisionId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
      )
      if (!caseRows.rows[0]) throw integrity()
      const caseParsed = decisionCaseRevisionSchema.safeParse(caseRows.rows[0].payload)
      if (!caseParsed.success) throw integrity()
      const caseValue = caseParsed.data,
        caseRow = caseRows.rows[0]
      metadata(caseRow, caseValue, 'case_id')
      periodColumns(caseRow, caseValue.period, caseValue.currency)
      if (
        computeDecisionCaseRevisionHash(caseValue) !== caseValue.payloadHash ||
        caseRow.name !== caseValue.name ||
        caseRow.state !== caseValue.state ||
        caseRow.cost_basis !== caseValue.costBasis ||
        !sameId(
          caseRow.baseline_alternative_revision_id,
          caseValue.baselineAlternativeRevisionId,
        ) ||
        !sameId(caseRow.outcome_definition_revision_id, caseValue.outcomeDefinitionRevisionId) ||
        !sameId(caseRow.requirement_revision_id, caseValue.requirementRevisionId) ||
        !sameId(caseRow.cost_boundary_revision_id, caseValue.costBoundaryRevisionId) ||
        !sameId(caseRow.review_policy_revision_id, caseValue.reviewPolicyRevisionId) ||
        (caseValue.deadline === null
          ? caseRow.deadline !== null
          : Date.parse(investmentIso(caseRow.deadline)) !== Date.parse(caseValue.deadline))
      )
        throw integrity()
      await assertCaseTargetRows(this.database, scope, caseValue.id, caseValue.targets)
      const alternatives = await this.database.execute(
        sql`select alternative_revision_id,display_order from enterprise_decision_case_alternatives where case_revision_id=${caseValue.id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} order by display_order`,
      )
      assertInvestmentRows(
        alternatives.rows,
        caseValue.alternativeRevisionIds.map((id, index) => ({
          alternative_revision_id: id,
          display_order: index,
        })),
      )
      const alternativeRows = await this.database.execute(
        sql`select * from enterprise_decision_alternative_revisions where id=${choice.alternativeRevisionId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
      )
      if (!alternativeRows.rows[0]) throw integrity()
      const parsed = alternativeRevisionSchema.safeParse(alternativeRows.rows[0].payload)
      if (!parsed.success) throw integrity()
      const alternative = parsed.data,
        alternativeRow = alternativeRows.rows[0]
      metadata(alternativeRow, alternative, 'alternative_id')
      periodColumns(alternativeRow, alternative.period, alternative.currency)
      if (
        computeAlternativeRevisionHash(alternative) !== alternative.payloadHash ||
        !sameId(alternativeRow.case_revision_id, caseValue.id) ||
        !sameId(alternative.caseRevisionId, caseValue.id) ||
        !caseValue.alternativeRevisionIds.some((id) => sameId(id, alternative.id)) ||
        alternativeRow.name !== alternative.name ||
        alternativeRow.change_type !== alternative.changeType ||
        !sameId(
          alternativeRow.outcome_definition_revision_id,
          alternative.outcomeDefinitionRevisionId,
        ) ||
        !sameId(alternativeRow.requirement_revision_id, alternative.requirementRevisionId) ||
        alternativeRow.synthetic_dependency !== alternative.syntheticDependency
      )
        throw integrity()
      const components = await this.database.execute(
        sql`select id,service_id,service_revision_id,execution_kind,calculation_run_id,scenario_revision_id,execution_result_hash from enterprise_decision_alternative_components where alternative_revision_id=${alternative.id} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode} order by id`,
      )
      assertInvestmentRows(
        components.rows,
        alternative.components
          .map((c) => ({
            id: c.id,
            service_id: c.target?.type === 'service' ? c.target.serviceId : null,
            service_revision_id: c.target?.type === 'service' ? c.target.serviceRevisionId : null,
            execution_kind: c.execution?.kind ?? null,
            calculation_run_id:
              c.execution?.kind === 'calculation_run' ? c.execution.calculationRunId : null,
            scenario_revision_id:
              c.execution?.kind === 'calculation_run' ? c.execution.scenarioRevisionId : null,
            execution_result_hash: c.execution?.resultHash ?? null,
          }))
          .toSorted((a, b) => a.id.localeCompare(b.id)),
      )
      await assertComponentExternalTargetRows(this.database, alternative)
      for (const component of alternative.components)
        if (
          component.target !== null &&
          !caseValue.targets.some(
            (target) => canonicalJson(target) === canonicalJson(component.target),
          )
        )
          throw integrity()
      // 그래프 순환을 먼저 확인하여 훼손된 고정 결과가 재귀를 숨기지 못하게 합니다.
      const targetContexts = [
        ...caseValue.targets.map((target) => ({
          target,
          period: caseValue.period,
          currency: caseValue.currency,
        })),
        ...alternative.components.flatMap((component) =>
          component.target === null
            ? []
            : [
                {
                  target: component.target,
                  period: alternative.period,
                  currency: alternative.currency,
                },
              ],
        ),
      ]
      for (const context of targetContexts) {
        const ref = await this.visit(scope, context.target, graph)
        if (!ref) throw integrity()
        try {
          assertExternalTargetCompatibility(ref, context.period, context.currency)
        } catch {
          throw integrity()
        }
      }
      const evaluations = await this.database.execute(
        sql`select * from enterprise_decision_evaluations where id=${choice.evaluationRunId} and organization_id=${scope.organizationId} and data_mode=${scope.dataMode}`,
      )
      const evaluationRow = evaluations.rows[0]
      if (!evaluationRow) throw integrity()
      const document = parseEnterpriseDecisionEvaluationDocument(evaluationRow.payload),
        manifest = document.result.inputManifest
      if (
        evaluationRow.format !== document.format ||
        evaluationRow.version !== document.version ||
        evaluationRow.engine_version !== document.engineVersion ||
        evaluationRow.fingerprint !== document.fingerprint ||
        evaluationRow.input_manifest_hash !== document.inputManifestHash ||
        evaluationRow.result_hash !== document.resultHash ||
        document.fingerprint !== choice.evaluationFingerprint ||
        !sameId(evaluationRow.case_revision_id, caseValue.id) ||
        !sameId(manifest.caseRevisionId, caseValue.id) ||
        manifest.casePayloadHash !== caseValue.payloadHash ||
        !sameId(document.result.organizationId, scope.organizationId) ||
        document.result.dataMode !== scope.dataMode ||
        !manifest.alternativeRevisions.some(
          (ref) => sameId(ref.id, alternative.id) && ref.payloadHash === alternative.payloadHash,
        )
      )
        throw integrity()
      for (const usageId of choice.resourceUsageRevisionIds) {
        const usage = await resources.getUsageRevision(scope, usageId)
        if (
          !usage ||
          !value.resourcePoolRevisionIds.some((id) => sameId(id, usage.poolRevisionId)) ||
          ![
            ...caseValue.targets,
            ...alternative.components.flatMap((c) => (c.target === null ? [] : [c.target])),
          ].some(
            (target) =>
              target.type === 'service' &&
              sameId(target.serviceRevisionId, usage.serviceRevisionId),
          )
        )
          throw integrity()
      }
    }
    return value
  }
}
