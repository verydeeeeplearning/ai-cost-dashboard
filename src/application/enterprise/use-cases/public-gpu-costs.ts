import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  EnterpriseObservationUnitOfWork,
  ObservationTransactionalPorts,
} from '../ports/observation-unit-of-work'
import type { EnterpriseCapabilities } from '../capabilities'
import { assertEnterpriseWriterEnabled } from '../capabilities'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { EnterpriseDecisions } from './decisions'
import type { PreparePublicGpuProviderInput } from './prepare-public-gpu-provider-input'
import type { PrepareSyntheticCloudGpuProfile } from './prepare-synthetic-cloud-gpu-profile'
import type { ProviderInputConsumers } from '@/application/providers/provider-input-consumers'
import type { PublicGpuFromProfileInput } from '../dtos/public-gpu-profile'
import { publicGpuProfileLineKey } from '../public-gpu-proof'
import {
  TCA_CATEGORIES,
  assertCostBoundaryRevision,
  type CostBoundaryRevision,
} from '@/domain/tca/cost-boundary-revision'
import { enterpriseRevisionHash } from '../revision-hash'
import { TcaEvaluations } from '@/application/tca/evaluations'
import type { ScenarioInput7 } from '@/application/tca/documents'
import { tcaCostDto } from '@/application/tca/evaluate-tca'

export class PublicGpuCosts {
  constructor(
    private readonly deps: {
      unitOfWork: EnterpriseObservationUnitOfWork
      capabilities: EnterpriseCapabilities
      hasher: Hasher
      ids: IdGenerator
      decisions: EnterpriseDecisions
      provider: PreparePublicGpuProviderInput
      profiles: PrepareSyntheticCloudGpuProfile
      consumer: ProviderInputConsumers
      requestNow?: () => Date
    },
  ) {}
  private fresh(c: RequestContext): RequestContext {
    return { actor: c.actor, requestId: c.requestId, now: this.deps.requestNow?.() ?? new Date() }
  }
  async authorizeReplay(
    c: RequestContext,
    input: PublicGpuFromProfileInput,
    tx: ObservationTransactionalPorts,
  ) {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'provider_offerings')
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'tca')
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'decision_evaluations')
    const fixed = await this.deps.profiles.readFixed(this.fresh(c), input, tx, 'process')
    if (!fixed) throw new PlatformError('VALIDATION_REQUIRED', 'FIXED_CLOUD_GPU_PROFILE_NOT_READY')
    await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.organizationId,
      action: 'enterprise.write',
      references: fixed.body.dataReferences,
    })
    const original = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
      this.fresh(c),
      { scope: input, caseId: input.caseId, evaluationRunId: input.evaluationRunId },
      { now: () => this.fresh(c).now.toISOString() },
      tx,
      'process',
    )
    if (original.document.fingerprint !== input.evaluationFingerprint)
      throw new PlatformError('FINGERPRINT_CHANGED')
    const revision = await tx.cases.getRevision(input, original.caseRevisionId)
    if (
      !revision ||
      (revision.currency !== 'USD' &&
        (revision.currency !== 'KRW' || !(await tx.publicFixedFx?.read(this.fresh(c), 'process'))))
    )
      throw new PlatformError('VALIDATION_REQUIRED', 'FIXED_PUBLIC_FX_REFERENCE_NOT_READY')
  }
  async execute(
    c: RequestContext,
    input: PublicGpuFromProfileInput,
    transaction?: ObservationTransactionalPorts,
  ) {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'provider_offerings')
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'tca')
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'decision_evaluations')
    const work = async (tx: ObservationTransactionalPorts) => {
      const scope = { organizationId: input.organizationId, dataMode: input.dataMode },
        clock = { now: () => this.fresh(c).now.toISOString() }
      const original = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
        this.fresh(c),
        { scope, caseId: input.caseId, evaluationRunId: input.evaluationRunId },
        clock,
        tx,
        'process',
      )
      if (original.document.fingerprint !== input.evaluationFingerprint)
        throw new PlatformError('FINGERPRINT_CHANGED')
      const revision = await tx.cases.getRevision(scope, original.caseRevisionId),
        alternative = await tx.cases.getAlternativeRevision(scope, input.alternativeRevisionId)
      const refs = original.document.result.inputManifest.tcaInputs
      if (
        !revision ||
        !alternative ||
        alternative.caseRevisionId !== revision.id ||
        refs.some((v) => v.alternativeRevisionId === input.alternativeRevisionId)
      )
        throw new PlatformError('VALIDATION_REQUIRED', 'EXISTING_COSTS_REQUIRE_COMBINED_LEDGER')
      const baselineRef = refs.find(
        (v) => v.alternativeRevisionId === revision.baselineAlternativeRevisionId,
      )
      const baseline = baselineRef
        ? await tx.tcaEvaluations.getById(scope, baselineRef.runId)
        : null
      if (
        !baseline ||
        baseline.document.fingerprint !== baselineRef?.fingerprint ||
        revision.costBasis !== 'period_cost'
      )
        throw new PlatformError('VALIDATION_REQUIRED', 'BASELINE_PERIOD_COST_UNAVAILABLE')
      const fx =
        revision.currency === 'USD' ? null : await tx.publicFixedFx?.read(this.fresh(c), 'process')
      if (revision.currency !== 'USD' && (revision.currency !== 'KRW' || !fx))
        throw new PlatformError('VALIDATION_REQUIRED', 'FIXED_PUBLIC_FX_REFERENCE_NOT_READY')
      const prepared = await this.deps.provider.prepare(this.fresh(c), input, tx),
        body = prepared.fixed.body
      const actor = await tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.write',
        references: body.dataReferences,
      })
      const rawBoundary: CostBoundaryRevision = {
        ...scope,
        id: this.deps.ids.next(),
        entityId: this.deps.ids.next(),
        revisionNo: 1,
        parentRevisionId: null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdBy: actor.userId,
        createdAt: clock.now(),
        target: {
          type: 'service',
          serviceId: body.serviceId,
          serviceRevisionId: body.serviceRevisionId,
        },
        period: body.profile.period,
        reportingCurrency: revision.currency,
        recognitionBasis: 'period_cost',
        taxonomyVersion: 'tca-taxonomy/1',
        taxPolicy: 'reported',
        fxPolicyRevisionId: fx?.revisionId ?? null,
        allocationPolicyRevisionId: null,
        categoryScope: TCA_CATEGORIES.map((categoryId) => ({
          categoryId,
          status: categoryId === 'compute' ? 'included' : 'unknown',
          reason:
            categoryId === 'compute'
              ? null
              : '인스턴스 임대 부분 외 원가·고객 조건은 미확인입니다.',
          ownerRole: '안건 담당자',
        })),
        expectedInputs: [
          {
            key: publicGpuProfileLineKey(prepared.fixed.evidence),
            categoryId: 'compute',
            required: true,
          },
        ],
      }
      const boundary = {
        ...rawBoundary,
        payloadHash: await enterpriseRevisionHash(rawBoundary, this.deps.hasher),
      }
      assertCostBoundaryRevision(boundary)
      await tx.costLedgers.insertBoundaryRevision(boundary)
      const selection = {
        scope,
        providerInput: {
          inputId: prepared.input.id,
          inputHash: prepared.input.payloadHash,
          priceBasis: prepared.price.priceBasis,
        },
        boundaryRevisionId: boundary.id,
        sourceLineKey: publicGpuProfileLineKey(prepared.fixed.evidence),
        categoryId: 'compute' as const,
        cashDate: null,
      }
      const costPreview = await this.deps.consumer.previewInSnapshot(this.fresh(c), selection, tx)
      const saved = await this.deps.consumer.save(
        this.fresh(c),
        { ...selection, previewFingerprint: costPreview.previewFingerprint },
        tx,
      )
      const evaluations = new TcaEvaluations({ ...this.deps, currentAccess: tx.currentAccess })
      const scenario: ScenarioInput7 = {
        ...baseline.document.scenario,
        schemaVersion: 7,
        tca: {
          ...scope,
          boundaryRevisionId: boundary.id,
          boundaryHash: boundary.payloadHash,
          ledgerRevisionId: saved.revision.id,
          ledgerHash: saved.revision.payloadHash,
          policyVersion: 'tca-recognition/1',
          outcomeDefinitionRevisionId: revision.outcomeDefinitionRevisionId,
          outcome: { status: 'unknown', reasonCode: 'CLOUD_GPU_OUTCOME_UNCONFIRMED' },
        },
      }
      const preview = await evaluations.preview(this.fresh(c), scenario, tx),
        tca = await evaluations.freeze(
          this.fresh(c),
          { scenario, previewFingerprint: preview.fingerprint },
          tx,
        )
      const command = {
        scope,
        caseId: input.caseId,
        expectedCaseRevisionId: revision.id,
        logicalCommandId: `public-gpu:${prepared.fixed.evidence.id}`,
        tcaEvaluations: [
          ...refs.map(({ alternativeRevisionId, runId, fingerprint }) => ({
            alternativeRevisionId,
            runId,
            fingerprint,
          })),
          {
            alternativeRevisionId: input.alternativeRevisionId,
            runId: tca.id,
            fingerprint: tca.document.fingerprint,
          },
        ],
      }
      const workflowPreview = await this.deps.decisions.previewWorkflow(
          this.fresh(c),
          command,
          clock,
          tx,
        ),
        workflow = await this.deps.decisions.freezeWorkflow(
          this.fresh(c),
          { ...command, previewFingerprint: workflowPreview.previewFingerprint },
          clock,
          tx,
        )
      await this.deps.profiles.readFixed(this.fresh(c), input, tx, 'process')
      if (fx) await tx.publicFixedFx?.read(this.fresh(c), 'process')
      return {
        ...input,
        profile: body.profile,
        profileEvidence: prepared.fixed.evidence,
        providerInput: { id: prepared.input.id, payloadHash: prepared.input.payloadHash },
        ledgerRevisionId: saved.revision.id,
        ledgerHash: saved.revision.payloadHash,
        tcaEvaluationRunId: tca.id,
        tcaFingerprint: tca.document.fingerprint,
        workflowEvaluationRunId: workflow.id,
        workflowFingerprint: workflow.document.fingerprint,
        cost: tcaCostDto(saved.total.total),
        syntheticDependency: true as const,
      }
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
}
