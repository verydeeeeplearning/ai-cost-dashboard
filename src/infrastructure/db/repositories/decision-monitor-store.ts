import 'server-only'
import { sql } from 'drizzle-orm'
import { createHash } from 'node:crypto'
import type { PlatformDatabase } from './platform-database'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionFollowupSample } from '@/application/enterprise/dtos/decision-followup-sample'
import type {
  DecisionMonitorCapture,
  DecisionMonitorSpecification,
} from '@/application/enterprise/dtos/decision-monitor-samples'
import type { DecisionMonitorSampleTransaction } from '@/application/enterprise/ports/decision-monitor-samples'
import type { DecisionMonitorSelector } from '@/application/enterprise/ports/decision-monitor-selector'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import { ManageDecisionWorkSignals } from '@/application/enterprise/use-cases/manage-decision-work-signals'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { decisionMonitorSchema } from '@/infrastructure/persistence/decision-monitor-schema'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { assessDecisionMonitorSourceContinuity } from '@/application/enterprise/use-cases/assess-decision-monitor-source-continuity'
const digest = (v: unknown) => createHash('sha256').update(canonicalJson(v)).digest('hex')
export function decisionMonitorPolicyHash(v: DecisionMonitorSpecification) {
  const { payloadHash, ...policy } = v.policy
  void payloadHash
  return digest({
    ...policy,
    conditionPayloadHash: v.conditionPayloadHash,
    cohort: v.cohort,
    majorCondition: v.majorCondition,
  })
}
/** 호출자의 write transaction에서 현재 권리와 condition head를 잠그고 저장합니다. */
export class DrizzleDecisionMonitorStore
  implements Omit<DecisionMonitorSampleTransaction, 'readSample'>, DecisionMonitorSelector
{
  constructor(
    private readonly db: PlatformDatabase,
    private readonly context: RequestContext,
    private readonly tx: ObservationTransactionalPorts,
    private readonly signals: ManageDecisionWorkSignals,
  ) {}
  private parse(row: Record<string, unknown>): DecisionMonitorSpecification {
    const parsed = decisionMonitorSchema.safeParse(row.specification)
    if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
    const v = parsed.data
    if (
      v.id !== row.id ||
      v.organizationId !== row.organization_id ||
      v.dataMode !== row.data_mode ||
      v.serviceId !== row.service_id ||
      v.conditionRevisionId !== row.condition_revision_id ||
      v.policy.payloadHash !== row.policy_hash ||
      digest(v) !== row.payload_hash ||
      decisionMonitorPolicyHash(v) !== v.policy.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return v
  }
  async readMonitor(scope: EnterpriseScope, id: string) {
    const r = await this.db.execute(
      sql`select * from enterprise_decision_monitors where organization_id=${scope.organizationId}::uuid and data_mode=${scope.dataMode} and id=${id}::uuid`,
    )
    return r.rows[0] ? this.parse(r.rows[0]) : null
  }
  async requireCurrentProcessing(
    c: RequestContext,
    scope: EnterpriseScope,
    id: string,
    sample?: DecisionFollowupSample,
  ) {
    await this.tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.write',
    })
    const m = await this.readMonitor(scope, id)
    if (!m) throw new PlatformError('NOT_FOUND')
    const evaluation =
      (await this.tx.evaluations.getWorkflowById(scope, m.targetRevisionId)) ??
      (await this.tx.evaluations.getSupplyChainById?.(scope, m.targetRevisionId))
    const decisionCase = evaluation
      ? await this.tx.cases.getRevision(scope, evaluation.caseRevisionId)
      : null
    if (
      !evaluation ||
      !decisionCase ||
      !decisionCase.targets.some((t) => t.type === 'service' && t.serviceId === m.serviceId)
    )
      throw new PlatformError('NOT_FOUND')
    const r = await this.db.execute(
      sql`select r.payload_hash,r.payload from observation_entities e join observation_revisions r on r.id=e.current_revision_id where e.organization_id=${scope.organizationId}::uuid and e.data_mode=${scope.dataMode} and e.service_id=${m.serviceId}::uuid and e.record_kind='review_condition' and e.current_revision_id=${m.conditionRevisionId}::uuid for update of e`,
    )
    if (!r.rows[0]) throw new PlatformError('STALE_REVISION')
    const row = r.rows[0],
      payload = row.payload as { condition?: unknown; targetRevisionId?: string }
    if (
      row.payload_hash !== m.conditionPayloadHash ||
      payload.targetRevisionId !== m.targetRevisionId ||
      canonicalJson(payload.condition) !== canonicalJson(m.condition)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await this.tx.observationReferences.require(
      scope,
      m.serviceId,
      'target_revision',
      m.targetRevisionId,
      c,
      'process',
    )
    await this.tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.write',
      references: this.tx.observationReferences.requiredReadReferences?.() ?? [],
    })
    if (
      sample &&
      (sample.serviceId !== m.serviceId ||
        sample.organizationId !== scope.organizationId ||
        sample.dataMode !== scope.dataMode)
    )
      throw new PlatformError('NOT_FOUND')
    if (sample) {
      const comparison = await this.tx.followupComparisons?.comparisons.getById(
        scope,
        sample.sourceComparisonId,
      )
      if (
        !comparison ||
        comparison.evaluationRunId !== m.targetRevisionId ||
        comparison.payloadHash !== sample.sourceComparisonHash
      )
        throw new PlatformError('NOT_FOUND')
    }
  }
  async currentForSample(
    c: RequestContext,
    scope: EnterpriseScope,
    sample: DecisionFollowupSample,
  ) {
    await this.tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.write',
    })
    const r = await this.db.execute(
      sql`select m.* from enterprise_decision_monitors m join observation_entities e on e.current_revision_id=m.condition_revision_id and e.organization_id=m.organization_id and e.data_mode=m.data_mode and e.service_id=m.service_id join enterprise_decision_followup_comparisons cp on cp.id=${sample.sourceComparisonId}::uuid and cp.organization_id=m.organization_id and cp.data_mode=m.data_mode and cp.service_id=m.service_id and cp.evaluation_run_id=(m.specification->>'targetRevisionId')::uuid where m.organization_id=${scope.organizationId}::uuid and m.data_mode=${scope.dataMode} and m.service_id=${sample.serviceId}::uuid and m.specification->'condition'->>'metric'=${sample.metric} order by m.id limit 100`,
    )
    if (r.rows.length === 100) throw new PlatformError('VALIDATION_BLOCKED')
    return r.rows.map((row) => this.parse(row).id)
  }
  async hasEconomicSample(_scope: EnterpriseScope, id: string, policy: string, key: string) {
    const r = await this.db.execute(
      sql`select 1 from enterprise_decision_monitor_samples where monitor_id=${id}::uuid and policy_hash=${policy} and economic_sample_key=${key}`,
    )
    return r.rows.length !== 0
  }
  assessContinuity(scope: EnterpriseScope, sample: DecisionFollowupSample, normalSince: string) {
    return assessDecisionMonitorSourceContinuity(this.tx, scope, sample, normalSince)
  }
  async readState(c: RequestContext, scope: EnterpriseScope, key: string) {
    const prior = await this.tx.workSignals?.find(scope, key)
    if (!prior) return null
    if (prior.version !== 3) throw new PlatformError('INTEGRITY_VIOLATION')
    await this.signals.requireSourceAccess(
      c,
      scope,
      prior.sources.map((s) => s.revisionId),
      this.tx,
      'process',
      prior,
    )
    return {
      revisionId: prior.workflowRevisionId,
      generation: prior.generation,
      occurrence: prior.occurrence,
    }
  }
  async append(capture: DecisionMonitorCapture) {
    await this.requireCurrentProcessing(
      this.context,
      capture.monitor,
      capture.monitor.id,
      capture.sample,
    )
    const saved = await this.signals.captureSample(this.context, this.tx, capture)
    await this.db.execute(
      sql`insert into enterprise_decision_monitor_samples (monitor_id,policy_hash,economic_sample_key,workflow_revision_id,comparison_id,metric,observed_at) values (${capture.monitor.id}::uuid,${capture.monitor.policy.payloadHash},${capture.sample.economicSampleKey},${saved.workflowRevisionId}::uuid,${capture.sample.sourceComparisonId}::uuid,${capture.sample.metric},${capture.sample.observedAt}::timestamptz)`,
    )
  }
  async register(c: RequestContext, specification: DecisionMonitorSpecification) {
    const parsed = decisionMonitorSchema.safeParse(specification)
    if (
      !parsed.success ||
      decisionMonitorPolicyHash(specification) !== specification.policy.payloadHash
    )
      throw new PlatformError('VALIDATION_FAILED')
    const actor = await this.tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: specification.organizationId,
      action: 'enterprise.write',
    })
    const existing = await this.readMonitor(specification, specification.id)
    if (existing) {
      if (canonicalJson(existing) !== canonicalJson(specification))
        throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
      await this.requireCurrentProcessing(c, specification, specification.id)
      return existing
    }
    const condition = await this.tx.observations.getRevision(
      specification,
      'review_condition',
      specification.conditionRevisionId,
    )
    if (
      !condition ||
      condition.recordKind !== 'review_condition' ||
      condition.payloadHash !== specification.conditionPayloadHash ||
      condition.targetRevisionId !== specification.targetRevisionId ||
      canonicalJson(condition.condition) !== canonicalJson(specification.condition)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await this.tx.observationReferences.require(
      specification,
      specification.serviceId,
      'target_revision',
      specification.targetRevisionId,
      c,
      'process',
    )
    await this.db.execute(
      sql`insert into enterprise_decision_monitors (id,organization_id,data_mode,service_id,condition_revision_id,policy_hash,payload_hash,specification,created_at,created_by) values (${specification.id}::uuid,${specification.organizationId}::uuid,${specification.dataMode},${specification.serviceId}::uuid,${specification.conditionRevisionId}::uuid,${specification.policy.payloadHash},${digest(specification)},${JSON.stringify(specification)}::jsonb,${c.now.toISOString()}::timestamptz,${actor.userId}::uuid)`,
    )
    await this.requireCurrentProcessing(c, specification, specification.id)
    await recordAuditEvent(
      { ...c, actor },
      {
        organizationId: specification.organizationId,
        action: 'enterprise.decision_monitor_registered',
        targetId: specification.id,
        afterRevisionId: specification.id,
        details: {
          conditionRevisionId: specification.conditionRevisionId,
          policyHash: specification.policy.payloadHash,
          syntheticDependency: true,
        },
      },
      this.tx.audit,
    )
    return specification
  }
}
