import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { requireTcaLedgerReadAccess } from '@/application/tca/ledger-read-access'
import { createSyntheticCompanyRegistryPorts } from './synthetic-company-registry-ports'
import { createReadonlyQuerySnapshot } from './readonly-query-snapshot'
import { requireTcaEvidenceAccess } from '@/application/tca/evidence-access'
import {
  createDecisionFollowupReadPorts,
  createDecisionFollowupWritePorts,
  type DecisionFollowupInfrastructureDependencies,
} from './decision-followup-ports'
import { createDecisionMonitorPorts } from './decision-monitor-ports'
import { DrizzleDecisionWorkItemReader } from './repositories/decision-work-item-reader'
import { DrizzleDecisionWorkSignalStore } from './repositories/decision-work-signal-store'
import {
  evidenceTargets,
  requireEvidenceReferenceAccess,
} from '@/application/enterprise/evidence-reference-access'
import {
  decisionEvidenceDataKind,
  resolveDecisionTargetReferences,
} from '@/application/enterprise/decision-target-access'
import { DrizzleEnterpriseReviewReader } from './repositories/enterprise-review-reader'
import 'server-only'
import { sql } from 'drizzle-orm'
import type {
  EnterpriseObservationUnitOfWork,
  ObservationReadPorts,
  ObservationTransactionalPorts,
  ObservationReferenceReader,
  ObservationSourceRightsReader,
} from '@/application/enterprise/ports/observation-unit-of-work'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import {
  assertEnterpriseUuid,
  type EnterpriseScope,
  type EnterpriseSourceKind,
} from '@/domain/enterprise/context'
import { enterpriseEvidenceScopeKey } from '@/domain/enterprise/evidence-source'
import { decideEnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import { summarizeOutcomeMeasurements } from '@/domain/enterprise/measurement'
import type { EnterpriseDataKind, EnterpriseDataReference } from '@/application/enterprise/access'
import type { PlatformDatabase } from './repositories/platform-database'
import type { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { DrizzleEnterpriseEvidenceRepository } from './repositories/enterprise-evidence-repository'
import { DrizzleEnterpriseObservationRepository } from './repositories/enterprise-observation-repository'
import {
  createEnterpriseReadPorts,
  createEnterpriseTransactionalPorts,
} from './enterprise-unit-of-work'

const sourceDataKind = (kind: EnterpriseSourceKind): EnterpriseDataKind =>
  kind === 'organization_invoice'
    ? 'billing'
    : kind === 'labor_record' || kind === 'telemetry'
      ? 'measurement'
      : kind === 'commercial_contract'
        ? 'commercial_contract'
        : 'organization_reference'

/** 조직·mode의 실제 고정 source와 현재 head를 확인한다. 과거 조회는 processing 권리를 요구하지 않는다. */
export class DrizzleObservationSourceRightsReader implements ObservationSourceRightsReader {
  constructor(private readonly evidence: DrizzleEnterpriseEvidenceRepository) {}
  async current(
    scope: EnterpriseScope,
    id: string,
    purpose: 'read' | 'process' | 'internal_report' = 'process',
  ) {
    assertEnterpriseUuid(id)
    const context = { ...scope, scope: 'organization' as const }
    const source = await this.evidence.getSourceRevision(context, id)
    const control = await this.evidence.getSourceControl(context, id)
    if (!source || !control) throw new PlatformError('NOT_FOUND')
    if (control.currentRightsRevisionId === null) throw new PlatformError('VALIDATION_REQUIRED')
    if (
      control.state === 'access_restricted' ||
      (purpose === 'process' && control.state !== 'available')
    )
      throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    const rights = await this.evidence.getRightsRevision(context, control.currentRightsRevisionId)
    if (!rights || rights.sourceRevisionId !== source.id || rights.sourceKind !== source.sourceKind)
      throw new PlatformError('INTEGRITY_VIOLATION')
    return rights
  }
}

/** 등록한 typed reader로 같은 서비스의 고정 대상을 대사한다. */
export class DrizzleObservationReferenceReader implements ObservationReferenceReader {
  private readonly references = new Map<string, EnterpriseDataReference>()
  isolated() {
    return new DrizzleObservationReferenceReader(
      this.database,
      this.ports,
      this.observations,
      this.evidence,
      this.supplyChainReader,
    )
  }
  requiredReadReferences() {
    return [...this.references.values()]
  }
  constructor(
    private readonly database: PlatformDatabase,
    private readonly ports: EnterpriseReadPorts,
    private readonly observations: DrizzleEnterpriseObservationRepository,
    private readonly evidence: DrizzleEnterpriseEvidenceRepository,
    private readonly supplyChainReader?: Partial<
      Pick<EnterpriseDecisions, 'readSupplyChainEvaluationInSnapshot'>
    >,
  ) {}
  private async access(context: RequestContext, scope: EnterpriseScope, kind?: EnterpriseDataKind) {
    if (kind !== undefined)
      this.references.set(`${scope.organizationId}:${kind}`, {
        kind: 'organization',
        organizationId: scope.organizationId,
        dataKind: kind,
      })
    await this.ports.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
      references:
        kind === undefined
          ? []
          : [{ kind: 'organization', organizationId: scope.organizationId, dataKind: kind }],
    })
  }
  private async evidenceTarget(
    scope: EnterpriseScope,
    serviceId: string,
    id: string,
    sourceId = false,
  ) {
    const scopeKey = enterpriseEvidenceScopeKey({ ...scope, scope: 'organization' })
    const result = await this.database.execute(
      sql`select a.id as applicability_id,a.evidence_revision_id,a.target_revision_id from enterprise_applicability_revisions a join enterprise_evidence_revisions e on e.scope_key=a.evidence_scope_key and e.id=a.evidence_revision_id where a.scope_key=${scopeKey} and a.target_type='business_service' and a.target_entity_id=${serviceId} and a.status<>'not_applicable' and ${sourceId ? sql`e.source_revision_id=${id}` : sql`e.id=${id}`} order by a.id limit 1`,
    )
    const row = result.rows[0]
    if (!row) return null
    return this.evidence.readFixedEvidenceBinding(
      { ...scope, scope: 'organization' },
      String(row.evidence_revision_id),
      String(row.applicability_id),
      String(row.target_revision_id),
    )
  }
  private async caseAccess(
    context: RequestContext,
    scope: EnterpriseScope,
    caseRevisionId: string,
    purpose: 'read' | 'process' | 'internal_report',
  ) {
    const owner = await this.ports.cases.getRevision(scope, caseRevisionId)
    if (!owner) throw new PlatformError('NOT_FOUND')
    const references = [
      ...(await resolveDecisionTargetReferences(this.ports, scope, owner.targets, {
        context,
        purpose: purpose === 'process' ? 'process' : 'read',
      })),
    ]
    for (const alternative of await this.ports.cases.listAlternativeRevisions(scope, owner.id)) {
      await requireEvidenceReferenceAccess(
        this.ports,
        context,
        scope,
        alternative.evidence,
        evidenceTargets([
          ...owner.targets,
          ...alternative.components.flatMap((component) =>
            component.target ? [component.target] : [],
          ),
        ]),
        purpose,
      )
      references.push(
        ...alternative.evidence.map((ref): EnterpriseDataReference =>
          ref.scope === 'public'
            ? { kind: 'public' }
            : {
                kind: 'organization',
                organizationId: ref.organizationId,
                dataKind: decisionEvidenceDataKind(ref.dataType),
              },
        ),
      )
    }
    for (const ref of references) this.references.set(JSON.stringify(ref), ref)
    await this.ports.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
      references,
    })
  }
  private async evaluationAccess(
    context: RequestContext,
    scope: EnterpriseScope,
    kind: 'tca' | 'economic' | 'decision',
    id: string,
    purpose: 'read' | 'process' | 'internal_report',
  ) {
    const reader = new DrizzleEnterpriseReviewReader(this.database, this.ports, this.observations)
    const packet = await reader.getFixed(scope, kind, id)
    if (!packet) throw new PlatformError('INTEGRITY_VIOLATION')
    for (const ref of packet.references) this.references.set(JSON.stringify(ref), ref)
    await this.ports.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
      references: packet.references,
    })
    if (purpose === 'process')
      await reader.requireSourceUses(
        packet,
        ['read', 'process', 'internal_report'],
        context.now.toISOString(),
        context,
      )
    else {
      await reader.requireSourceUses(
        packet,
        purpose === 'internal_report' ? ['read', 'internal_report'] : ['read'],
        context.now.toISOString(),
        context,
      )
      for (const source of packet.sources) {
        const control = await this.evidence.getSourceControl(
          source.context,
          source.sourceRevisionId,
        )
        const rights = control?.currentRightsRevisionId
          ? await this.evidence.getRightsRevision(source.context, control.currentRightsRevisionId)
          : null
        if (
          !rights ||
          control?.state === 'access_restricted' ||
          !decideEnterpriseSourceUse(rights, 'read', context.now.toISOString()).allowed
        )
          throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      }
    }
  }
  async require(
    scope: EnterpriseScope,
    serviceId: string,
    kind: 'target_revision' | 'evaluation_run' | 'value_evidence',
    id: string,
    context?: RequestContext,
    purpose: 'read' | 'process' | 'internal_report' = 'process',
  ): Promise<void> {
    if (!context) throw new PlatformError('INTEGRITY_VIOLATION')
    assertEnterpriseUuid(id)
    await this.access(context, scope)
    if (!(await this.ports.services.getById(scope, serviceId))) throw new PlatformError('NOT_FOUND')
    if (kind === 'evaluation_run' || kind === 'target_revision') {
      const tca = await this.ports.tcaEvaluations.getById(scope, id)
      if (tca) {
        const boundary = await this.ports.costLedgers.getBoundaryRevision(
          scope,
          tca.document.inputManifest.boundaryRevisionId,
        )
        if (boundary?.target.type !== 'service' || boundary.target.serviceId !== serviceId)
          throw new PlatformError('NOT_FOUND')
        await this.access(context, scope, 'billing')
        await this.evaluationAccess(context, scope, 'tca', id, purpose)
        return
      }
      const economic = await this.observations.getRevision(scope, 'economic_evaluation', id)
      if (economic) {
        if (economic.serviceId !== serviceId) throw new PlatformError('NOT_FOUND')
        for (const data of ['billing', 'measurement', 'value'] as const)
          await this.access(context, scope, data)
        await this.evaluationAccess(context, scope, 'economic', id, purpose)
        return
      }
      const decision =
        (await this.ports.evaluations.getById(scope, id)) ??
        (await this.ports.evaluations.getWorkflowById(scope, id))
      if (decision) {
        const fixed = await this.ports.cases.getRevision(scope, decision.caseRevisionId)
        if (
          !fixed ||
          fixed.targets.length === 0 ||
          !fixed.targets.every(
            (target) => target.type === 'service' && target.serviceId === serviceId,
          )
        )
          throw new PlatformError('NOT_FOUND')
        await this.access(context, scope, 'billing')
        await this.access(context, scope, 'measurement')
        await this.evaluationAccess(context, scope, 'decision', id, purpose)
        return
      }
      const supplyChain = await this.ports.evaluations.getSupplyChainById?.(scope, id)
      if (supplyChain) {
        const fixed = await this.ports.cases.getRevision(scope, supplyChain.caseRevisionId)
        if (
          !fixed ||
          fixed.targets.length === 0 ||
          !fixed.targets.every(
            (target) => target.type === 'service' && target.serviceId === serviceId,
          )
        )
          throw new PlatformError('NOT_FOUND')
        if (!this.supplyChainReader?.readSupplyChainEvaluationInSnapshot)
          throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
        await this.access(context, scope, 'billing')
        await this.access(context, scope, 'measurement')
        await this.caseAccess(context, scope, fixed.id, purpose)
        const checked = await this.supplyChainReader.readSupplyChainEvaluationInSnapshot(
          context,
          { scope, caseId: fixed.entityId, evaluationRunId: id },
          this.ports,
          purpose === 'process' ? 'process' : 'read',
        )
        if (checked.document.fingerprint !== supplyChain.document.fingerprint)
          throw new PlatformError('FINGERPRINT_CHANGED')
        for (const wrapper of checked.document.inputManifest.input.canonicalInput.capacity ?? []) {
          const ref = wrapper.sourceRef
          const accessRef: EnterpriseDataReference =
            ref.scope === 'public'
              ? { kind: 'public' }
              : {
                  kind: 'organization',
                  organizationId: ref.organizationId,
                  dataKind: decisionEvidenceDataKind(ref.dataType),
                }
          this.references.set(JSON.stringify(accessRef), accessRef)
        }
        return
      }
      if (kind === 'evaluation_run') throw new PlatformError('NOT_FOUND')
    }
    if (kind === 'target_revision') {
      const service = await this.ports.services.getRevision(scope, id)
      if (service) {
        if (service.entityId !== serviceId) throw new PlatformError('NOT_FOUND')
        return
      }
      const fixed = await this.ports.cases.getRevision(scope, id)
      if (fixed) {
        if (
          fixed.targets.length === 0 ||
          !fixed.targets.every(
            (target) => target.type === 'service' && target.serviceId === serviceId,
          )
        )
          throw new PlatformError('NOT_FOUND')
        await this.caseAccess(context, scope, fixed.id, purpose)
        return
      }
      const alternative = await this.ports.cases.getAlternativeRevision(scope, id)
      if (alternative) {
        const c = await this.ports.cases.getRevision(scope, alternative.caseRevisionId)
        if (
          !c ||
          c.targets.length === 0 ||
          !c.targets.every((target) => target.type === 'service' && target.serviceId === serviceId)
        )
          throw new PlatformError('NOT_FOUND')
        await this.caseAccess(context, scope, c.id, purpose)
        return
      }
    }
    if (kind === 'value_evidence' || kind === 'target_revision') {
      const ledger = await this.ports.costLedgers.getLedgerRevision(scope, id)
      if (ledger) {
        const boundary = await this.ports.costLedgers.getBoundaryRevision(
          scope,
          ledger.boundaryRevisionId,
        )
        if (boundary?.target.type !== 'service' || boundary.target.serviceId !== serviceId)
          throw new PlatformError('NOT_FOUND')
        await this.access(context, scope, 'billing')
        if (purpose === 'internal_report')
          await requireTcaLedgerReadAccess(
            this.ports,
            context,
            boundary,
            ledger,
            new NodeSha256Hasher(),
            purpose,
          )
        else await requireTcaEvidenceAccess(this.ports, context, boundary, ledger.lines, purpose)
        return
      }
    }
    const dataset = await this.ports.measurements.getDatasetRevision(scope, id)
    if (dataset) {
      if (dataset.serviceId !== serviceId) throw new PlatformError('NOT_FOUND')
      await this.access(context, scope, 'measurement')
      const source = await this.ports.measurements.getImport(scope, dataset.sourceImportId)
      if (!source) throw new PlatformError('INTEGRITY_VIOLATION')
      const rights = await new DrizzleObservationSourceRightsReader(this.evidence).current(
        scope,
        source.sourceRevisionId,
        purpose,
      )
      const uses =
        purpose === 'process'
          ? (['read', 'process', 'internal_report'] as const)
          : purpose === 'internal_report'
            ? (['read', 'internal_report'] as const)
            : (['read'] as const)
      if (
        !uses.every(
          (use) => decideEnterpriseSourceUse(rights, use, context.now.toISOString()).allowed,
        )
      )
        throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      return
    }
    const binding =
      (await this.evidenceTarget(scope, serviceId, id)) ??
      (kind === 'target_revision' ? await this.evidenceTarget(scope, serviceId, id, true) : null)
    if (!binding) throw new PlatformError('NOT_FOUND')
    await this.access(context, scope, sourceDataKind(binding.source.sourceKind))
    if (purpose === 'internal_report')
      await this.evidence.requireCurrentRights(
        binding.source.context,
        binding.source.id,
        ['read', 'internal_report'],
        context.now.toISOString(),
      )
    if (purpose === 'process')
      await this.evidence.requireCurrentRights(
        binding.source.context,
        binding.source.id,
        ['read', 'process', 'internal_report'],
        context.now.toISOString(),
      )
    else {
      const control = await this.evidence.getSourceControl(
        binding.source.context,
        binding.source.id,
      )
      const rights = control?.currentRightsRevisionId
        ? await this.evidence.getRightsRevision(
            binding.source.context,
            control.currentRightsRevisionId,
          )
        : null
      if (
        !rights ||
        control?.state === 'access_restricted' ||
        !decideEnterpriseSourceUse(rights, 'read', context.now.toISOString()).allowed
      )
        throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    }
  }
  async reviewData(
    context: RequestContext,
    scope: EnterpriseScope,
    serviceId: string,
    id: string,
    condition: Parameters<NonNullable<ObservationReferenceReader['reviewData']>>[4],
  ) {
    await this.require(scope, serviceId, 'target_revision', id, context, 'read')
    if (condition.kind === 'evidence_event') {
      const binding =
        (await this.evidenceTarget(scope, serviceId, id)) ??
        (await this.evidenceTarget(scope, serviceId, id, true))
      if (!binding) return {}
      const control = await this.evidence.getSourceControl(
        binding.source.context,
        binding.source.id,
      )
      if (control?.state === 'withdrawn') return { event: 'withdrawn' }
      if (control?.state === 'superseded') return { event: 'corrected' }
      if (control?.currentStateRevisionId) {
        const state = await this.evidence.getSourceState(
          binding.source.context,
          control.currentStateRevisionId,
        )
        if (state?.reasonCode === 'SOURCE_REJECTED') return { event: 'rejected' }
      }
      return {}
    }
    if (
      condition.kind === 'metric' &&
      ['valid_outcomes', 'completion_count'].includes(condition.metric)
    ) {
      const dataset = await this.ports.measurements.getDatasetRevision(scope, id)
      if (!dataset || dataset.measurementKind !== 'outcome') return {}
      const definition = await this.ports.measurements.getOutcomeDefinition(
        scope,
        dataset.definitionRevisionId,
      )
      if (!definition) throw new PlatformError('INTEGRITY_VIOLATION')
      const summary = summarizeOutcomeMeasurements(dataset, definition)
      return summary.status === 'calculated'
        ? {
            metric: {
              metric: condition.metric,
              value: summary.value,
              period: dataset.period,
              unit: definition.unit,
            },
          }
        : {}
    }
    return {}
  }
}

/** 이미 시작한 부모 transaction에서 쓴다. 이 함수는 새 transaction을 만들지 않는다. */
export function createObservationTransactionalPorts(
  db: PlatformDatabase,
  followupDependencies?: DecisionFollowupInfrastructureDependencies,
): ObservationTransactionalPorts {
  const common = createEnterpriseTransactionalPorts(db)
  const observations = new DrizzleEnterpriseObservationRepository(db, true)
  const evidence = new DrizzleEnterpriseEvidenceRepository(db, true)
  const native: ObservationTransactionalPorts = {
    ...common,
    syntheticCompanyRegistry: createSyntheticCompanyRegistryPorts(db),
    workItems: new DrizzleDecisionWorkItemReader(db, true),
    workSignals: new DrizzleDecisionWorkSignalStore(db, true),
    observations,
    observationRights: new DrizzleObservationSourceRightsReader(evidence),
    observationReferences: new DrizzleObservationReferenceReader(
      db,
      common,
      observations,
      evidence,
      followupDependencies?.decisions,
    ),
  }
  if (!followupDependencies) return native
  const ports = { ...native, ...createDecisionFollowupWritePorts(db, native, followupDependencies) }
  if (!followupDependencies.monitorSamplesEnabled) return ports
  const monitor = createDecisionMonitorPorts(db, ports, followupDependencies)
  return {
    ...ports,
    decisionMonitors: monitor.registration,
    followupComparisons: { ...ports.followupComparisons, sampleConsumer: monitor.sampleConsumer },
  }
}

export class DrizzleEnterpriseObservationUnitOfWork implements EnterpriseObservationUnitOfWork {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly followupDependencies?: DecisionFollowupInfrastructureDependencies,
  ) {}
  readSnapshot<T>(work: (tx: ObservationReadPorts) => Promise<T>): Promise<T> {
    return this.database.transaction(async (transaction) => {
      const transactionDb = transaction as unknown as PlatformDatabase
      await transactionDb.execute(sql`set transaction isolation level repeatable read read only`)
      const snapshot = createReadonlyQuerySnapshot(transactionDb)
      const db = snapshot.database
      try {
        const common = createEnterpriseReadPorts(db)
        const observations = new DrizzleEnterpriseObservationRepository(db, false)
        const evidence = new DrizzleEnterpriseEvidenceRepository(db)
        const ports: ObservationReadPorts = {
          ...common,
          workItems: new DrizzleDecisionWorkItemReader(db),
          workSignals: new DrizzleDecisionWorkSignalStore(db),
          observations: {
            getRevision: observations.getRevision.bind(observations),
            current: observations.current.bind(observations),
            findSignal: observations.findSignal.bind(observations),
            getRevenueImport: observations.getRevenueImport.bind(observations),
          },
          observationRights: new DrizzleObservationSourceRightsReader(evidence),
          observationReferences: new DrizzleObservationReferenceReader(
            db,
            common,
            observations,
            evidence,
            this.followupDependencies?.decisions,
          ),
        }
        return await work(
          this.followupDependencies
            ? { ...ports, ...createDecisionFollowupReadPorts(db, ports, this.followupDependencies) }
            : ports,
        )
      } finally {
        snapshot.close()
      }
    })
  }
  writeSnapshot<T>(work: (tx: ObservationTransactionalPorts) => Promise<T>): Promise<T> {
    return this.database.transaction(async (transaction) => {
      const db = transaction as unknown as PlatformDatabase
      await db.execute(sql`set transaction isolation level repeatable read read write`)
      return work(createObservationTransactionalPorts(db, this.followupDependencies))
    })
  }
  run<T>(work: (tx: ObservationTransactionalPorts) => Promise<T>) {
    return this.writeSnapshot(work)
  }
}
