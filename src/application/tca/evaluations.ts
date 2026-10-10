import { readTcaProjectionBindings } from './fixed-projections'
import { readAccessibleTcaSupportBindings } from './support-charge-access'
import { readAccessibleSharedResourceBindings } from './shared-resource-allocation-source'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import {
  assertEnterpriseWriterEnabled,
  type EnterpriseCapabilities,
} from '@/application/enterprise/capabilities'
import type { EnterpriseDataReference } from '@/application/enterprise/access'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseCurrentReadAccessReader } from '@/application/enterprise/ports/current-access-reader'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { decideEnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import type { ResultDocument3, ScenarioInput7 } from './documents'
import type { TcaEvaluationRecord } from './ports/tca-evaluation-repository'
import { evaluateTca } from './evaluate-tca'
import { enterpriseDataKindForSource, requireTcaEvidenceAccess } from './evidence-access'
import { readTcaPublicTailLatency } from './public-tail-latency'
import type { EnterprisePublicObservationReader } from '@/application/enterprise/ports/public-evidence-observation-reader'
import {
  readProviderInputRef,
  type ProviderInputRef,
} from '@/domain/providers/provider-input-consumption'

export const TCA_PROJECTION_POLICY = 'enterprise-tca-1'
export interface TcaEvaluationView extends EnterpriseScope {
  readonly runId: string
  readonly createdAt: string
  readonly fingerprint: string
  readonly schemaVersion: 3
  readonly projectionPolicyVersion: typeof TCA_PROJECTION_POLICY
  readonly access: 'available' | 'restricted'
  readonly restrictionCodes: readonly string[]
  readonly document: ResultDocument3 | null
  readonly sourceWarnings: readonly { readonly sourceRevisionId: string; readonly state: string }[]
}
export interface TcaEvaluationDependencies {
  readonly unitOfWork: EnterpriseUnitOfWork
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly capabilities: EnterpriseCapabilities
  readonly currentAccess: EnterpriseCurrentReadAccessReader
  readonly publicObservations?: EnterprisePublicObservationReader
}
const restricted = (error: unknown): error is PlatformError =>
  error instanceof PlatformError && ['FORBIDDEN', 'EVIDENCE_ACCESS_REVOKED'].includes(error.code)

/** 고정 원장은 재계산에 사용하고 현재 역할·이용권은 신규 처리와 응답 시점에 확인한다. */
export class TcaEvaluations {
  constructor(private readonly dependencies: TcaEvaluationDependencies) {}
  private request(
    context: RequestContext,
    scope: EnterpriseScope,
    action: 'enterprise.read' | 'enterprise.write' | 'calculation.read',
    references: readonly EnterpriseDataReference[] = [],
  ) {
    return { actor: context.actor, organizationId: scope.organizationId, action, references }
  }
  private async fixed(
    tx: EnterpriseReadPorts,
    context: RequestContext,
    scenario: ScenarioInput7,
    purpose: 'read' | 'process',
  ) {
    const scope = scenario.tca
    if (scope.publicTailLatency && !this.dependencies.publicObservations)
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const publicTailLatency = scope.publicTailLatency
      ? await readTcaPublicTailLatency(
          this.dependencies.publicObservations!,
          scope.publicTailLatency,
        )
      : undefined
    const boundary = await tx.costLedgers.getBoundaryRevision(scope, scope.boundaryRevisionId)
    const ledger = await tx.costLedgers.getLedgerRevision(scope, scope.ledgerRevisionId)
    if (boundary === null || ledger === null) throw new PlatformError('NOT_FOUND')
    if (purpose === 'process') {
      if (tx.costLedgers.validateEconomicEvents) await tx.costLedgers.validateEconomicEvents(ledger)
      else if (
        ledger.lines.some(
          (l) =>
            l.sourceLineKey.startsWith('billing:') || l.tags.some((t) => t.startsWith('billing_')),
        )
      )
        throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    }
    const definition =
      scope.outcomeDefinitionRevisionId === null
        ? null
        : await tx.measurements.getOutcomeDefinition(scope, scope.outcomeDefinitionRevisionId)
    const evidenceBindings = await requireTcaEvidenceAccess(
      tx,
      context,
      boundary,
      ledger.lines,
      purpose,
    )
    const supportBindings = await readAccessibleTcaSupportBindings(
      tx,
      context,
      ledger.lines,
      purpose,
      this.dependencies.hasher,
    )
    const sharedBindings = await readAccessibleSharedResourceBindings(
      tx,
      context,
      boundary,
      ledger.lines,
      this.dependencies.hasher,
    )
    if (
      ledger.lines.some((line) => line.sourceProjection !== undefined) &&
      !tx.legacyPlanProjections
    )
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const projectionBindings = tx.legacyPlanProjections
      ? await readTcaProjectionBindings(tx.legacyPlanProjections, ledger.lines)
      : []
    if (projectionBindings.length > 0) {
      const actor = await tx.currentAccess.requireReadAccess(
        this.request(context, scope, 'calculation.read'),
      )
      if (purpose === 'process')
        for (const p of [
          ...new Map(
            projectionBindings.map((binding) => [binding.projection.id, binding.projection]),
          ).values(),
        ])
          await tx.legacyPlanProjections!.requireCurrentProcessing(p, actor.userId)
    }
    const references: EnterpriseDataReference[] = sharedBindings.flatMap(
      (binding) => binding.references,
    )
    if (tx.costLedgers.validateProviderInputs)
      references.push(
        ...(await tx.costLedgers.validateProviderInputs(
          boundary,
          ledger.lines,
          purpose,
          context.now.toISOString(),
        )),
      )
    else if (ledger.lines.some((line) => line.tags.some((tag) => tag.startsWith('provider-input'))))
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    if (tx.costLedgers.validateLegacyServiceMappings)
      references.push(
        ...(await tx.costLedgers.validateLegacyServiceMappings(
          boundary,
          ledger.lines,
          purpose,
          context.now.toISOString(),
        )),
      )
    else if (
      ledger.lines.some((line) => line.tags.some((tag) => tag.startsWith('legacy-service-')))
    )
      throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    for (const p of [
      ...new Map(
        projectionBindings.map((binding) => [binding.projection.id, binding.projection]),
      ).values(),
    ])
      references.push(...(await tx.legacyPlanProjections!.requiredAccessReferences(p)))
    for (const line of ledger.lines)
      if (line.origin === 'organization_record')
        references.push({
          kind: 'organization',
          organizationId: scope.organizationId,
          dataKind: enterpriseDataKindForSource(line.provenance.sourceKind),
        })
    for (const fixed of evidenceBindings)
      if (fixed.binding.source.context.scope === 'organization')
        references.push({
          kind: 'organization',
          organizationId: scope.organizationId,
          dataKind: enterpriseDataKindForSource(fixed.binding.source.sourceKind),
        })
    if (definition !== null)
      references.push({
        kind: 'organization',
        organizationId: scope.organizationId,
        dataKind: 'measurement',
      })
    await tx.currentAccess.requireReadAccess(
      this.request(context, scope, 'enterprise.read', references),
    )
    return {
      boundary,
      ledger,
      definition,
      evidenceBindings,
      projectionBindings,
      supportBindings,
      references,
      ...(publicTailLatency === undefined ? {} : { publicTailLatency }),
    }
  }
  async authorizeReplay(
    context: RequestContext,
    scenario: ScenarioInput7,
    tx: EnterpriseTransactionalPorts,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'tca')
    await tx.currentAccess.requireWriteAccess(
      this.request(context, scenario.tca, 'enterprise.write'),
    )
    const fixed = await this.fixed(tx, context, scenario, 'process')
    return tx.currentAccess.requireWriteAccess(
      this.request(context, scenario.tca, 'enterprise.write', fixed.references),
    )
  }
  async readForDecision(
    context: RequestContext,
    scope: EnterpriseScope,
    ref: { readonly runId: string; readonly fingerprint: string },
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' = 'process',
  ) {
    await tx.currentAccess.requireReadAccess(this.request(context, scope, 'enterprise.read'))
    const record = await tx.tcaEvaluations.getById(scope, ref.runId)
    if (!record) throw new PlatformError('NOT_FOUND')
    if (record.document.fingerprint !== ref.fingerprint)
      throw new PlatformError('FINGERPRINT_CHANGED')
    // 과거 문서는 해당 아티팩트로 읽고, 조회와 신규 처리의 현재 권리를 구분합니다.
    const fixed = await this.fixed(tx, context, record.document.scenario, purpose)
    return { record, boundary: fixed.boundary }
  }
  async preview(
    context: RequestContext,
    scenario: ScenarioInput7,
    transaction?: EnterpriseReadPorts,
  ) {
    const work = async (tx: EnterpriseReadPorts) => {
      await tx.currentAccess.requireReadAccess(
        this.request(context, scenario.tca, 'enterprise.read'),
      )
      const fixed = await this.fixed(tx, context, scenario, 'process')
      return evaluateTca({ input: scenario, ...fixed }, this.dependencies.hasher)
    }
    if (transaction) return work(transaction)
    const document = await this.dependencies.unitOfWork.readSnapshot(work)
    await this.dependencies.currentAccess.requireReadAccess(
      this.request(context, scenario.tca, 'enterprise.read'),
    )
    await this.dependencies.unitOfWork.readSnapshot((tx) =>
      this.fixed(tx, context, scenario, 'process'),
    )
    return document
  }
  async freeze(
    context: RequestContext,
    input: { readonly scenario: ScenarioInput7; readonly previewFingerprint: string },
    tx: EnterpriseTransactionalPorts,
  ): Promise<TcaEvaluationRecord> {
    const actor = await this.authorizeReplay(context, input.scenario, tx)
    const fixed = await this.fixed(tx, context, input.scenario, 'process')
    const document = await evaluateTca(
      { input: input.scenario, ...fixed },
      this.dependencies.hasher,
    )
    if (document.fingerprint !== input.previewFingerprint) throw new PlatformError('STALE_REVISION')
    const existing = await tx.tcaEvaluations.findByInputHash(input.scenario.tca, document.inputHash)
    if (existing !== null) return existing
    const record: TcaEvaluationRecord = {
      organizationId: input.scenario.tca.organizationId,
      dataMode: input.scenario.tca.dataMode,
      id: this.dependencies.ids.next(),
      createdBy: actor.userId,
      createdAt: context.now.toISOString(),
      document,
    }
    await tx.tcaEvaluations.insert(record)
    try {
      await recordAuditEvent(
        { ...context, actor },
        {
          organizationId: record.organizationId,
          action: 'enterprise.tca_evaluated',
          targetId: record.id,
          details: {
            runId: record.id,
            inputHash: document.inputHash,
            resultHash: document.resultHash,
            fingerprint: document.fingerprint,
            schemaVersion: 3,
          },
        },
        tx.audit,
      )
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    return record
  }
  private async project(
    tx: EnterpriseReadPorts,
    context: RequestContext,
    record: TcaEvaluationRecord,
  ): Promise<TcaEvaluationView> {
    await tx.currentAccess.requireReadAccess(this.request(context, record, 'enterprise.read'))
    const metadata = {
      organizationId: record.organizationId,
      dataMode: record.dataMode,
      runId: record.id,
      createdAt: record.createdAt,
      fingerprint: record.document.fingerprint,
      schemaVersion: 3 as const,
      projectionPolicyVersion: TCA_PROJECTION_POLICY as typeof TCA_PROJECTION_POLICY,
    }
    try {
      const fixed = await this.fixed(tx, context, record.document.scenario, 'read')
      const sourceWarnings: { sourceRevisionId: string; state: string }[] = []
      const sources = fixed.evidenceBindings.map((v) => ({
        id: v.binding.source.id,
        context: v.binding.source.context,
      }))
      for (const line of fixed.ledger.lines) {
        const ref = readProviderInputRef(line.tags)
        if (!ref) continue
        const provider = await tx.providerOfferings?.getFrozenInput(record, ref.inputId)
        if (!provider) throw new PlatformError('INTEGRITY_VIOLATION')
        for (const binding of provider.inputManifest.evidenceBindings)
          sources.push({ ...binding.source, context: binding.context })
      }
      for (const source of sources) {
        const control = await tx.evidence.getSourceControl(source.context, source.id)
        if (
          control &&
          control.state !== 'available' &&
          !sourceWarnings.some((w) => w.sourceRevisionId === source.id)
        )
          sourceWarnings.push({ sourceRevisionId: source.id, state: control.state })
      }
      return {
        ...metadata,
        access: 'available',
        restrictionCodes: [],
        document: record.document,
        sourceWarnings,
      }
    } catch (error) {
      if (!restricted(error)) throw error
      return {
        ...metadata,
        access: 'restricted',
        restrictionCodes: [error.code],
        document: null,
        sourceWarnings: [],
      }
    }
  }
  async read(
    context: RequestContext,
    scope: EnterpriseScope,
    runId: string,
  ): Promise<TcaEvaluationView> {
    const record = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(this.request(context, scope, 'enterprise.read'))
      const value = await tx.tcaEvaluations.getById(scope, runId)
      if (value === null) throw new PlatformError('NOT_FOUND')
      return value
    })
    await this.dependencies.currentAccess.requireReadAccess(
      this.request(context, scope, 'enterprise.read'),
    )
    return this.dependencies.unitOfWork.readSnapshot((tx) => this.project(tx, context, record))
  }
  async exportCsv(
    context: RequestContext,
    scope: EnterpriseScope,
    input: {
      readonly runId: string
      readonly expectedFingerprint: string
      readonly projection: 'full' | 'restricted'
    },
  ) {
    const view = await this.read(context, scope, input.runId)
    if (view.fingerprint !== input.expectedFingerprint)
      throw new PlatformError('FINGERPRINT_CHANGED')
    if (input.projection === 'full' && view.access !== 'available')
      throw new PlatformError('FORBIDDEN')
    await this.dependencies.unitOfWork.writeSnapshot(async (tx) => {
      const actor = await tx.currentAccess.requireWriteAccess(
        this.request(context, scope, 'enterprise.read'),
      )
      const record = await tx.tcaEvaluations.getById(scope, input.runId)
      if (!record) throw new PlatformError('NOT_FOUND')
      const fresh = await this.project(tx, context, record)
      if (input.projection === 'full' && fresh.access !== 'available')
        throw new PlatformError('FORBIDDEN')
      if (input.projection === 'full') await this.requireReportRights(tx, context, record)
      await recordAuditEvent(
        { ...context, actor },
        {
          organizationId: scope.organizationId,
          action: 'enterprise.evaluation_exported',
          targetId: input.runId,
          details: {
            runId: input.runId,
            format: 'csv',
            projectionPolicyVersion: `${TCA_PROJECTION_POLICY}-${input.projection}`,
            fingerprint: view.fingerprint,
          },
        },
        tx.audit,
      )
    })
    const fresh = await this.read(context, scope, input.runId)
    if (input.projection === 'full' && fresh.access !== 'available')
      throw new PlatformError('FORBIDDEN')
    if (input.projection === 'full')
      await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
        const record = await tx.tcaEvaluations.getById(scope, input.runId)
        if (!record) throw new PlatformError('NOT_FOUND')
        await this.requireReportRights(tx, context, record)
      })
    const cell = (value: string) =>
      '"' + (/^[=+\-@\t\r]/.test(value) ? "'" + value : value).replaceAll('"', '""') + '"'
    const rows: string[][] = [
      [
        'runId',
        'fingerprint',
        'projectionPolicyVersion',
        'projection',
        'dataMode',
        'syntheticDependency',
        'recognitionBasis',
        'lineRevisionId',
        'status',
        'amount',
        'currency',
        'reasonCode',
      ],
    ]
    const prefix = [
      fresh.runId,
      fresh.fingerprint,
      `${fresh.projectionPolicyVersion}-${input.projection}`,
      input.projection,
      fresh.dataMode,
    ]
    if (input.projection === 'restricted')
      rows.push([...prefix, '', '', '', 'restricted', '', '', 'ACCESS_RESTRICTED'])
    else
      for (const row of fresh.document!.result.rows)
        rows.push([
          ...prefix,
          String(fresh.document!.result.syntheticDependency),
          fresh.document!.result.recognitionBasis,
          row.lineRevisionId,
          row.cost.status,
          row.cost.status === 'calculated' ? row.cost.value.amount : '',
          row.cost.status === 'calculated' ? row.cost.value.currency : '',
          row.cost.status === 'calculated' ? '' : row.cost.reasonCode,
        ])
    const publicTail =
      input.projection === 'full' ? fresh.document?.result.publicTailLatency : undefined
    if (input.projection === 'full') {
      const providers = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
        const record = await tx.tcaEvaluations.getById(scope, input.runId)
        if (!record) throw new PlatformError('NOT_FOUND')
        await this.requireReportRights(tx, context, record)
        const fixed = await this.fixed(tx, context, record.document.scenario, 'read')
        const refs = new Map<string, ProviderInputRef>()
        for (const line of fixed.ledger.lines) {
          const ref = readProviderInputRef(line.tags)
          if (ref) refs.set(line.id, ref)
        }
        return refs
      })
      if (providers.size) {
        rows[0]!.push(
          'providerInputId',
          'providerInputHash',
          'providerPriceBasis',
          'providerPriceScope',
        )
        for (const row of rows.slice(1)) {
          const ref = providers.get(row[7]!)
          row.push(
            ref?.inputId ?? '',
            ref?.inputHash ?? '',
            ref?.priceBasis ?? '',
            ref ? 'provider_price_subtotal' : '',
          )
        }
      }
    }
    if (publicTail) {
      rows[0]!.push(
        'publicTailStatus',
        'publicTailSourceRevisionId',
        'publicTailNormalizedHash',
        'publicTailRowId',
        'publicTailRawRowHash',
        'publicTailRawRowHashVersion',
        'publicTailConditions',
        'publicTailLimits',
        'publicTailTtftMeasured',
        'publicTailItlMeasured',
        'publicTailRights',
        'publicTailSyntheticDependency',
        'publicTailJointSuccessRate',
        'publicTailCustomerQualityConfirmed',
        'publicTailPublicationAllowed',
      )
      if (rows.length === 1) rows.push([...prefix, '', '', '', 'public_reference_only', '', '', ''])
      for (const row of rows.slice(1))
        row.push(
          publicTail.evaluation.status,
          publicTail.source.revisionId,
          publicTail.source.normalizedHash,
          publicTail.evaluation.row.rowId,
          publicTail.evaluation.row.rawRowHash,
          publicTail.rawRowHashVersion,
          JSON.stringify(publicTail.conditions),
          JSON.stringify({
            ttft: publicTail.evaluation.checks.ttft.limit,
            itl: publicTail.evaluation.checks.itl.limit,
          }),
          publicTail.evaluation.checks.ttft.measured === null
            ? ''
            : JSON.stringify(publicTail.evaluation.checks.ttft.measured),
          publicTail.evaluation.checks.itl.measured === null
            ? ''
            : JSON.stringify(publicTail.evaluation.checks.itl.measured),
          publicTail.source.rights,
          String(publicTail.source.syntheticDependency),
          '',
          'false',
          'false',
        )
    }
    return {
      filename: `tca-${fresh.runId}.csv`,
      content: '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n',
    }
  }
  private async requireReportRights(
    tx: EnterpriseReadPorts,
    context: RequestContext,
    record: TcaEvaluationRecord,
  ) {
    const fixed = await this.fixed(tx, context, record.document.scenario, 'read')
    if (tx.costLedgers.validateProviderInputs)
      await tx.costLedgers.validateProviderInputs(
        fixed.boundary,
        fixed.ledger.lines,
        'internal_report',
        context.now.toISOString(),
      )
    for (const support of fixed.supportBindings) {
      const sourceLedger = await tx.costLedgers.getLedgerRevision(record, support.sourceLedger.id)
      const sourceBoundary = sourceLedger
        ? await tx.costLedgers.getBoundaryRevision(record, sourceLedger.boundaryRevisionId)
        : null
      if (!sourceLedger || !sourceBoundary) throw new PlatformError('INTEGRITY_VIOLATION')
      if (tx.costLedgers.validateProviderInputs)
        await tx.costLedgers.validateProviderInputs(
          sourceBoundary,
          sourceLedger.lines,
          'internal_report',
          context.now.toISOString(),
        )
    }
    if (tx.costLedgers.validateLegacyServiceMappings)
      await tx.costLedgers.validateLegacyServiceMappings(
        fixed.boundary,
        fixed.ledger.lines,
        'internal_report',
        context.now.toISOString(),
      )
    for (const entry of fixed.evidenceBindings) {
      const source = entry.binding.source
      const control = await tx.evidence.getSourceControl(source.context, source.id)
      const rights = control?.currentRightsRevisionId
        ? await tx.evidence.getRightsRevision(source.context, control.currentRightsRevisionId)
        : null
      if (
        !rights ||
        !decideEnterpriseSourceUse(rights, 'internal_report', context.now.toISOString()).allowed
      )
        throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    }
  }
}
