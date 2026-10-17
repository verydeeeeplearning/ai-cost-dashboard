import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { EnterpriseObservationUnitOfWork } from '../ports/observation-unit-of-work'
import type { EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import type {
  PublicGpuSelection,
  PublicGpuPreviewDto,
  PublicGpuProfileCandidateDto,
} from '../dtos/public-gpu-profile'
import type { EnterprisePeriod } from '@/domain/enterprise/context'
import type { EnterpriseDecisions } from './decisions'
import type { PreparePublicGpuReference } from './prepare-public-gpu-reference'
import { SYNTHETIC_CLOUD_GPU_POLICY } from './prepare-synthetic-cloud-gpu-alternative'
import { PrepareSyntheticCloudGpuProfile } from './prepare-synthetic-cloud-gpu-profile'
import type { FixedSyntheticCloudGpuProfile } from '../dtos/public-gpu-profile'
import type { Hasher } from '@/application/ports/hasher'
import { readPublicGpuProfileLineKey } from '../public-gpu-proof'
import type { EnterpriseCapabilities } from '../capabilities'

export class ReadPublicGpuProfiles {
  constructor(
    private readonly deps: {
      unitOfWork: EnterpriseObservationUnitOfWork
      decisions: EnterpriseDecisions
      source: PreparePublicGpuReference
      hasher: Hasher
      codec: { decode(value: unknown): FixedSyntheticCloudGpuProfile }
      capabilities: EnterpriseCapabilities
      profile: (
        input: PublicGpuSelection & { period: EnterprisePeriod },
      ) => readonly PublicGpuProfileCandidateDto[]
      requestNow?: () => Date
    },
  ) {}
  private fresh(c: RequestContext) {
    return { ...c, now: this.deps.requestNow?.() ?? new Date() }
  }
  async readInSnapshot(
    c: RequestContext,
    input: PublicGpuSelection,
    tx: EnterpriseReadPorts,
  ): Promise<PublicGpuPreviewDto> {
    const scope = { organizationId: input.organizationId, dataMode: input.dataMode }
    const evaluation = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
      this.fresh(c),
      { scope, caseId: input.caseId, evaluationRunId: input.evaluationRunId },
      { now: () => this.fresh(c).now.toISOString() },
      tx,
      'read',
    )
    if (evaluation.document.fingerprint !== input.evaluationFingerprint)
      throw new PlatformError('FINGERPRINT_CHANGED')
    const identity = await tx.cases.getById(scope, input.caseId),
      revision = await tx.cases.getRevision(scope, evaluation.caseRevisionId),
      alternative = await tx.cases.getAlternativeRevision(scope, input.alternativeRevisionId)
    if (
      !identity ||
      !revision ||
      !alternative ||
      identity.archivedAt !== null ||
      identity.currentRevisionId !== revision.id ||
      alternative.caseRevisionId !== revision.id
    )
      throw new PlatformError('STALE_REVISION')
    const supported =
      ['managed', 'hybrid'].includes(alternative.changeType) &&
      alternative.assumptions.some(
        (item) =>
          item.field === 'company_cloud_gpu_policy' &&
          item.statement === SYNTHETIC_CLOUD_GPU_POLICY,
      )
    let reasonCode: string | null = !supported ? 'DECLARED_CLOUD_GPU_ALTERNATIVE_NOT_READY' : null
    let candidates: readonly PublicGpuProfileCandidateDto[] = []
    if (supported) {
      await tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: input.organizationId,
        action: 'enterprise.read',
        references: [
          { kind: 'organization', organizationId: input.organizationId, dataKind: 'measurement' },
        ],
      })
      const reference = await this.deps.source.readInSnapshot(this.fresh(c), tx, 'read')
      if (!reference) reasonCode = 'PUBLIC_GPU_CAPTURE_NOT_READY'
      else {
        try {
          await tx.currentAccess.requireReadAccess({
            actor: c.actor,
            organizationId: input.organizationId,
            action: 'enterprise.write',
            references: [
              {
                kind: 'organization',
                organizationId: input.organizationId,
                dataKind: 'measurement',
              },
            ],
          })
          await this.deps.source.readInSnapshot(this.fresh(c), tx, 'process')
          if (
            revision.currency !== 'USD' &&
            (revision.currency !== 'KRW' ||
              !(await tx.publicFixedFx?.read(this.fresh(c), 'process')))
          )
            reasonCode = 'FIXED_PUBLIC_FX_REFERENCE_NOT_READY'
        } catch (error) {
          if (!(error instanceof PlatformError)) throw error
          reasonCode = error.code
        }
        const ref = evaluation.document.result.inputManifest.tcaInputs.find(
          (v) => v.alternativeRevisionId === input.alternativeRevisionId,
        )
        if (ref) {
          reasonCode = 'EXISTING_COSTS_REQUIRE_COMBINED_LEDGER'
          const tca = await tx.tcaEvaluations.getById(scope, ref.runId),
            ledger = tca
              ? await tx.costLedgers.getLedgerRevision(
                  scope,
                  tca.document.scenario.tca.ledgerRevisionId,
                )
              : null
          if (
            !tca ||
            tca.document.fingerprint !== ref.fingerprint ||
            !ledger ||
            ledger.payloadHash !== tca.document.scenario.tca.ledgerHash ||
            ledger.lines.length !== 1
          )
            throw new PlatformError('INTEGRITY_VIOLATION')
          const pin = readPublicGpuProfileLineKey(ledger.lines[0]!.sourceLineKey)
          if (!pin) throw new PlatformError('INTEGRITY_VIOLATION')
          const fixed = await PrepareSyntheticCloudGpuProfile.readByEvidence(
            this.fresh(c),
            scope,
            pin,
            tx,
            {
              hasher: this.deps.hasher,
              codec: this.deps.codec,
              profile: this.deps.profile,
              readReference: (context, ports, use) =>
                this.deps.source.readInSnapshot(context, ports, use),
            },
            'read',
          )
          if (
            fixed.body.alternativeRevisionId !== input.alternativeRevisionId ||
            fixed.body.caseId !== input.caseId ||
            fixed.body.caseRevisionId !== revision.id
          )
            throw new PlatformError('INTEGRITY_VIOLATION')
          candidates = [{ ...fixed.body.profile, available: false, reasonCode }]
        } else {
          if (
            !this.deps.capabilities.provider_offerings ||
            !this.deps.capabilities.tca ||
            !this.deps.capabilities.decision_evaluations
          )
            reasonCode = 'ENGINE_VERSION_UNAVAILABLE'
          candidates = this.deps
            .profile({ ...input, period: revision.period })
            .map((candidate) => ({ ...candidate, available: reasonCode === null, reasonCode }))
        }
        await this.deps.source.readInSnapshot(this.fresh(c), tx, 'read')
      }
    }
    return {
      ...input,
      candidates,
      reasonCode,
      selection: 'server_profile_candidates',
      currentCustomerPriceConfirmed: false,
      measuredCapacityConfirmed: false,
      syntheticDependency: true,
    }
  }
  async preview(c: RequestContext, input: PublicGpuSelection) {
    const first = await this.deps.unitOfWork.readSnapshot((tx) =>
        this.readInSnapshot(c, input, tx),
      ),
      last = await this.deps.unitOfWork.readSnapshot((tx) => this.readInSnapshot(c, input, tx))
    if (canonicalJson(first) !== canonicalJson(last)) throw new PlatformError('STALE_REVISION')
    return last
  }
}
