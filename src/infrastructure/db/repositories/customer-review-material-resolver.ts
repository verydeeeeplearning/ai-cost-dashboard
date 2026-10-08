import 'server-only'
import { sql } from 'drizzle-orm'
import type { PlatformDatabase } from './platform-database'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type {
  CustomerReviewMaterialResolver,
  CustomerReviewMaterialTarget,
} from '@/application/enterprise/ports/customer-review-material-resolver'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseObservationRepository } from '@/application/enterprise/ports/observation-repository'
import { summarizeOutcomeMeasurements } from '@/domain/enterprise/measurement'
import {
  CUSTOMER_REVIEW_FIELD_PROOFS,
  sameCustomerReviewPeriod,
  type CustomerReviewProvidedField,
  type ResolvedCustomerReviewMaterial,
  type CustomerReviewMaterialReference,
  type CustomerReviewMaterialFieldProof,
} from '@/domain/enterprise/customer-review-materials'
import { decideEnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import { enterpriseEvidenceScopeKey } from '@/domain/enterprise/evidence-source'
import type { EnterpriseEvidenceRef, EnterpriseScope } from '@/domain/enterprise/context'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import { requireTcaEvidenceAccess } from '@/application/tca/evidence-access'
const hash = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
const same = (a: unknown, b: unknown) => canonicalJson(a) === canonicalJson(b)
export class DrizzleCustomerReviewMaterialResolver implements CustomerReviewMaterialResolver {
  constructor(
    private readonly db: PlatformDatabase,
    private readonly sources: EnterpriseReadPorts,
    private readonly observations: Pick<
      EnterpriseObservationRepository,
      'getRevision' | 'getRevenueImport'
    >,
  ) {}
  private async binding(reference: EnterpriseEvidenceRef, target: EnterpriseScope) {
    const context = {
      scope: 'organization' as const,
      organizationId: target.organizationId,
      dataMode: target.dataMode,
    }
    const row = await this.db.execute(
      sql`select target_revision_id from enterprise_applicability_revisions where scope_key=${enterpriseEvidenceScopeKey(context)} and id=${reference.applicabilityRevisionId}`,
    )
    if (!row.rows[0]) throw new PlatformError('INTEGRITY_VIOLATION')
    return this.sources.evidence.readFixedEvidenceBinding(
      context,
      reference.revisionId,
      reference.applicabilityRevisionId,
      String(row.rows[0].target_revision_id),
    )
  }
  async requireService(c: RequestContext, t: CustomerReviewMaterialTarget) {
    await this.sources.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: t.organizationId,
      action: 'enterprise.read',
    })
    const service = await this.sources.services.getById(t, t.serviceId)
    if (!service?.currentRevisionId) throw new PlatformError('NOT_FOUND')
    const revision = await this.sources.services.getRevision(t, service.currentRevisionId)
    if (!revision) throw new PlatformError('INTEGRITY_VIOLATION')
    if (
      Date.parse(revision.effectivePeriod.start) > Date.parse(t.period.start) ||
      Date.parse(revision.effectivePeriod.end) < Date.parse(t.period.end)
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
  }
  private async serviceScope(
    t: CustomerReviewMaterialTarget,
    serviceId: string,
    period: CustomerReviewMaterialTarget['period'],
  ) {
    if (serviceId !== t.serviceId || !sameCustomerReviewPeriod(t.period, period))
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
  }
  private async evidence(
    t: CustomerReviewMaterialTarget,
    refs: readonly EnterpriseEvidenceRef[],
    contract?: { entityId: string; id: string },
  ) {
    const fixed: ResolvedCustomerReviewMaterial['fixedSources'][number][] = [],
      lineage: ResolvedCustomerReviewMaterial['lineage'][number][] = []
    let serviceBinding = false
    for (const reference of refs) {
      const b = await this.binding(reference, t)
      if (!b) throw new PlatformError('INTEGRITY_VIOLATION')
      if (
        reference.scope === 'organization' &&
        (reference.organizationId !== t.organizationId || reference.dataMode !== t.dataMode)
      )
        throw new PlatformError('NOT_FOUND')
      const target = b.applicability.target
      if (target.type === 'business_service' && target.entityId === t.serviceId) {
        const serviceRevision = await this.sources.services.getRevision(t, target.revisionId)
        if (
          !serviceRevision ||
          serviceRevision.entityId !== t.serviceId ||
          Date.parse(serviceRevision.effectivePeriod.start) > Date.parse(t.period.start) ||
          Date.parse(serviceRevision.effectivePeriod.end) < Date.parse(t.period.end) ||
          !['exact', 'compatible'].includes(b.applicability.status)
        )
          throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
        serviceBinding = true
      } else if (
        !contract ||
        target.type !== 'commercial_contract' ||
        target.entityId !== contract.entityId ||
        target.revisionId !== contract.id
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      fixed.push({ reference, rightsRevisionId: b.rights.id })
      for (const node of [b.source, b.capture, b.rights, b.evidence, b.applicability])
        lineage.push({
          organizationId: t.organizationId,
          dataMode: t.dataMode,
          revisionId: node.id,
          payloadHash: node.payloadHash,
          syntheticDependency: b.evidence.provenance.syntheticDependency,
        })
    }
    if (contract && !serviceBinding)
      throw new PlatformError('VALIDATION_BLOCKED', undefined, {
        details: { reasonCode: 'CONTRACT_SERVICE_BINDING_REQUIRED' },
      })
    return { fixed, lineage }
  }
  private async importEvidence(
    t: CustomerReviewMaterialTarget,
    source: {
      sourceRevisionId: string
      sourceHash: string
      capture?: { rawBytesHash: string }
      rights?: { id: string }
    },
    pinned?: ResolvedCustomerReviewMaterial['fixedSources'],
  ) {
    const context = {
        scope: 'organization' as const,
        organizationId: t.organizationId,
        dataMode: t.dataMode,
      },
      scopeKey = enterpriseEvidenceScopeKey(context)
    let refs: readonly EnterpriseEvidenceRef[]
    if (pinned) refs = pinned.map((p) => p.reference)
    else {
      // Discovery is permitted only for a new material command. Stored material uses its immutable pins,
      // so a later capture/applicability review cannot silently change an earlier material manifest.
      const result = await this.db.execute(
        sql`select e.id,e.source_kind,a.id as applicability_id from enterprise_evidence_revisions e join enterprise_evidence_capture_revisions c on c.scope_key=e.scope_key and c.id=e.capture_revision_id join enterprise_applicability_revisions a on a.evidence_scope_key=e.scope_key and a.evidence_revision_id=e.id where e.scope_key=${scopeKey} and e.source_revision_id=${source.sourceRevisionId} and ${source.rights ? sql`e.rights_revision_id=${source.rights.id}` : sql`true`} and c.raw_bytes_hash=${source.sourceHash} and a.scope_key=${scopeKey} and a.target_type='business_service' and a.target_entity_id=${t.serviceId} order by e.id,a.id limit 2`,
      )
      if (result.rows.length !== 1)
        throw new PlatformError('VALIDATION_BLOCKED', undefined, {
          details: {
            reasonCode: result.rows.length
              ? 'FIXED_EVIDENCE_BINDING_AMBIGUOUS'
              : 'FIXED_EVIDENCE_BINDING_REQUIRED',
            sourceRevisionId: source.sourceRevisionId,
          },
        })
      refs = result.rows.map((row) => ({
        ...context,
        dataType: String(row.source_kind) as EnterpriseEvidenceRef['dataType'],
        revisionId: String(row.id),
        applicabilityRevisionId: String(row.applicability_id),
      }))
    }
    if (source.capture && source.sourceHash !== source.capture.rawBytesHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    for (const ref of refs) {
      const binding = await this.binding(ref, t)
      if (
        !binding ||
        binding.source.id !== source.sourceRevisionId ||
        binding.capture.capture.mode !== 'stored' ||
        binding.capture.capture.rawBytesHash !== source.sourceHash ||
        (source.rights && binding.rights.id !== source.rights.id) ||
        pinned?.some((p) => same(p.reference, ref) && p.rightsRevisionId !== binding.rights.id)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
    return this.evidence(t, refs)
  }
  /** Strict fixed source interpretation for storage/restore. It never asks for current processing permission. */
  async resolveFixed(
    t: CustomerReviewMaterialTarget,
    reference: CustomerReviewMaterialReference,
    pinned?: ResolvedCustomerReviewMaterial['fixedSources'],
  ): Promise<ResolvedCustomerReviewMaterial> {
    const providedFields: CustomerReviewMaterialFieldProof[] = [],
      lineage: ResolvedCustomerReviewMaterial['lineage'][number][] = [],
      fixedSources: ResolvedCustomerReviewMaterial['fixedSources'][number][] = []
    let syntheticDependency = false,
      partial = false
    const node = (v: EnterpriseScope & { id: string; payloadHash: string }, synthetic: boolean) => {
      if (v.organizationId !== t.organizationId || v.dataMode !== t.dataMode)
        throw new PlatformError('NOT_FOUND')
      lineage.push({
        organizationId: t.organizationId,
        dataMode: t.dataMode,
        revisionId: v.id,
        payloadHash: v.payloadHash,
        syntheticDependency: synthetic,
      })
    }
    const proof = (field: CustomerReviewProvidedField, value: unknown) => {
      const p = CUSTOMER_REVIEW_FIELD_PROOFS[field]
      providedFields.push({
        field,
        semantic: p.semantic,
        path: p.path,
        valueHash: hash(value),
        lineageRevisionIds: [...new Set(lineage.map((v) => v.revisionId))],
      })
    }
    const check = (v: { payloadHash: string } | null) => {
      if (!v) throw new PlatformError('NOT_FOUND')
      if (v.payloadHash !== reference.payloadHash) throw new PlatformError('INTEGRITY_VIOLATION')
    }
    if (reference.kind === 'tca_ledger') {
      const v = await this.sources.costLedgers.getLedgerRevision(t, reference.revisionId)
      check(v)
      const ledger = v!,
        boundary = await this.sources.costLedgers.getBoundaryRevision(t, ledger.boundaryRevisionId)
      if (!boundary || boundary.target.type !== 'service')
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      await this.serviceScope(t, boundary.target.serviceId, boundary.period)
      syntheticDependency = ledger.lines.some((l) => l.provenance.syntheticDependency)
      node(ledger, syntheticDependency)
      node(boundary, syntheticDependency)
      for (const line of ledger.lines) node(line, line.provenance.syntheticDependency)
      const e = await this.evidence(
        t,
        ledger.lines.flatMap((l) => l.evidence),
      )
      fixedSources.push(...e.fixed)
      lineage.push(...e.lineage)
      const incremental = ledger.lines.filter((l) => l.tags.includes('incremental_cash'))
      if (
        boundary.recognitionBasis === 'nominal_cash' &&
        incremental.length > 0 &&
        incremental.every(
          (l) =>
            l.originalAmount.status === 'calculated' &&
            l.inclusion === 'separate' &&
            sameCustomerReviewPeriod(l.servicePeriod, t.period),
        )
      )
        proof('incrementalCash', incremental)
      else partial = true
    } else if (reference.kind === 'measurement_dataset') {
      const v = await this.sources.measurements.getDatasetRevision(t, reference.revisionId)
      check(v)
      const dataset = v!
      await this.serviceScope(t, dataset.serviceId, dataset.period)
      const definition = await this.sources.measurements.getOutcomeDefinition(
          t,
          dataset.definitionRevisionId,
        ),
        source = await this.sources.measurements.getImport(t, dataset.sourceImportId)
      if (!definition || !source) throw new PlatformError('INTEGRITY_VIOLATION')
      syntheticDependency = dataset.provenance.syntheticDependency
      node(dataset, syntheticDependency)
      node(definition, syntheticDependency)
      const evidenceContext = {
          scope: 'organization' as const,
          organizationId: t.organizationId,
          dataMode: t.dataMode,
        },
        sourceRevision = await this.sources.evidence.getSourceRevision(
          evidenceContext,
          source.sourceRevisionId,
        )
      if (!sourceRevision) throw new PlatformError('INTEGRITY_VIOLATION')
      node(
        { ...sourceRevision, organizationId: t.organizationId, dataMode: t.dataMode },
        syntheticDependency,
      )
      const bindings = await this.importEvidence(t, source, pinned)
      fixedSources.push(...bindings.fixed)
      lineage.push(...bindings.lineage)
      const summary = summarizeOutcomeMeasurements(dataset, definition)
      if (dataset.completeness.kind === 'complete' && definition.status === 'complete') {
        if (dataset.measurementKind === 'quality' && summary.status === 'calculated')
          proof('qualityPopulation', dataset.populationId)
        if (dataset.measurementKind === 'outcome' && summary.status === 'calculated')
          proof('acceptedOutcomes', dataset.records)
        if (
          dataset.measurementKind === 'labor' &&
          dataset.records.length > 0 &&
          dataset.records.every(
            (row) =>
              row.kind === 'labor' &&
              ['review', 'reviewer'].includes(row.roleId) &&
              row.phase === 'alternative' &&
              row.value.status === 'known' &&
              row.value.unit === 'person_minute',
          )
        )
          proof('reviewMinutes', dataset.records)
      }
      partial = providedFields.length === 0
    } else if (reference.kind === 'commercial_contract') {
      const v = await this.sources.commercialContracts.getRevision(t, reference.revisionId)
      check(v)
      const contract = v!
      if (!sameCustomerReviewPeriod(contract.effectivePeriod, t.period))
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      let refs: readonly EnterpriseEvidenceRef[]
      if (pinned) {
        refs = pinned.map((n) => n.reference)
        if (contract.evidence.some((n) => !refs.some((r) => same(n, r))))
          throw new PlatformError('INTEGRITY_VIOLATION')
      } else {
        const serviceRefs: EnterpriseEvidenceRef[] = []
        for (const ref of contract.evidence) {
          const context =
            ref.scope === 'public'
              ? { scope: 'public' as const }
              : {
                  scope: 'organization' as const,
                  organizationId: ref.organizationId,
                  dataMode: ref.dataMode,
                }
          const apps = await this.db.execute(
            sql`select id from enterprise_applicability_revisions where scope_key=${enterpriseEvidenceScopeKey({ scope: 'organization', organizationId: t.organizationId, dataMode: t.dataMode })} and evidence_scope_key=${enterpriseEvidenceScopeKey(context)} and evidence_revision_id=${ref.revisionId} and target_type='business_service' and target_entity_id=${t.serviceId} order by id limit 2`,
          )
          if (apps.rows.length !== 1)
            throw new PlatformError('VALIDATION_BLOCKED', undefined, {
              details: {
                reasonCode: apps.rows.length
                  ? 'FIXED_EVIDENCE_BINDING_AMBIGUOUS'
                  : 'CONTRACT_SERVICE_BINDING_REQUIRED',
              },
            })
          serviceRefs.push({ ...ref, applicabilityRevisionId: String(apps.rows[0]!.id) })
        }
        refs = [...contract.evidence, ...serviceRefs]
      }
      const e = await this.evidence(t, refs, contract)
      fixedSources.push(...e.fixed)
      lineage.push(...e.lineage)
      syntheticDependency =
        contract.status !== 'executed' || e.lineage.some((l) => l.syntheticDependency)
      node(contract, syntheticDependency)
      if (contract.status === 'executed' && contract.paymentEvents.length > 0) {
        proof('paymentEvents', contract.paymentEvents)
        proof('servicePeriod', contract.effectivePeriod)
        if (contract.termination !== 'unknown') proof('terminationTerms', contract.termination)
      } else partial = true
    } else {
      const v = await this.observations.getRevision(t, 'revenue_dataset', reference.revisionId)
      if (!v || v.recordKind !== 'revenue_dataset') throw new PlatformError('NOT_FOUND')
      check(v)
      await this.serviceScope(t, v.serviceId, v.period)
      syntheticDependency = v.syntheticDependency
      node(v, syntheticDependency)
      const source = await this.observations.getRevenueImport(t, v.sourceImportId)
      if (!source) throw new PlatformError('INTEGRITY_VIOLATION')
      const bindings = await this.importEvidence(t, source, pinned)
      fixedSources.push(...bindings.fixed)
      lineage.push(...bindings.lineage)
      if (
        v.completeness === 'complete' &&
        v.records.length > 0 &&
        v.records.every(
          (row) =>
            row.recognitionPolicy === 'service_period' &&
            sameCustomerReviewPeriod(row.servicePeriod, t.period),
        )
      ) {
        proof(
          'recognizedRevenue',
          v.records.map((r) => r.recognized),
        )
        proof(
          'refunds',
          v.records.map((r) => r.refund),
        )
      } else partial = true
    }
    if (fixedSources.length === 0)
      throw new PlatformError('VALIDATION_BLOCKED', undefined, {
        details: {
          reasonCode: 'FIXED_EVIDENCE_BINDING_REQUIRED',
          revisionId: reference.revisionId,
        },
      })
    syntheticDependency ||= lineage.some((n) => n.syntheticDependency)
    return {
      organizationId: t.organizationId,
      dataMode: t.dataMode,
      serviceId: t.serviceId,
      period: t.period,
      reference,
      schemaVersion: 1,
      nativeSchemaVersion: 1,
      providedFields,
      unavailableReason: partial
        ? 'PARTIAL_SOURCE'
        : providedFields.length
          ? null
          : 'SEMANTIC_NOT_PROVIDED',
      syntheticDependency,
      lineage: [...new Map(lineage.map((n) => [n.revisionId, n])).values()],
      fixedSources,
    }
  }
  async resolve(
    c: RequestContext,
    t: CustomerReviewMaterialTarget,
    r: CustomerReviewMaterialReference,
  ) {
    const material = await this.resolveFixed(t, r)
    await this.requireCurrentUse(c, t, material, 'read')
    return material
  }
  async requireCurrentUse(
    c: RequestContext,
    t: CustomerReviewMaterialTarget,
    m: ResolvedCustomerReviewMaterial,
    purpose: 'read' | 'process',
  ) {
    const dataKind =
      m.reference.kind === 'commercial_contract'
        ? 'commercial_contract'
        : m.reference.kind === 'measurement_dataset'
          ? 'measurement'
          : 'billing'
    await this.sources.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: t.organizationId,
      action: 'enterprise.read',
      references: [{ kind: 'organization', organizationId: t.organizationId, dataKind }],
    })
    const current = await this.resolveFixed(t, m.reference, m.fixedSources)
    if (!same(current, m)) throw new PlatformError('INTEGRITY_VIOLATION')
    for (const pin of m.fixedSources) {
      const b = await this.binding(pin.reference, t)
      if (!b) throw new PlatformError('INTEGRITY_VIOLATION')
      if (purpose === 'process')
        await this.sources.evidence.requireCurrentRights(
          b.source.context,
          b.source.id,
          ['read', 'process', 'internal_report'],
          c.now.toISOString(),
        )
      else {
        const control = await this.sources.evidence.getSourceControl(b.source.context, b.source.id),
          rights = control?.currentRightsRevisionId
            ? await this.sources.evidence.getRightsRevision(
                b.source.context,
                control.currentRightsRevisionId,
              )
            : null
        if (
          !rights ||
          control?.state === 'access_restricted' ||
          !decideEnterpriseSourceUse(rights, 'read', c.now.toISOString()).allowed
        )
          throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      }
    }
    if (m.reference.kind === 'tca_ledger') {
      const ledger = (await this.sources.costLedgers.getLedgerRevision(
        t,
        m.reference.revisionId,
      )) as CostLedgerRevision | null
      if (!ledger) throw new PlatformError('INTEGRITY_VIOLATION')
      const boundary = await this.sources.costLedgers.getBoundaryRevision(
        t,
        ledger.boundaryRevisionId,
      )
      if (!boundary) throw new PlatformError('INTEGRITY_VIOLATION')
      await requireTcaEvidenceAccess(this.sources, c, boundary, ledger.lines, purpose)
    }
    if (m.reference.kind === 'measurement_dataset' || m.reference.kind === 'revenue_dataset') {
      const dataset =
        m.reference.kind === 'measurement_dataset'
          ? await this.sources.measurements.getDatasetRevision(t, m.reference.revisionId)
          : await this.observations.getRevision(t, 'revenue_dataset', m.reference.revisionId)
      if (!dataset || !('sourceImportId' in dataset)) throw new PlatformError('INTEGRITY_VIOLATION')
      const imported =
        m.reference.kind === 'measurement_dataset'
          ? await this.sources.measurements.getImport(t, dataset.sourceImportId)
          : await this.observations.getRevenueImport(t, dataset.sourceImportId)
      if (!imported) throw new PlatformError('INTEGRITY_VIOLATION')
      const context = {
        scope: 'organization' as const,
        organizationId: t.organizationId,
        dataMode: t.dataMode,
      }
      const sourceId = imported.sourceRevisionId
      const control = await this.sources.evidence.getSourceControl(context, sourceId)
      if (!control?.currentRightsRevisionId) throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      const nowRights = await this.sources.evidence.getRightsRevision(
        context,
        control.currentRightsRevisionId,
      )
      if (
        !nowRights ||
        !(purpose === 'read' ? ['read'] : ['read', 'process', 'internal_report']).every(
          (u) => decideEnterpriseSourceUse(nowRights, u as 'read', c.now.toISOString()).allowed,
        )
      )
        throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      if (purpose === 'process')
        await this.sources.evidence.requireCurrentRights(
          context,
          sourceId,
          ['read', 'process', 'internal_report'],
          c.now.toISOString(),
        )
    }
  }
}
