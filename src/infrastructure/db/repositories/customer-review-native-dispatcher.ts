import { readAccessibleSharedResourceBindings } from '@/application/tca/shared-resource-allocation-source'
import 'server-only'
import { randomUUID, createHash } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { TcaEvaluations } from '@/application/tca/evaluations'
import { evaluateTca } from '@/application/tca/evaluate-tca'
import { TCA_POLICY_VERSION, type ScenarioInput7 } from '@/application/tca/documents'
import { requireTcaEvidenceAccess } from '@/application/tca/evidence-access'
import { readTcaProjectionBindings } from '@/application/tca/fixed-projections'
import { readAccessibleTcaSupportBindings } from '@/application/tca/support-charge-access'
import { EvaluateEconomicValue } from '@/application/enterprise/use-cases/evaluate-economic-value'
import type { CustomerReviewEvaluationDispatcher } from '@/application/enterprise/ports/customer-review-evaluation-dispatcher'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { ObservationTransactionalPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  CustomerReviewMaterialRevision,
  CustomerReviewEvaluationRun,
} from '@/domain/enterprise/customer-review-materials'
import type { EnterpriseCapabilities } from '@/application/enterprise/capabilities'
import { assertEnterpriseWriterEnabled } from '@/application/enterprise/capabilities'
import { TCA_CATEGORIES, type CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import { unknownCost } from '@/domain/value-objects/cost-value'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import {
  parseCustomerReviewNativeRun,
  customerReviewMaterialHash,
} from '@/infrastructure/persistence/customer-review-material-schema'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import type { PlatformDatabase } from './platform-database'
import type { DrizzleCustomerReviewMaterialRepository } from './customer-review-material-repository'
const sha = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
export class DrizzleCustomerReviewNativeDispatcher implements CustomerReviewEvaluationDispatcher {
  constructor(
    private readonly db: PlatformDatabase,
    private readonly read: EnterpriseReadPorts,
    private readonly materials: DrizzleCustomerReviewMaterialRepository,
    private readonly write: ObservationTransactionalPorts | null = null,
    private readonly capabilities?: EnterpriseCapabilities,
  ) {}
  private scope(m: CustomerReviewMaterialRevision): EnterpriseScope {
    return { organizationId: m.organizationId, dataMode: m.dataMode }
  }
  private identity(m: CustomerReviewMaterialRevision, runId: string) {
    return sha({
      kind: 'customer-review-native-input',
      materialRevisionId: m.id,
      materialManifestHash: m.payloadHash,
      runId,
    })
  }
  private state(
    m: CustomerReviewMaterialRevision,
    complete: boolean,
  ): CustomerReviewEvaluationRun['resultState'] {
    return m.missingFields.length || !complete
      ? m.completeness === 'unknown'
        ? 'unknown'
        : 'partial'
      : 'complete'
  }
  private async missingCost(
    c: RequestContext,
    m: CustomerReviewMaterialRevision,
    tx: ObservationTransactionalPorts,
  ) {
    const service = await tx.services.getById(m, m.serviceId)
    if (!service?.currentRevisionId) throw new PlatformError('NOT_FOUND')
    const meta = () => ({
      ...this.scope(m),
      id: randomUUID(),
      entityId: randomUUID(),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdBy: c.actor.kind === 'user' ? c.actor.userId : '',
      createdAt: c.now.toISOString(),
    })
    const b: CostBoundaryRevision = {
      ...meta(),
      target: {
        type: 'service',
        serviceId: m.serviceId,
        serviceRevisionId: service.currentRevisionId,
      },
      period: m.period,
      reportingCurrency: 'KRW',
      recognitionBasis: 'period_cost',
      taxonomyVersion: 'tca-taxonomy/1',
      taxPolicy: 'reported',
      fxPolicyRevisionId: null,
      allocationPolicyRevisionId: null,
      categoryScope: TCA_CATEGORIES.map((categoryId) => ({
        categoryId,
        status: categoryId === 'model_api' ? 'included' : 'unknown',
        reason: 'CUSTOMER_REVIEW_COST_MISSING',
        ownerRole: 'review_owner',
      })),
      expectedInputs: [
        { key: 'customer-review-missing-cost', categoryId: 'model_api', required: true },
      ],
    }
    const boundary = { ...b, payloadHash: computeTcaRevisionHash(b) }
    const l: CostLineRevision = {
      ...meta(),
      boundaryRevisionId: boundary.id,
      economicEventId: randomUUID(),
      sourceLineKey: 'customer-review-missing-cost',
      categoryId: 'model_api',
      legacyComponent: 'compute',
      tags: [],
      origin: 'manual_assumption',
      provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
      evidenceLevel: 'assumed',
      chargeType: 'charge',
      originalAmount: unknownCost('CUSTOMER_REVIEW_COST_MISSING', ['costLedgerRevisionId']),
      fx: null,
      quantity: null,
      rate: null,
      rateUnitQuantity: null,
      servicePeriod: m.period,
      cashDate: null,
      recognitionPolicy: 'as_reported',
      recurrence: 'one_time',
      inclusion: 'unresolved',
      includedInLineId: null,
      scope: { kind: 'unallocated' },
      ownerRole: 'review_owner',
      taxRecoverable: null,
      evidence: [],
      assumptions: [
        'Explicit missing-cost placeholder; no customer amount and no fixture numeric data',
      ],
    }
    const line = { ...l, payloadHash: computeTcaRevisionHash(l) },
      base: CostLedgerRevision = { ...meta(), boundaryRevisionId: boundary.id, lines: [line] },
      ledger = { ...base, payloadHash: computeTcaRevisionHash(base) }
    await tx.costLedgers.insertLedger({
      ...this.scope(m),
      id: ledger.entityId,
      currentRevisionId: null,
      generation: 0,
      createdBy: ledger.createdBy,
      createdAt: ledger.createdAt,
      updatedAt: ledger.createdAt,
    })
    await tx.costLedgers.insertBoundaryRevision(boundary)
    await tx.costLedgers.insertCostLineRevision(line)
    if (
      !(await tx.costLedgers.saveLedgerRevision(m, {
        revision: ledger,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }))
    )
      throw new PlatformError('STALE_REVISION')
    await recordAuditEvent(
      c,
      {
        organizationId: m.organizationId,
        action: 'enterprise.cost_ledger_revised',
        targetId: ledger.entityId,
        afterRevisionId: ledger.id,
        details: {
          revisionId: ledger.id,
          generation: 1,
          dataMode: m.dataMode,
          boundaryRevisionId: boundary.id,
          lineCount: 1,
        },
      },
      tx.audit,
    )
    return ledger
  }
  async freeze(
    c: RequestContext,
    r: Parameters<CustomerReviewEvaluationDispatcher['freeze']>[1],
  ): Promise<CustomerReviewEvaluationRun> {
    const tx = this.write,
      caps = this.capabilities,
      m = r.material
    if (!tx || !caps) throw new PlatformError('INTEGRITY_VIOLATION')
    const refs = [
        ...new Map(
          m.requirements
            .flatMap((n) => n.materials)
            .map((n) => [n.reference.kind + ':' + n.reference.revisionId, n.reference]),
        ).values(),
      ],
      ledgers = refs.filter((n) => n.kind === 'tca_ledger'),
      datasets = refs.filter((n) => n.kind === 'measurement_dataset')
    if (ledgers.length > 1) throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    let inputHash: string,
      resultHash: string,
      format: CustomerReviewEvaluationRun['format'],
      version: CustomerReviewEvaluationRun['version'],
      engineVersion: CustomerReviewEvaluationRun['engineVersion'],
      nativeComplete = false
    if (r.evaluationKind === 'tca') {
      assertEnterpriseWriterEnabled(caps, 'tca')
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId: m.organizationId,
        action: 'enterprise.write',
      })
      const ledger = ledgers[0]
        ? await tx.costLedgers.getLedgerRevision(m, ledgers[0].revisionId)
        : await this.missingCost({ ...c, actor }, m, tx)
      if (!ledger) throw new PlatformError('NOT_FOUND')
      const boundary = await tx.costLedgers.getBoundaryRevision(m, ledger.boundaryRevisionId)
      if (!boundary) throw new PlatformError('INTEGRITY_VIOLATION')
      const evidenceBindings = await requireTcaEvidenceAccess(
          tx,
          c,
          boundary,
          ledger.lines,
          'process',
        ),
        projectionBindings = tx.legacyPlanProjections
          ? await readTcaProjectionBindings(tx.legacyPlanProjections, ledger.lines)
          : [],
        supportBindings = await readAccessibleTcaSupportBindings(tx, c, ledger.lines, 'process', {
          sha256Hex: async (value) => createHash('sha256').update(value).digest('hex'),
        })
      await readAccessibleSharedResourceBindings(tx, c, boundary, ledger.lines, {
        sha256Hex: async (value) => createHash('sha256').update(value).digest('hex'),
      })
      const scenario: ScenarioInput7 = {
        schemaVersion: 7,
        releaseId: this.identity(m, r.runId),
        workloadSetId: 'material-' + m.id,
        pricingCondition: 'on_demand',
        periods: [],
        workloads: [],
        selection: {},
        baselineSelection: {},
        tca: {
          ...this.scope(m),
          boundaryRevisionId: boundary.id,
          boundaryHash: boundary.payloadHash,
          ledgerRevisionId: ledger.id,
          ledgerHash: ledger.payloadHash,
          policyVersion: TCA_POLICY_VERSION,
          outcomeDefinitionRevisionId: null,
          outcome: { status: 'unknown', reasonCode: 'CUSTOMER_REVIEW_OUTCOME_UNCONFIRMED' },
        },
      }
      const document = await evaluateTca(
        {
          input: scenario,
          boundary,
          ledger,
          evidenceBindings,
          projectionBindings,
          supportBindings,
        },
        { sha256Hex: async (value) => createHash('sha256').update(value).digest('hex') },
      )
      const unavailable = async (): Promise<never> => {
        throw new PlatformError('INTEGRITY_VIOLATION')
      }
      const record = await new TcaEvaluations({
        unitOfWork: { run: unavailable, readSnapshot: unavailable, writeSnapshot: unavailable },
        ids: { next: () => r.runId },
        hasher: { sha256Hex: async (value) => createHash('sha256').update(value).digest('hex') },
        capabilities: caps,
        currentAccess: tx.currentAccess,
      }).freeze(c, { scenario, previewFingerprint: document.fingerprint }, tx)
      if (record.id !== r.runId) throw new PlatformError('INTEGRITY_VIOLATION')
      inputHash = record.document.inputHash
      resultHash = record.document.resultHash
      format = record.document.format
      version = record.document.version
      engineVersion = record.document.engineVersion
      nativeComplete =
        record.document.result.total.status === 'calculated' &&
        record.document.result.unitCost.status === 'calculated'
    } else {
      assertEnterpriseWriterEnabled(caps, 'values')
      if (ledgers.length !== 1)
        throw new PlatformError('VALIDATION_BLOCKED', undefined, {
          details: { missingFields: ['costLedgerRevisionId'] },
        })
      const candidates = await Promise.all(
          datasets.map((n) => tx.measurements.getDatasetRevision(m, n.revisionId)),
        ),
        outcomes = candidates.filter(
          (n) => n?.measurementKind === 'outcome' || n?.measurementKind === 'quality',
        )
      if (outcomes.length !== 1 || !outcomes[0])
        throw new PlatformError('VALIDATION_BLOCKED', undefined, {
          details: { missingFields: ['outcomeDatasetRevisionId'] },
        })
      let first = true
      const unavailable = async (): Promise<never> => {
        throw new PlatformError('INTEGRITY_VIOLATION')
      }
      const v = await new EvaluateEconomicValue({
        unitOfWork: { run: unavailable, readSnapshot: unavailable, writeSnapshot: unavailable },
        ids: {
          next: () => {
            if (first) {
              first = false
              return r.runId
            }
            return randomUUID()
          },
        },
        hasher: { sha256Hex: async (value) => createHash('sha256').update(value).digest('hex') },
        capabilities: caps,
        measurementParser: new EnterpriseMeasurementParser(),
        revenueParser: new EnterpriseRevenueParser(),
        recordObservationAudit: recordEnterpriseObservationAudit,
      }).execute(
        c,
        {
          scope: this.scope(m),
          serviceId: m.serviceId,
          costLedgerRevisionId: ledgers[0]!.revisionId,
          outcomeDatasetRevisionId: outcomes[0].id,
          valueRevisionIds: [],
          investmentAssumption: null,
        },
        tx,
      )
      if (v.id !== r.runId) throw new PlatformError('INTEGRITY_VIOLATION')
      inputHash = v.document.inputHash
      resultHash = v.document.resultHash
      format = v.document.format
      version = v.document.version
      engineVersion = v.document.engineVersion
      nativeComplete =
        v.document.cost.status === 'calculated' &&
        v.document.outcome.status === 'calculated' &&
        v.document.value.status === 'calculated'
    }
    const run: CustomerReviewEvaluationRun = {
      ...this.scope(m),
      runId: r.runId,
      evaluationKind: r.evaluationKind,
      format,
      version,
      engineVersion,
      serviceId: m.serviceId,
      period: m.period,
      inputHash,
      resultHash,
      materialRevisionId: m.id,
      materialManifestHash: m.payloadHash,
      missingFields: m.missingFields,
      remainingSyntheticDependencies: m.remainingSyntheticDependencies,
      syntheticDependency: m.syntheticDependency,
      resultState: this.state(m, nativeComplete),
      nextInput: m.missingFields,
    }
    parseCustomerReviewNativeRun(run, m)
    await this.db.execute(
      sql`insert into customer_review_native_runs(organization_id,data_mode,id,material_revision_id,service_id,evaluation_kind,tca_run_id,economic_revision_id,economic_record_kind,input_hash,result_hash,material_manifest_hash,payload_hash,payload) values(${m.organizationId},${m.dataMode},${r.runId},${m.id},${m.serviceId},${r.evaluationKind},${r.evaluationKind === 'tca' ? r.runId : null},${r.evaluationKind === 'economic' ? r.runId : null},${r.evaluationKind === 'economic' ? 'economic_evaluation' : null},${inputHash},${resultHash},${m.payloadHash},${customerReviewMaterialHash(run)},${JSON.stringify(run)}::jsonb)`,
    )
    return run
  }
  async readFixed(
    _c: RequestContext,
    s: EnterpriseScope,
    id: string,
  ): Promise<CustomerReviewEvaluationRun | null> {
    const result = await this.db.execute(
        sql`select * from customer_review_native_runs where organization_id=${s.organizationId} and data_mode=${s.dataMode} and id=${id}`,
      ),
      row = result.rows[0]
    if (!row) return null
    const material = await this.materials.getRevision(s, String(row.material_revision_id))
    if (!material) throw new PlatformError('INTEGRITY_VIOLATION')
    const run = parseCustomerReviewNativeRun(row.payload, material)
    if (
      run.runId !== row.id ||
      run.serviceId !== row.service_id ||
      run.evaluationKind !== row.evaluation_kind ||
      run.inputHash !== row.input_hash ||
      run.resultHash !== row.result_hash ||
      run.materialManifestHash !== row.material_manifest_hash ||
      customerReviewMaterialHash(run) !== row.payload_hash ||
      (run.evaluationKind === 'tca'
        ? row.tca_run_id !== id ||
          row.economic_revision_id !== null ||
          row.economic_record_kind !== null
        : row.tca_run_id !== null ||
          row.economic_revision_id !== id ||
          row.economic_record_kind !== 'economic_evaluation')
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const refs = material.requirements.flatMap((n) => n.materials.map((m) => m.reference)),
      ledgers = refs.filter((n) => n.kind === 'tca_ledger')
    let nativeComplete = false
    if (run.evaluationKind === 'tca') {
      const v = await this.read.tcaEvaluations.getById(s, id)
      if (
        !v ||
        v.document.inputHash !== run.inputHash ||
        v.document.resultHash !== run.resultHash ||
        v.document.scenario.releaseId !== this.identity(material, id)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const nativeInput = v.document.scenario.tca
      if (!nativeInput) throw new PlatformError('INTEGRITY_VIOLATION')
      if (ledgers.length) {
        if (
          ledgers.some(
            (n) =>
              n.revisionId !== nativeInput.ledgerRevisionId ||
              n.payloadHash !== nativeInput.ledgerHash,
          )
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
      } else {
        const ledger = await this.read.costLedgers.getLedgerRevision(
          s,
          nativeInput.ledgerRevisionId,
        )
        if (
          !ledger ||
          ledger.lines.length !== 1 ||
          ledger.lines[0]!.originalAmount.status !== 'unknown' ||
          ledger.lines[0]!.originalAmount.reasonCode !== 'CUSTOMER_REVIEW_COST_MISSING' ||
          !ledger.lines[0]!.provenance.syntheticDependency
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
      }
      nativeComplete =
        v.document.result.total.status === 'calculated' &&
        v.document.result.unitCost.status === 'calculated'
    } else {
      // Read via the registered observation strict reader, including native cost/outcome/value FK+hash reconciliation.
      const { DrizzleEnterpriseObservationRepository } =
        await import('./enterprise-observation-repository')
      const v = await new DrizzleEnterpriseObservationRepository(this.db).getRevision(
        s,
        'economic_evaluation',
        id,
      )
      if (
        !v ||
        v.recordKind !== 'economic_evaluation' ||
        v.document.inputHash !== run.inputHash ||
        v.document.resultHash !== run.resultHash ||
        v.serviceId !== material.serviceId
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const manifest = v.document.manifest
      if (
        !refs.some(
          (n) =>
            n.kind === 'tca_ledger' &&
            n.revisionId === manifest.costLedgerRevisionId &&
            n.payloadHash === manifest.costLedgerHash,
        ) ||
        !refs.some(
          (n) =>
            n.kind === 'measurement_dataset' &&
            n.revisionId === manifest.outcomeDatasetRevisionId &&
            n.payloadHash === manifest.outcomeDatasetHash,
        ) ||
        manifest.valueRevisions.length !== 0 ||
        manifest.investmentAssumption !== null ||
        canonicalJson(v.document.period) !== canonicalJson(material.period)
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      nativeComplete =
        v.document.cost.status === 'calculated' &&
        v.document.outcome.status === 'calculated' &&
        v.document.value.status === 'calculated'
    }
    if (run.resultState !== this.state(material, nativeComplete))
      throw new PlatformError('INTEGRITY_VIOLATION')
    return run
  }
}
