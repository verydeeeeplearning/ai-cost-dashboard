import 'server-only'
import { sql } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseDataReference } from '@/application/enterprise/access'
import {
  enterpriseEvidenceDataReference,
  evidenceOrganizationContext,
} from '@/application/enterprise/evidence-access'
import type {
  EnterpriseReviewReader,
  EnterpriseReviewPacket,
  EnterpriseReviewSources,
  EnterpriseReviewObservationSources,
} from '@/application/enterprise/ports/enterprise-review-reader'
import type {
  EnterpriseReviewCandidate,
  EnterpriseReviewFilter,
  EnterpriseReviewSeek,
  EnterpriseReviewFixedRef,
  EnterpriseReviewReportKind,
  EnterpriseReviewStatus,
} from '@/application/enterprise/dtos/enterprise-reviews'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
  type EnterpriseEvidenceRef,
} from '@/domain/enterprise/context'
import { enterpriseEvidenceScopeKey } from '@/domain/enterprise/evidence-source'
import type { EnterpriseEvidenceContext } from '@/domain/enterprise/evidence-source'
import {
  decideEnterpriseSourceUse,
  type EnterpriseSourceUse,
} from '@/domain/enterprise/source-rights'
import type { PlatformDatabase } from './platform-database'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import { supportChargeSourceId } from '@/domain/tca/support-charge-revision'
import { tcaDecisionInputReferences } from '@/application/tca/decision-input-access'
import { readTcaSupportBindings } from '@/application/tca/fixed-support-charges'
import type { RequestContext } from '@/application/platform/request-context'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { RegisteredSupplyChainComparisonHydrator } from '@/application/enterprise/registered-supply-chain-hydrator'
import type { SupplyChainComparisonHydrator } from '@/application/enterprise/ports/supply-chain-comparison-hydrator'
import { decisionFactDataReferences } from '@/application/enterprise/decision-fact-access'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { createEnterpriseReadPorts, DrizzleEnterpriseUnitOfWork } from '../enterprise-unit-of-work'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { CryptoIdGenerator } from '@/infrastructure/system/system-services'
import { FixedEnterprisePublicObservationReader } from '@/infrastructure/enterprise/fixed-public-observation-reader'
const present = <T>(value: T | null | undefined): T => {
  if (value == null) throw new PlatformError('NOT_FOUND')
  return value
}
const iso = (value: unknown) => new Date(String(value)).toISOString()
interface Dependencies {
  syntheticDependency: boolean
  references: EnterpriseDataReference[]
  sources: { context: EnterpriseEvidenceContext; sourceRevisionId: string }[]
  engineRefs: EnterpriseReviewFixedRef[]
}
const accumulator = (): Dependencies => ({
  syntheticDependency: false,
  references: [],
  sources: [],
  engineRefs: [],
})

/** db·common·observations는 composition이 같은 transaction에서 구성하며 변경 포트를 보관하지 않는다. */
export class DrizzleEnterpriseReviewReader implements EnterpriseReviewReader {
  constructor(
    private readonly database: PlatformDatabase,
    private readonly common: EnterpriseReviewSources,
    private readonly observations: EnterpriseReviewObservationSources | null = null,
    private readonly supplyChainHydrator: SupplyChainComparisonHydrator = new RegisteredSupplyChainComparisonHydrator(
      { hasher: new NodeSha256Hasher() },
    ),
  ) {}
  async listCandidates(
    scope: EnterpriseScope,
    filter: EnterpriseReviewFilter,
    after: EnterpriseReviewSeek | null,
    asOf: string,
    limit: number,
  ) {
    assertEnterpriseScope(scope)
    if (!Number.isInteger(limit) || limit < 1 || limit > 100)
      throw new PlatformError('VALIDATION_FAILED')
    const rows = await this.database.execute(sql`with candidates as (
      select e.organization_id,e.data_mode,'portfolio:'||e.id::text as key,e.created_at,'portfolio' as target_kind,r.entity_id as target_id,r.id as revision_id,r.payload->>'name' as name,r.period_start,r.period_end,r.time_zone,r.currency,'portfolio' as report_kind,e.id as run_id
      from enterprise_portfolio_evaluations e join enterprise_portfolio_revisions r on (r.organization_id,r.data_mode,r.id)=(e.organization_id,e.data_mode,e.portfolio_revision_id)
      union all
      select e.organization_id,e.data_mode,'decision:'||e.id::text,e.created_at,'decision_case',r.case_id,r.id,r.name,r.period_start,r.period_end,r.time_zone,r.currency,'decision',e.id
      from enterprise_decision_evaluations e join enterprise_decision_case_revisions r on (r.organization_id,r.data_mode,r.id)=(e.organization_id,e.data_mode,e.case_revision_id)
      union all
      select e.organization_id,e.data_mode,'tca:'||e.id::text,e.created_at,case when r.target_type='service' then 'business_service' else 'project' end,coalesce(r.service_id,r.project_id),coalesce(r.service_revision_id,r.id),'고정 TCA 검토',r.period_start,r.period_end,r.time_zone,r.reporting_currency,'tca',e.id
      from tca_evaluations e join tca_boundary_revisions r on (r.organization_id,r.data_mode,r.id)=(e.organization_id,e.data_mode,e.boundary_revision_id)
      union all
      select e.organization_id,e.data_mode,'economic:'||e.id::text,e.created_at,'business_service',e.service_id,e.id,'고정 경제성 검토',(e.payload->'document'->'period'->>'start')::timestamptz,(e.payload->'document'->'period'->>'end')::timestamptz,e.payload->'document'->'period'->>'timeZone',e.payload->'document'->>'currency','economic',e.id
      from observation_revisions e where e.record_kind='economic_evaluation'
      union all
      select e.organization_id,e.data_mode,'service:'||e.id::text,e.created_at,'business_service',e.id,r.id,r.name,r.period_start,r.period_end,r.payload->'effectivePeriod'->>'timeZone',null,null,null
      from business_services e join business_service_revisions r on (r.organization_id,r.data_mode,r.id)=(e.organization_id,e.data_mode,e.current_revision_id)
      union all
      select e.organization_id,e.data_mode,'resource:'||e.id::text,e.created_at,'resource_pool',e.id,r.id,r.payload->>'name',r.period_start,r.period_end,r.time_zone,r.currency,null,null
      from enterprise_resource_pools e join enterprise_resource_pool_revisions r on (r.organization_id,r.data_mode,r.id)=(e.organization_id,e.data_mode,e.current_revision_id)
      union all
      select e.organization_id,e.data_mode,'contract:'||e.id::text,e.created_at,'commercial_contract',e.id,r.id,coalesce(r.payload->>'name',r.payload->>'supplier',e.id::text),r.period_start,r.period_end,r.time_zone,r.currency,null,null
      from enterprise_commercial_contracts e join enterprise_commercial_contract_revisions r on (r.organization_id,r.data_mode,r.id)=(e.organization_id,e.data_mode,e.current_revision_id)
    ) select * from candidates where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and created_at<=${new Date(asOf)}
    ${filter.targetKind === null ? sql`` : sql`and target_kind=${filter.targetKind}`}
    ${filter.period === null ? sql`` : sql`and period_start<${new Date(filter.period.end)} and period_end>${new Date(filter.period.start)} and time_zone=${filter.period.timeZone}`}
    ${after === null ? sql`` : sql`and (created_at<${new Date(after.createdAt)} or (created_at=${new Date(after.createdAt)} and key collate "C">${after.key} collate "C"))`}
    order by created_at desc,key collate "C" asc limit ${limit}`)
    return rows.rows.map((r) => this.candidate(r))
  }
  private candidate(r: Record<string, unknown>): EnterpriseReviewCandidate {
    return {
      key: String(r.key),
      createdAt: iso(r.created_at),
      targetKind: r.target_kind as EnterpriseReviewCandidate['targetKind'],
      targetId: String(r.target_id),
      revisionId: String(r.revision_id),
      name: String(r.name ?? r.target_id),
      period: { start: iso(r.period_start), end: iso(r.period_end), timeZone: String(r.time_zone) },
      currency: r.currency === null ? null : String(r.currency),
      report:
        r.report_kind === null
          ? null
          : { kind: r.report_kind as EnterpriseReviewReportKind, runId: String(r.run_id) },
    }
  }
  async getCandidate(scope: EnterpriseScope, key: string): Promise<EnterpriseReviewPacket | null> {
    const [kind, id, ...extra] = key.split(':')
    if (extra.length || !id) throw new PlatformError('VALIDATION_FAILED')
    assertEnterpriseUuid(id)
    if (['portfolio', 'decision', 'tca', 'economic'].includes(kind!))
      return this.getFixed(scope, kind as EnterpriseReviewReportKind, id)
    const repo =
      kind === 'service'
        ? this.common.services
        : kind === 'resource'
          ? this.common.resources
          : kind === 'contract'
            ? this.common.commercialContracts
            : null
    if (!repo) throw new PlatformError('VALIDATION_FAILED')
    const identity = await repo.getById(scope, id)
    if (!identity?.currentRevisionId) return null
    const revision = present(await repo.getRevision(scope, identity.currentRevisionId)),
      raw = revision as unknown as Record<string, unknown>
    const period = (
      'effectivePeriod' in revision ? revision.effectivePeriod : revision.period
    ) as EnterpriseReviewCandidate['period']
    const a = accumulator()
    await this.inspect(scope, [revision], [revision.id], a)
    if (kind === 'contract')
      a.references.push({
        kind: 'organization',
        organizationId: scope.organizationId,
        dataKind: 'commercial_contract',
      })
    return {
      candidate: {
        key,
        createdAt: identity.createdAt,
        targetKind:
          kind === 'service'
            ? 'business_service'
            : kind === 'resource'
              ? 'resource_pool'
              : 'commercial_contract',
        targetId: id,
        revisionId: revision.id,
        name: String(raw.name ?? raw.supplier ?? id),
        period,
        currency: typeof raw.currency === 'string' ? raw.currency : null,
        report: null,
      },
      status: identity.archivedAt ? 'archived' : 'draft',
      fixed: null,
      engineRefs: [],
      document: null,
      syntheticDependency:
        scope.dataMode === 'demo' || Boolean(raw.syntheticDependency) || a.syntheticDependency,
      references: a.references,
      sources: a.sources,
    }
  }
  async getFixed(
    scope: EnterpriseScope,
    kind: EnterpriseReviewReportKind,
    runId: string,
  ): Promise<EnterpriseReviewPacket | null> {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(runId)
    const a = accumulator()
    if (kind === 'portfolio') {
      const row = await this.common.portfolios.getEvaluation(scope, runId)
      if (!row) return null
      const revision = present(
          await this.common.portfolios.getRevision(scope, row.portfolioRevisionId),
        ),
        identity = present(await this.common.portfolios.getById(scope, revision.entityId))
      for (const choice of revision.choices) {
        const packet = present(await this.getFixed(scope, 'decision', choice.evaluationRunId))
        if (
          packet.fixed?.fingerprint !== choice.evaluationFingerprint ||
          packet.fixed.revisionId !== choice.caseRevisionId
        )
          throw new PlatformError('FINGERPRINT_CHANGED')
        a.syntheticDependency ||= packet.syntheticDependency
        a.references.push(...packet.references)
        a.sources.push(...packet.sources)
        a.engineRefs.push(...packet.engineRefs)
        for (const id of choice.resourceUsageRevisionIds) {
          const usage = present(await this.common.resources.getUsageRevision(scope, id)),
            source = present(await this.common.resources.getUsageSource(scope, usage.sourceUsageId))
          await this.inspect(scope, [usage, source], [usage.id, usage.poolRevisionId], a)
        }
      }
      for (const pinned of row.document.result.inputManifest.resourceRevisions) {
        const resource = present(await this.common.resources.getRevision(scope, pinned.id))
        if (resource.payloadHash !== pinned.payloadHash)
          throw new PlatformError('INTEGRITY_VIOLATION')
        await this.inspect(scope, [resource], [resource.id], a)
      }
      const fixed = this.fixed(kind, row.id, revision.id, row.document)
      let status: EnterpriseReviewStatus = identity.archivedAt
        ? 'archived'
        : identity.currentRevisionId !== revision.id
          ? 'revision_changed'
          : 'frozen'
      const head = await this.database.execute(
        sql`select decision_record_id from enterprise_portfolio_authorization_heads where organization_id=${scope.organizationId} and data_mode=${scope.dataMode} and portfolio_id=${identity.id}`,
      )
      const decisionId = head.rows[0]?.decision_record_id
      if (decisionId) {
        const decision = present(
          await this.common.portfolios.getDecision(scope, String(decisionId)),
        )
        if (decision.evaluationRunId === runId && status === 'frozen')
          status = decision.disposition ?? 'selected'
      }
      const authorization = await this.common.portfolios.getCurrentAuthorization(scope, identity.id)
      if (
        authorization?.evaluationRunId === runId &&
        status !== 'archived' &&
        status !== 'revision_changed'
      ) {
        const links = await this.common.budgetLinks.listAuthorizationLinks(scope, authorization.id)
        status = links.some((l) => l.status === 'linked') ? 'budget_linked' : 'authorized'
      }
      return {
        scope,
        candidate: {
          key: `portfolio:${runId}`,
          createdAt: row.createdAt,
          targetKind: 'portfolio',
          targetId: revision.entityId,
          revisionId: revision.id,
          name: revision.name,
          period: revision.period,
          currency: revision.currency,
          report: { kind, runId },
        },
        status,
        fixed,
        engineRefs: this.unique([fixed, ...a.engineRefs]),
        document: row.document,
        syntheticDependency: row.document.result.syntheticDependency || a.syntheticDependency,
        references: a.references,
        sources: a.sources,
      }
    }
    if (kind === 'decision') {
      const row =
        (await this.common.evaluations.getById(scope, runId)) ??
        (await this.common.evaluations.getWorkflowById(scope, runId)) ??
        (await this.common.evaluations.getSupplyChainById?.(scope, runId))
      if (!row) return null
      const revision = present(await this.common.cases.getRevision(scope, row.caseRevisionId)),
        identity = present(await this.common.cases.getById(scope, revision.entityId))
      const targets = revision.targets.map((t) =>
        t.type === 'service'
          ? t.serviceRevisionId
          : t.type === 'resource'
            ? t.resourceRevisionId
            : t.type === 'contract'
              ? t.contractRevisionId
              : t.portfolioRevisionId,
      )
      const caseInput =
        row.document.format === 'ai-cost-dashboard/token-supply-chain-evaluation'
          ? { alternativeRevisions: row.document.inputManifest.input.canonicalInput.alternatives }
          : 'caseInput' in row.document.result.inputManifest
            ? row.document.result.inputManifest.caseInput
            : row.document.result.inputManifest
      if (row.document.format === 'ai-cost-dashboard/decision-workflow-evaluation')
        for (const ref of row.document.result.inputManifest.tcaInputs) {
          const packet = present(await this.getFixed(scope, 'tca', ref.runId))
          if (
            packet.fixed?.fingerprint !== ref.fingerprint ||
            packet.fixed.inputHash !== ref.inputHash ||
            packet.fixed.resultHash !== ref.resultHash
          )
            throw new PlatformError('FINGERPRINT_CHANGED')
          a.references.push(...packet.references)
          a.sources.push(...packet.sources)
          a.engineRefs.push(...packet.engineRefs)
          a.syntheticDependency ||= packet.syntheticDependency
        }
      for (const pinned of caseInput.alternativeRevisions) {
        const alternative = present(
          await this.common.cases.getAlternativeRevision(scope, pinned.id),
        )
        if (alternative.payloadHash !== pinned.payloadHash)
          throw new PlatformError('INTEGRITY_VIOLATION')
        await this.inspect(scope, [alternative], [alternative.id, revision.id, ...targets], a)
        for (const component of alternative.components)
          if (component.execution) {
            if (component.execution.kind === 'calculation_run') {
              const packet = await this.common.fixedReferences.readCalculationRun(
                scope,
                component.execution,
              )
              if (packet.classification.status !== 'classified')
                throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
              a.references.push(...packet.dataReferences)
            } else {
              const packet = present(
                await this.getFixed(scope, 'economic', component.execution.economicEvaluationRunId),
              )
              if (packet.fixed?.resultHash !== component.execution.resultHash)
                throw new PlatformError('FINGERPRINT_CHANGED')
              a.syntheticDependency ||= packet.syntheticDependency
              a.references.push(...packet.references)
              a.sources.push(...packet.sources)
              a.engineRefs.push(...packet.engineRefs)
            }
          }
      }
      if (row.document.format === 'ai-cost-dashboard/token-supply-chain-evaluation') {
        const input = row.document.inputManifest.input
        if (
          input.caseRevisionId !== revision.id ||
          input.caseId !== revision.entityId ||
          input.organizationId !== scope.organizationId ||
          input.dataMode !== scope.dataMode ||
          canonicalJson(input.canonicalInput.caseRevision) !== canonicalJson(revision)
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        await this.inspect(
          scope,
          [input.canonicalInput.capacity],
          [revision.id, ...caseInput.alternativeRevisions.map((ref) => ref.id), ...targets],
          a,
        )
        for (const { packet } of input.canonicalInput.registeredResults)
          if (packet.binding) {
            const binding = packet.binding
            const source = present(
              await this.common.evidence.getSourceRevision(
                binding.sourceContext,
                binding.sourceRevisionId,
              ),
            )
            if (canonicalJson(source.context) !== canonicalJson(binding.sourceContext))
              throw new PlatformError('INTEGRITY_VIOLATION')
            a.sources.push({ context: source.context, sourceRevisionId: source.id })
            a.references.push(enterpriseEvidenceDataReference(source.context, source.sourceKind))
          }
        for (const row of input.canonicalInput.observationCosts)
          for (const ref of row.value.sourceRefs) {
            const captured = present(await this.common.facts?.getFact(scope, ref.sourceId, ref))
            if (
              captured.fact.payloadHash !== ref.payloadHash ||
              captured.fact.organizationId !== scope.organizationId ||
              captured.fact.dataMode !== scope.dataMode
            )
              throw new PlatformError('INTEGRITY_VIOLATION')
            a.references.push(...decisionFactDataReferences(scope, [captured.fact.kind]))
          }
      }
      const fixed = this.fixed(kind, row.id, revision.id, row.document),
        decision = await this.common.evaluations.getCurrentDecisionRecord(scope, revision.entityId)
      const status: EnterpriseReviewStatus = identity.archivedAt
        ? 'archived'
        : identity.currentRevisionId !== revision.id
          ? 'revision_changed'
          : decision?.evaluationRunId === runId
            ? decision.selectionType === 'defer'
              ? 'deferred'
              : decision.selectionType === 'select'
                ? 'selected'
                : 'validation_requested'
            : 'frozen'
      return {
        scope,
        candidate: {
          key: `decision:${runId}`,
          createdAt: row.createdAt,
          targetKind: 'decision_case',
          targetId: revision.entityId,
          revisionId: revision.id,
          name: revision.name,
          period: revision.period,
          currency: revision.currency,
          report: { kind, runId },
        },
        status,
        fixed,
        engineRefs: this.unique([fixed, ...a.engineRefs]),
        document: row.document,
        syntheticDependency: row.document.result.syntheticDependency || a.syntheticDependency,
        references: a.references,
        sources: a.sources,
      }
    }
    if (kind === 'tca') {
      const row = await this.common.tcaEvaluations.getById(scope, runId)
      if (!row) return null
      const d = row.document,
        boundary = present(
          await this.common.costLedgers.getBoundaryRevision(
            scope,
            d.inputManifest.boundaryRevisionId,
          ),
        ),
        ledger = present(
          await this.common.costLedgers.getLedgerRevision(scope, d.inputManifest.ledgerRevisionId),
        )
      if (
        boundary.payloadHash !== d.inputManifest.boundaryHash ||
        ledger.payloadHash !== d.inputManifest.ledgerHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const target = boundary.target,
        targetRevisionId = target.type === 'service' ? target.serviceRevisionId : boundary.id,
        targetId = target.type === 'service' ? target.serviceId : target.projectId
      for (const pinned of d.inputManifest.costLineRevisions) {
        const line = present(await this.common.costLedgers.getCostLineRevision(scope, pinned.id))
        if (line.payloadHash !== pinned.hash) throw new PlatformError('INTEGRITY_VIOLATION')
        await this.inspect(scope, [line], [line.id, targetRevisionId], a)
      }
      await this.inspectTcaInputs(boundary, ledger, a)
      await this.inspect(
        scope,
        [d.inputManifest.evidenceBindings.map((b) => b.ref)],
        [...d.inputManifest.costLineRevisions.map((l) => l.id), targetRevisionId],
        a,
      )
      const fixed = this.fixed(kind, row.id, targetRevisionId, d),
        identity =
          target.type === 'service' ? await this.common.services.getById(scope, targetId) : null
      return {
        candidate: {
          key: `tca:${runId}`,
          createdAt: row.createdAt,
          targetKind: target.type === 'service' ? 'business_service' : 'project',
          targetId: targetId,
          revisionId: targetRevisionId,
          name: '고정 TCA 검토',
          period: boundary.period,
          currency: boundary.reportingCurrency,
          report: { kind, runId },
        },
        status: identity?.archivedAt
          ? 'archived'
          : identity && identity.currentRevisionId !== targetRevisionId
            ? 'revision_changed'
            : 'frozen',
        fixed,
        engineRefs: [fixed],
        document: d,
        syntheticDependency: d.result.syntheticDependency || a.syntheticDependency,
        references: a.references,
        sources: a.sources,
      }
    }
    if (kind === 'economic') {
      if (!this.observations) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const row = await this.observations.getRevision(scope, 'economic_evaluation', runId)
      if (!row) return null
      if (row.recordKind !== 'economic_evaluation') throw new PlatformError('INTEGRITY_VIOLATION')
      const d = row.document,
        m = d.manifest,
        ledger = present(
          await this.common.costLedgers.getLedgerRevision(scope, m.costLedgerRevisionId),
        ),
        boundary = present(
          await this.common.costLedgers.getBoundaryRevision(scope, m.boundaryRevisionId),
        ),
        dataset = present(
          await this.common.measurements.getDatasetRevision(scope, m.outcomeDatasetRevisionId),
        ),
        definition = present(
          await this.common.measurements.getOutcomeDefinition(scope, m.definitionRevisionId),
        )
      if (
        ledger.payloadHash !== m.costLedgerHash ||
        boundary.payloadHash !== m.boundaryHash ||
        dataset.payloadHash !== m.outcomeDatasetHash ||
        definition.payloadHash !== m.definitionHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      if (boundary.target.type !== 'service') throw new PlatformError('INTEGRITY_VIOLATION')
      const serviceRevisionId = boundary.target.serviceRevisionId
      for (const pinned of m.valueRevisions) {
        const value = present(await this.observations.getRevision(scope, 'value_claim', pinned.id))
        if (value.recordKind !== 'value_claim' || value.payloadHash !== pinned.payloadHash)
          throw new PlatformError('INTEGRITY_VIOLATION')
        for (const id of value.evidenceRevisionIds) await this.directEvidence(scope, id, a)
      }
      const imported = present(
        await this.common.measurements.getImport(scope, dataset.sourceImportId),
      )
      await this.source(scope, imported.sourceRevisionId, a)
      await this.inspect(scope, [ledger, boundary], [serviceRevisionId], a)
      for (const lineRef of ledger.lines) {
        const line = present(await this.common.costLedgers.getCostLineRevision(scope, lineRef.id))
        await this.inspect(scope, [line], [line.id, serviceRevisionId], a)
      }
      a.references.push(
        ...(['billing', 'measurement', 'value'] as const).map((dataKind) => ({
          kind: 'organization' as const,
          organizationId: scope.organizationId,
          dataKind,
        })),
      )
      const fixed: EnterpriseReviewFixedRef = {
        kind,
        runId,
        revisionId: row.id,
        format: d.format,
        version: d.version,
        engineVersion: d.engineVersion,
        inputHash: d.inputHash,
        resultHash: d.resultHash,
        fingerprint: row.payloadHash,
        fingerprintBasis: 'revision_payload_hash',
      }
      const current = await this.observations.current(scope, 'economic_evaluation', row.entityId)
      return {
        candidate: {
          key: `economic:${runId}`,
          createdAt: row.createdAt,
          targetKind: 'business_service',
          targetId: row.serviceId,
          revisionId: row.id,
          name: '고정 경제성 검토',
          period: d.period,
          currency: d.currency,
          report: { kind, runId },
        },
        status: current?.revision.id !== row.id ? 'revision_changed' : 'frozen',
        fixed,
        engineRefs: [fixed],
        document: d,
        syntheticDependency: d.syntheticDependency || a.syntheticDependency,
        references: a.references,
        sources: a.sources,
      }
    }
    throw new PlatformError('VALIDATION_FAILED')
  }
  private fixed(
    kind: EnterpriseReviewReportKind,
    runId: string,
    revisionId: string,
    d: {
      format: string
      version: number
      engineVersion: string
      resultHash: string
      fingerprint: string
      inputHash?: string
      inputManifestHash?: string
    },
  ): EnterpriseReviewFixedRef {
    return {
      kind,
      runId,
      revisionId,
      format: d.format,
      version: d.version,
      engineVersion: d.engineVersion,
      inputHash: present(d.inputManifestHash ?? d.inputHash),
      resultHash: d.resultHash,
      fingerprint: d.fingerprint,
      fingerprintBasis: 'document_fingerprint',
    }
  }
  private unique(refs: EnterpriseReviewFixedRef[]) {
    return [...new Map(refs.map((r) => [`${r.kind}:${r.runId}`, r])).values()]
  }
  private async inspectTcaInputs(
    boundary: CostBoundaryRevision,
    ledger: CostLedgerRevision,
    a: Dependencies,
  ) {
    const models = new Set<string>()
    const modelSources = async (source: CostLedgerRevision, depth = 0): Promise<void> => {
      for (const line of source.lines) {
        const marker = line.sourceDecisionModel
        if (!marker || models.has(marker.model.sourceManifestHash)) continue
        if (depth >= 32) throw new PlatformError('INTEGRITY_VIOLATION')
        if (!this.common.analysisModels || !this.common.operations)
          throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
        const model = present(
          await this.common.analysisModels.getByManifestHash(
            boundary,
            marker.model.sourceManifestHash,
          ),
        )
        if (model.id !== marker.model.id || model.payloadHash !== marker.model.hash)
          throw new PlatformError('INTEGRITY_VIOLATION')
        models.add(model.sourceManifestHash)
        for (const source of model.publicSources)
          a.sources.push({
            context: { scope: 'public' },
            sourceRevisionId: source.sourceRevisionId,
          })
        for (const alternative of model.model.segments.flatMap((segment) => segment.alternatives))
          if (alternative.laborBasis)
            a.sources.push({
              context: { scope: 'public' },
              sourceRevisionId: alternative.laborBasis.sourceRevisionId,
            })
        for (const pin of model.sourcePins.filter((pin) => pin.kind === 'operating')) {
          const operating = present(await this.common.operations.getRevision(boundary, pin.id))
          if (operating.payloadHash !== pin.hash) throw new PlatformError('INTEGRITY_VIOLATION')
          await this.inspect(boundary, [operating], [operating.serviceRevisionId], a)
        }
        const parent = present(
          await this.common.evaluations.getWorkflowById(boundary, model.selection.evaluationRunId),
        )
        for (const ref of parent.document.result.inputManifest.tcaInputs) {
          const tca = present(await this.common.tcaEvaluations.getById(boundary, ref.runId))
          if (tca.document.fingerprint !== ref.fingerprint)
            throw new PlatformError('FINGERPRINT_CHANGED')
          const parentLedger = present(
            await this.common.costLedgers.getLedgerRevision(
              boundary,
              tca.document.inputManifest.ledgerRevisionId,
            ),
          )
          const parentBoundary = present(
            await this.common.costLedgers.getBoundaryRevision(
              boundary,
              tca.document.inputManifest.boundaryRevisionId,
            ),
          )
          const target =
            parentBoundary.target.type === 'service'
              ? parentBoundary.target.serviceRevisionId
              : parentBoundary.id
          for (const line of parentLedger.lines)
            await this.inspect(boundary, [line], [line.id, target], a)
          await modelSources(parentLedger, depth + 1)
        }
      }
    }
    await modelSources(ledger)
    const validateFacts = async (
      sourceBoundary: CostBoundaryRevision,
      source: CostLedgerRevision,
    ) => {
      if (!source.lines.some((line) => line.sourceDecisionFact !== undefined)) return
      a.references.push(
        ...(await tcaDecisionInputReferences(this.common, sourceBoundary, source.lines)),
      )
      if (
        source.lines.some((line) =>
          line.tags.some((tag) => tag.startsWith('synthetic-cost-scope:')),
        )
      ) {
        if (!this.common.costScopeBindings) throw new PlatformError('INTEGRITY_VIOLATION')
        const proof = await this.common.costScopeBindings.inspect(sourceBoundary, source.lines)
        a.sources.push(proof.source, ...(proof.additionalSources ?? []))
      }
    }
    await validateFacts(boundary, ledger)
    if (!ledger.lines.some((line) => supportChargeSourceId(line.tags) !== null)) return
    if (!this.common.supportCharges) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const supports = await readTcaSupportBindings(
      this.common.supportCharges,
      this.common.costLedgers,
      ledger.lines,
    )
    for (const fixed of supports) {
      await validateFacts(fixed.boundary, fixed.sourceLedger)
      const targetRevisionId =
        fixed.boundary.target.type === 'service'
          ? fixed.boundary.target.serviceRevisionId
          : fixed.boundary.id
      for (const line of fixed.sourceLedger.lines)
        await this.inspect(fixed.boundary, [line], [line.id, targetRevisionId], a)
    }
  }
  private async inspect(
    scope: EnterpriseScope,
    values: readonly unknown[],
    targets: readonly string[],
    a: Dependencies,
  ) {
    const evidence: EnterpriseEvidenceRef[] = [],
      projectionIds = new Set<string>(),
      visited = new WeakSet<object>()
    const walk = (v: unknown): void => {
      if (!v || typeof v !== 'object' || visited.has(v)) return
      visited.add(v)
      const obj = v as Record<string, unknown>
      if (
        'scope' in obj &&
        'dataType' in obj &&
        'revisionId' in obj &&
        'applicabilityRevisionId' in obj
      ) {
        evidence.push(obj as unknown as EnterpriseEvidenceRef)
        return
      }
      if (typeof obj.sourceProjection === 'object' && obj.sourceProjection !== null) {
        const projectionId = (obj.sourceProjection as Record<string, unknown>).projectionId
        if (typeof projectionId !== 'string') throw new PlatformError('INTEGRITY_VIOLATION')
        projectionIds.add(projectionId)
      }
      if (typeof obj.sourceKind === 'string') {
        const dataKind =
          obj.sourceKind === 'organization_invoice'
            ? 'billing'
            : obj.sourceKind === 'commercial_contract'
              ? 'commercial_contract'
              : ['telemetry', 'labor_record'].includes(obj.sourceKind)
                ? 'measurement'
                : null
        if (dataKind)
          a.references.push({
            kind: 'organization',
            organizationId: scope.organizationId,
            dataKind,
          })
      }
      Object.values(obj).forEach(walk)
    }
    values.forEach(walk)
    for (const id of projectionIds) {
      if (!this.common.legacyPlanProjections) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      const projection = present(await this.common.legacyPlanProjections.getById(scope, id))
      a.references.push(
        ...(await this.common.legacyPlanProjections.requiredAccessReferences(projection)),
      )
      a.syntheticDependency ||= projection.syntheticDependency
    }
    for (const ref of [...new Map(evidence.map((r) => [canonicalJson(r), r])).values()]) {
      // 기존 demo 저장의 선언 가정 참조는 실제 public capture로 가장하지 않는다.
      if (
        ref.scope === 'public' &&
        ref.dataType === 'synthetic_fixture' &&
        !/^[a-f0-9-]{36}$/i.test(ref.revisionId)
      ) {
        a.syntheticDependency = true
        continue
      }
      const context = evidenceOrganizationContext(scope)
      const rows = await this.database.execute(
        sql`select target_revision_id from enterprise_applicability_revisions where scope_key=${enterpriseEvidenceScopeKey(context)} and id=${ref.applicabilityRevisionId}`,
      )
      const target = String(rows.rows[0]?.target_revision_id ?? '')
      if (!targets.includes(target)) throw new PlatformError('INTEGRITY_VIOLATION')
      const binding = present(
        await this.common.evidence.readFixedEvidenceBinding(
          context,
          ref.revisionId,
          ref.applicabilityRevisionId,
          target,
        ),
      )
      if (
        binding.source.context.scope !== ref.scope ||
        binding.source.sourceKind !== ref.dataType ||
        (ref.scope === 'organization' &&
          (ref.organizationId !== scope.organizationId || ref.dataMode !== scope.dataMode))
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      a.syntheticDependency ||= binding.evidence.provenance.syntheticDependency
      a.references.push(
        enterpriseEvidenceDataReference(binding.source.context, binding.source.sourceKind),
      )
      a.sources.push({ context: binding.source.context, sourceRevisionId: binding.source.id })
    }
  }
  private async source(scope: EnterpriseScope, id: string, a: Dependencies) {
    const context = evidenceOrganizationContext(scope),
      source = present(await this.common.evidence.getSourceRevision(context, id))
    a.references.push(enterpriseEvidenceDataReference(source.context, source.sourceKind))
    a.sources.push({ context: source.context, sourceRevisionId: source.id })
  }
  private async directEvidence(scope: EnterpriseScope, id: string, a: Dependencies) {
    const context = evidenceOrganizationContext(scope),
      evidence = present(await this.common.evidence.getEvidence(context, id))
    a.syntheticDependency ||= evidence.provenance.syntheticDependency
    await this.source(scope, evidence.sourceRevisionId, a)
  }
  async requireSourceUses(
    packet: EnterpriseReviewPacket,
    uses: readonly EnterpriseSourceUse[],
    at: string,
    context?: RequestContext,
  ) {
    const workflows = packet.engineRefs.filter(
      (ref) => ref.format === 'ai-cost-dashboard/decision-workflow-evaluation',
    )
    const supplyChains = packet.engineRefs.filter(
      (ref) => ref.format === 'ai-cost-dashboard/token-supply-chain-evaluation',
    )
    if (workflows.length || supplyChains.length) {
      if (!context || !packet.scope) throw new PlatformError('FORBIDDEN')
      const scope = packet.scope
      const now = new Date(at)
      const current = createEnterpriseReadPorts(this.database, () => at)
      const decisions = new EnterpriseDecisions({
        unitOfWork: new DrizzleEnterpriseUnitOfWork(this.database, () => at),
        hasher: new NodeSha256Hasher(),
        ids: new CryptoIdGenerator(),
        capabilities: enterpriseCapabilities(),
        publicObservations: new FixedEnterprisePublicObservationReader(),
        supplyChainHydrator: this.supplyChainHydrator,
      })
      for (const ref of workflows) {
        const revision = present(await this.common.cases.getRevision(scope, ref.revisionId))
        const checked = await decisions.readWorkflowEvaluationInSnapshot(
          { ...context, now },
          { scope, caseId: revision.entityId, evaluationRunId: ref.runId },
          { now: () => at },
          current,
          uses.includes('process') ? 'process' : 'read',
        )
        if (
          checked.caseRevisionId !== ref.revisionId ||
          checked.document.fingerprint !== ref.fingerprint ||
          checked.document.inputManifestHash !== ref.inputHash ||
          checked.document.resultHash !== ref.resultHash
        )
          throw new PlatformError('FINGERPRINT_CHANGED')
      }
      for (const ref of supplyChains) {
        const revision = present(await this.common.cases.getRevision(scope, ref.revisionId))
        const checked = await decisions.readSupplyChainEvaluationInSnapshot(
          { ...context, now },
          { scope, caseId: revision.entityId, evaluationRunId: ref.runId },
          current,
          uses.includes('process') ? 'process' : 'read',
        )
        if (
          checked.caseRevisionId !== ref.revisionId ||
          checked.document.fingerprint !== ref.fingerprint ||
          checked.document.inputManifestHash !== ref.inputHash ||
          checked.document.resultHash !== ref.resultHash
        )
          throw new PlatformError('FINGERPRINT_CHANGED')
        if (uses.includes('internal_report'))
          await this.supplyChainHydrator.requireAccess(
            { ...context, now },
            checked.document.inputManifest.input,
            current,
            'internal_report',
          )
        if (
          uses.some((use) => use !== 'read' && use !== 'process') &&
          checked.document.result.publicEvidence.some((value) =>
            uses.some(
              (use) => use !== 'read' && use !== 'process' && !value.permittedUses.includes(use),
            ),
          )
        )
          throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      }
    }
    const sources = [
      ...new Map(packet.sources.map((s) => [canonicalJson(s), s])).values(),
    ].toSorted((a, b) => canonicalJson(a).localeCompare(canonicalJson(b)))
    for (const source of sources) {
      if (source.captureRevisionId) {
        const capture = await this.common.evidence.getCapture(
          source.context,
          source.captureRevisionId,
        )
        const bytes = await this.common.evidence.readCaptureBytes(
          source.context,
          source.captureRevisionId,
          at,
        )
        if (!capture || capture.sourceRevisionId !== source.sourceRevisionId || !bytes)
          throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      }
      const control = await this.common.evidence.getSourceControl(
        source.context,
        source.sourceRevisionId,
      )
      if (!control || !['available', 'superseded'].includes(control.state))
        throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      if (!control.currentRightsRevisionId) throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      const rights = present(
        await this.common.evidence.getRightsRevision(
          source.context,
          control.currentRightsRevisionId,
        ),
      )
      if (rights.sourceRevisionId !== source.sourceRevisionId)
        throw new PlatformError('INTEGRITY_VIOLATION')
      for (const use of new Set<EnterpriseSourceUse>(['read', ...uses]))
        if (!decideEnterpriseSourceUse(rights, use, at).allowed)
          throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    }
  }
}
