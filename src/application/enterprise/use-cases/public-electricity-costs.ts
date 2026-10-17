import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type {
  EnterpriseObservationUnitOfWork,
  ObservationTransactionalPorts,
} from '../ports/observation-unit-of-work'
import type { PublicElectricityCaseSelection } from '../dtos/public-electricity-profile'
import type { PrepareSyntheticElectricityProfile } from './prepare-synthetic-electricity-profile'
import { projectPublicElectricityCost } from '../project-public-electricity-cost'
import { requireTcaEvidenceAccess } from '@/application/tca/evidence-access'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import { tcaCostDto } from '@/application/tca/evaluate-tca'
import { TcaEvaluations } from '@/application/tca/evaluations'
import type { EnterpriseDecisions } from './decisions'
import type { ScenarioInput7 } from '@/application/tca/documents'
import { readElectricityProof } from '../public-electricity-proof'
import type { StoredDecisionWorkflowEvaluation } from '../ports/enterprise-evaluation-repository'

export class PublicElectricityCosts {
  constructor(
    private readonly deps: {
      unitOfWork: EnterpriseObservationUnitOfWork
      source: PrepareSyntheticElectricityProfile
      decisions: EnterpriseDecisions
      hasher: Hasher
      ids: IdGenerator
      capabilities: EnterpriseCapabilities
      requestNow?: () => Date
    },
  ) {}
  private fresh(c: RequestContext) {
    return { ...c, now: this.deps.requestNow?.() ?? new Date() }
  }
  async preview(c: RequestContext, input: PublicElectricityCaseSelection) {
    const read = async (tx: import('../ports/enterprise-unit-of-work').EnterpriseReadPorts) => {
      const prepared = await this.deps.source.readInSnapshot(this.fresh(c), input, tx, 'read')
      const scope = { organizationId: input.organizationId, dataMode: input.dataMode }
      const evaluation = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
        this.fresh(c),
        { scope, caseId: input.caseId, evaluationRunId: input.evaluationRunId },
        { now: () => this.fresh(c).now.toISOString() },
        tx,
        'read',
      )
      let reasonCode: string | null = evaluation.document.result.inputManifest.tcaInputs.some(
        (ref) => ref.alternativeRevisionId === input.alternativeRevisionId,
      )
        ? 'EXISTING_COSTS_REQUIRE_COMBINED_LEDGER'
        : null
      if (
        reasonCode === null &&
        (!this.deps.capabilities.tca || !this.deps.capabilities.decision_evaluations)
      )
        reasonCode = 'ENGINE_VERSION_UNAVAILABLE'
      if (reasonCode === null && prepared && !prepared.frame.materializable)
        reasonCode = 'SUPPLIER_POWER_ADDITION_NOT_PERMITTED'
      if (reasonCode === null) {
        try {
          await tx.currentAccess.requireReadAccess({
            actor: c.actor,
            organizationId: input.organizationId,
            action: 'enterprise.write',
            references: prepared?.profile.dataReferences ?? [],
          })
          await this.deps.source.requirePublicTariffInSnapshot(this.fresh(c), tx, 'process')
        } catch (error) {
          if (!(error instanceof PlatformError)) throw error
          reasonCode =
            error.publicMessage === 'PUBLIC_TARIFF_CAPTURE_NOT_READY'
              ? 'PUBLIC_TARIFF_CAPTURE_NOT_READY'
              : error.code
        }
      }
      if (prepared) await this.deps.source.recheckInSnapshot(this.fresh(c), prepared, tx, 'read')
      return { prepared, reasonCode, canCreateEvaluation: reasonCode === null }
    }
    const initial = await this.deps.unitOfWork.readSnapshot(read)
    const latest = await this.deps.unitOfWork.readSnapshot(read)
    if (canonicalJson(initial) !== canonicalJson(latest)) throw new PlatformError('STALE_REVISION')
    return {
      ...input,
      prepared: latest.prepared !== null,
      source: latest.prepared?.profile ?? null,
      evidence: latest.prepared?.pins ?? null,
      cost: latest.prepared ? tcaCostDto(latest.prepared.frame.serviceCost) : null,
      billingReference: latest.prepared ? tcaCostDto(latest.prepared.frame.result.total) : null,
      canCreateEvaluation: latest.canCreateEvaluation,
      reasonCode: latest.reasonCode,
      currentTariffConfirmed: false as const,
      actualInvoiceConfirmed: false as const,
      syntheticDependency: true as const,
    }
  }
  async authorizeReplay(
    c: RequestContext,
    input: PublicElectricityCaseSelection,
    tx: ObservationTransactionalPorts,
  ) {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'tca')
    const prepared = await this.deps.source.readInSnapshot(this.fresh(c), input, tx, 'process')
    if (!prepared) throw new PlatformError('VALIDATION_REQUIRED', 'ELECTRICITY_PROFILE_NOT_READY')
    await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.organizationId,
      action: 'enterprise.write',
      references: prepared.profile.dataReferences,
    })
    if (!prepared.frame.materializable)
      throw new PlatformError('VALIDATION_REQUIRED', 'SUPPLIER_POWER_ADDITION_NOT_PERMITTED')
  }
  async execute(
    c: RequestContext,
    input: PublicElectricityCaseSelection,
    transaction?: ObservationTransactionalPorts,
  ) {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'tca')
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'decision_evaluations')
    const work = async (tx: ObservationTransactionalPorts) => {
      const scope = { organizationId: input.organizationId, dataMode: input.dataMode },
        clock = { now: () => this.fresh(c).now.toISOString() }
      const source = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
        c,
        { scope, caseId: input.caseId, evaluationRunId: input.evaluationRunId },
        clock,
        tx,
        'process',
      )
      if (source.document.fingerprint !== input.evaluationFingerprint)
        throw new PlatformError('FINGERPRINT_CHANGED')
      const originalRefs = source.document.result.inputManifest.tcaInputs
      if (originalRefs.some((ref) => ref.alternativeRevisionId === input.alternativeRevisionId))
        throw new PlatformError('VALIDATION_REQUIRED', 'EXISTING_COSTS_REQUIRE_COMBINED_LEDGER')
      const baseline = source.document.result.inputManifest.caseInput.baselineAlternativeRevisionId
      const baselineRef = originalRefs.find((ref) => ref.alternativeRevisionId === baseline)
      const baselineTca = baselineRef
        ? await tx.tcaEvaluations.getById(scope, baselineRef.runId)
        : null
      if (
        !baselineTca ||
        baselineTca.document.fingerprint !== baselineRef?.fingerprint ||
        source.document.result.inputManifest.comparisonScope.costBasis !== 'period_cost'
      )
        throw new PlatformError('VALIDATION_REQUIRED', 'BASELINE_PERIOD_COST_UNAVAILABLE')
      await this.deps.source.requirePublicTariffInSnapshot(this.fresh(c), tx, 'process')
      try {
        const prepared = await this.deps.source.prepareInSnapshot(c, input, tx)
        const actor = await tx.currentAccess.requireWriteAccess({
          actor: c.actor,
          organizationId: input.organizationId,
          action: 'enterprise.write',
          references: prepared.profile.dataReferences,
        })
        const logicalCommandId = `public-electricity:${prepared.pins.profile.ref.revisionId}`
        const h = await this.deps.hasher.sha256Hex(
          canonicalJson({
            action: 'decision.workflow.freeze',
            actor: actor.userId,
            scope,
            caseId: input.caseId,
            key: logicalCommandId,
          }),
        )
        const workflowId = `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`
        const existing = await tx.evaluations.getWorkflowById(scope, workflowId)
        if (existing) {
          await this.deps.decisions.readWorkflowEvaluationInSnapshot(
            this.fresh(c),
            { scope, caseId: input.caseId, evaluationRunId: existing.id },
            clock,
            tx,
            'process',
          )
          return this.output(input, prepared, existing, tx)
        }
        const projected = await projectPublicElectricityCost(c, input, prepared, prepared.pins, {
          hasher: this.deps.hasher,
          ids: this.deps.ids,
          userId: actor.userId,
        })
        await requireTcaEvidenceAccess(
          tx,
          this.fresh(c),
          projected.boundary,
          [projected.line],
          'process',
        )
        await tx.costLedgers.insertBoundaryRevision(projected.boundary)
        await tx.costLedgers.insertLedger({
          organizationId: input.organizationId,
          dataMode: input.dataMode,
          id: projected.ledger.entityId,
          currentRevisionId: null,
          generation: 0,
          createdAt: projected.ledger.createdAt,
          updatedAt: projected.ledger.createdAt,
          createdBy: actor.userId,
        })
        await tx.costLedgers.insertCostLineRevision(projected.line)
        if (
          !(await tx.costLedgers.saveLedgerRevision(input, {
            revision: projected.ledger,
            expectedRevisionId: null,
            expectedGeneration: 0,
          }))
        )
          throw new PlatformError('STALE_REVISION')
        await recordAuditEvent(
          { ...c, actor },
          {
            organizationId: input.organizationId,
            action: 'enterprise.cost_ledger_revised',
            targetId: projected.ledger.entityId,
            beforeRevisionId: null,
            afterRevisionId: projected.ledger.id,
            details: {
              revisionId: projected.ledger.id,
              generation: 1,
              dataMode: input.dataMode,
              boundaryRevisionId: projected.boundary.id,
              lineCount: 1,
            },
          },
          tx.audit,
        )
        const tca = new TcaEvaluations({ ...this.deps, currentAccess: tx.currentAccess })
        const scenario: ScenarioInput7 = {
          ...baselineTca.document.scenario,
          schemaVersion: 7,
          tca: {
            ...scope,
            boundaryRevisionId: projected.boundary.id,
            boundaryHash: projected.boundary.payloadHash,
            ledgerRevisionId: projected.ledger.id,
            ledgerHash: projected.ledger.payloadHash,
            policyVersion: 'tca-recognition/1',
            outcomeDefinitionRevisionId:
              source.document.result.inputManifest.caseInput.outcomeDefinitionRevisionId,
            outcome: { status: 'unknown', reasonCode: 'ELECTRICITY_OUTCOME_UNCONFIRMED' },
          },
        }
        const tcaPreview = await tca.preview(c, scenario, tx)
        const fixedTca = await tca.freeze(
          c,
          { scenario, previewFingerprint: tcaPreview.fingerprint },
          tx,
        )
        const command = {
          scope,
          caseId: input.caseId,
          expectedCaseRevisionId: source.caseRevisionId,
          logicalCommandId,
          tcaEvaluations: [
            ...originalRefs.map(({ alternativeRevisionId, runId, fingerprint }) => ({
              alternativeRevisionId,
              runId,
              fingerprint,
            })),
            {
              alternativeRevisionId: input.alternativeRevisionId,
              runId: fixedTca.id,
              fingerprint: fixedTca.document.fingerprint,
            },
          ],
        }
        const workflowPreview = await this.deps.decisions.previewWorkflow(c, command, clock, tx)
        const workflow = await this.deps.decisions.freezeWorkflow(
          c,
          { ...command, previewFingerprint: workflowPreview.previewFingerprint },
          clock,
          tx,
        )
        await this.deps.source.readInSnapshot(this.fresh(c), input, tx, 'process')
        return this.output(input, prepared, workflow, tx)
      } catch (error) {
        throw Object.assign(new PlatformError('INTEGRITY_VIOLATION'), { cause: error })
      }
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
  private async output(
    input: PublicElectricityCaseSelection,
    prepared: NonNullable<
      Awaited<ReturnType<PrepareSyntheticElectricityProfile['readInSnapshot']>>
    >,
    workflow: StoredDecisionWorkflowEvaluation,
    tx: ObservationTransactionalPorts,
  ) {
    const ref = workflow.document.result.inputManifest.tcaInputs.find(
      (value) => value.alternativeRevisionId === input.alternativeRevisionId,
    )
    const tca = ref ? await tx.tcaEvaluations.getById(input, ref.runId) : null
    const ledger = tca
      ? await tx.costLedgers.getLedgerRevision(input, tca.document.scenario.tca.ledgerRevisionId)
      : null
    const boundary = ledger
      ? await tx.costLedgers.getBoundaryRevision(input, ledger.boundaryRevisionId)
      : null
    if (
      !ref ||
      !tca ||
      tca.document.fingerprint !== ref.fingerprint ||
      !ledger ||
      !boundary ||
      ledger.lines.length !== 1 ||
      readElectricityProof(ledger.lines[0]!.tags)?.profile.evidenceId !==
        prepared.pins.profile.ref.revisionId
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return {
      ...input,
      ledgerId: ledger.entityId,
      ledgerRevisionId: ledger.id,
      ledgerHash: ledger.payloadHash,
      boundaryRevisionId: boundary.id,
      boundaryHash: boundary.payloadHash,
      tcaEvaluationRunId: tca.id,
      tcaFingerprint: tca.document.fingerprint,
      workflowEvaluationRunId: workflow.id,
      workflowFingerprint: workflow.document.fingerprint,
      profile: prepared.profile,
      evidence: prepared.pins,
      cost: tcaCostDto(prepared.frame.serviceCost),
      billingReference: tcaCostDto(prepared.frame.result.total),
      tcaTotal: tca.document.result.total,
      currentTariffConfirmed: false as const,
      actualInvoiceConfirmed: false as const,
      syntheticDependency: true as const,
    }
  }
}
