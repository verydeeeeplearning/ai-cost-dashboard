import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  EnterpriseObservationUnitOfWork,
  ObservationTransactionalPorts,
} from '../ports/observation-unit-of-work'
import type { DecisionCaseFieldsDto, DecisionCandidateInputDto } from '../dtos/decisions'
import type { PublicGpuSelection } from '../dtos/public-gpu-profile'
import { alternativeToDto } from '../mappers/alternative'
import type { EnterpriseDecisions } from './decisions'

export const SYNTHETIC_CLOUD_GPU_POLICY = 'synthetic-company-cloud-gpu/1'
/** 선택 전 회사 설정을 정상 안건 revision과 평가로 고정합니다. 자체 설비 대안을 바꾸지 않습니다. */
export class PrepareSyntheticCloudGpuAlternative {
  constructor(
    private readonly deps: {
      unitOfWork: EnterpriseObservationUnitOfWork
      decisions: EnterpriseDecisions
      requestNow?: () => Date
    },
  ) {}
  private fresh(c: RequestContext) {
    return { actor: c.actor, requestId: c.requestId, now: this.deps.requestNow?.() ?? new Date() }
  }
  async authorizeReplay(
    c: RequestContext,
    input: Omit<PublicGpuSelection, 'alternativeRevisionId'>,
    tx: ObservationTransactionalPorts,
  ) {
    const scope = { organizationId: input.organizationId, dataMode: input.dataMode }
    if (input.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: input.organizationId,
      action: 'enterprise.write',
    })
    const original = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
      this.fresh(c),
      { scope, caseId: input.caseId, evaluationRunId: input.evaluationRunId },
      { now: () => this.fresh(c).now.toISOString() },
      tx,
      'process',
    )
    if (original.document.fingerprint !== input.evaluationFingerprint)
      throw new PlatformError('FINGERPRINT_CHANGED')
    const identity = await tx.cases.getById(scope, input.caseId)
    if (!identity || identity.archivedAt !== null) throw new PlatformError('STALE_REVISION')
  }
  async execute(
    c: RequestContext,
    input: Omit<PublicGpuSelection, 'alternativeRevisionId'>,
    transaction?: ObservationTransactionalPorts,
  ) {
    const work = async (tx: ObservationTransactionalPorts) => {
      const scope = { organizationId: input.organizationId, dataMode: input.dataMode },
        clock = { now: () => this.fresh(c).now.toISOString() }
      if (input.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
      const original = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
        this.fresh(c),
        { scope, caseId: input.caseId, evaluationRunId: input.evaluationRunId },
        clock,
        tx,
        'process',
      )
      if (original.document.fingerprint !== input.evaluationFingerprint)
        throw new PlatformError('FINGERPRINT_CHANGED')
      const identity = await tx.cases.getById(scope, input.caseId),
        revision = await tx.cases.getRevision(scope, original.caseRevisionId)
      if (
        !identity ||
        !revision ||
        identity.archivedAt !== null ||
        identity.currentRevisionId !== revision.id
      )
        throw new PlatformError('STALE_REVISION')
      const alternatives = await tx.cases.listAlternativeRevisions(scope, revision.id)
      const declared = alternatives.filter(
        (alt) =>
          alt.changeType === 'managed' &&
          alt.assumptions.some(
            (item) =>
              item.field === 'company_cloud_gpu_policy' &&
              item.statement === SYNTHETIC_CLOUD_GPU_POLICY,
          ),
      )
      if (declared.length > 1) throw new PlatformError('INTEGRITY_VIOLATION')
      if (declared[0])
        return {
          ...input,
          caseRevisionId: revision.id,
          alternativeRevisionId: declared[0].id,
          policyVersion: SYNTHETIC_CLOUD_GPU_POLICY,
          syntheticDependency: true as const,
        }
      if (await tx.evaluations.getCurrentDecisionRecord(scope, input.caseId))
        throw new PlatformError('VALIDATION_REQUIRED', 'CLOUD_SETUP_REQUIRES_UNSELECTED_CASE')
      const serviceTargets = revision.targets.filter((target) => target.type === 'service')
      if (serviceTargets.length !== 1)
        throw new PlatformError('VALIDATION_REQUIRED', 'CLOUD_TARGET_AMBIGUOUS')
      await tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId: input.organizationId,
        action: 'enterprise.write',
      })
      const candidates: DecisionCandidateInputDto[] = alternatives.map((alt) => {
        const dto = alternativeToDto(alt)
        return {
          key: `existing:${alt.entityId}`,
          alternativeId: alt.entityId,
          name: alt.name,
          changeType: alt.changeType,
          period: alt.period,
          costCoverage: alt.costCoverage,
          missingCostFields: alt.missingCostFields,
          qualityRatio: alt.qualityRatio,
          outcome: alt.outcome,
          // 정상 안건 writer가 이 고정 안내를 한 번 추가합니다. 기존 대안의 사용자 가정은 보존합니다.
          assumptions:
            alt.assumptions[0]?.field === 'manual_inputs' &&
            alt.assumptions[0]?.statement === '사용자가 입력한 비용·공수 가정입니다.'
              ? alt.assumptions.slice(1)
              : alt.assumptions,
          evidence: alt.evidence,
          components: dto.components.map((component) => ({
            target: component.target,
            execution: component.execution,
            period: component.period,
            humanMinutes: component.humanMinutes,
            costLines: component.costLines.map((line) => ({
              economicEventKey: line.economicEventId,
              sourceLineKey: line.sourceLineKey,
              recognitionBasis: line.recognitionBasis,
              period: line.period,
              inclusion: line.inclusion,
              exclusionReason: line.exclusionReason,
              includedInEconomicEventKey: line.includedInEconomicEventId,
              cost: line.cost,
            })),
          })),
        }
      })
      candidates.push({
        key: 'company-cloud-gpu',
        name: '합성 회사의 AWS 클라우드 GPU 임대 대안',
        changeType: 'managed',
        period: revision.period,
        costCoverage: 'direct_only',
        missingCostFields: [
          'cloud_gpu_price',
          'declared_billing_profile',
          'support_network_storage_tax',
          'processing_capacity_and_quality',
        ],
        qualityRatio: null,
        outcome: { status: 'unknown', reasonCode: 'CLOUD_CAPACITY_AND_QUALITY_UNCONFIRMED' },
        components: [],
        assumptions: [
          { field: 'company_cloud_gpu_policy', statement: SYNTHETIC_CLOUD_GPU_POLICY },
          { field: 'hosting_basis', statement: 'cloud_rental' },
          { field: 'electricity', statement: 'not_separately_priced' },
        ],
        evidence: [],
      })
      const baseline = alternatives.find((alt) => alt.id === revision.baselineAlternativeRevisionId)
      if (!baseline)
        throw new PlatformError('VALIDATION_REQUIRED', 'BASELINE_ALTERNATIVE_NOT_READY')
      const fields: DecisionCaseFieldsDto = {
        name: revision.name,
        purpose: revision.purpose,
        decisionType: revision.decisionType,
        ownerRole: revision.ownerRole,
        targets: revision.targets.map((target) => {
          const { organizationId, dataMode, ...fixed } = target
          void organizationId
          void dataMode
          return fixed
        }),
        period: revision.period,
        currency: revision.currency,
        costBasis: revision.costBasis,
        outcomeDefinitionRevisionId: revision.outcomeDefinitionRevisionId,
        requirementRevisionId: revision.requirementRevisionId,
        costBoundaryRevisionId: revision.costBoundaryRevisionId,
        deadline: revision.deadline,
        reviewPolicyRevisionId: revision.reviewPolicyRevisionId,
        constraints: revision.constraints,
        baselineKey: `existing:${baseline.entityId}`,
        candidates,
      }
      const logicalCommandId = `company-cloud-gpu:${revision.id}`
      const changed = await this.deps.decisions.revise(
        this.fresh(c),
        {
          scope,
          caseId: input.caseId,
          expectedRevisionId: revision.id,
          expectedGeneration: identity.generation,
          fields,
          logicalCommandId,
        },
        tx,
      )
      const byEntity = new Map(changed.alternatives.map((alt) => [alt.entityId, alt.id]))
      const command = {
        scope,
        caseId: input.caseId,
        expectedCaseRevisionId: changed.revision.id,
        logicalCommandId,
        tcaEvaluations: original.document.result.inputManifest.tcaInputs.map((ref) => {
          const old = alternatives.find((alt) => alt.id === ref.alternativeRevisionId)
          const alternativeRevisionId = old ? byEntity.get(old.entityId) : undefined
          if (!alternativeRevisionId) throw new PlatformError('INTEGRITY_VIOLATION')
          return { alternativeRevisionId, runId: ref.runId, fingerprint: ref.fingerprint }
        }),
      }
      const preview = await this.deps.decisions.previewWorkflow(this.fresh(c), command, clock, tx)
      const evaluation = await this.deps.decisions.freezeWorkflow(
        this.fresh(c),
        { ...command, previewFingerprint: preview.previewFingerprint },
        clock,
        tx,
      )
      const cloud = changed.alternatives.find((alt) =>
        alt.assumptions.some(
          (item) =>
            item.field === 'company_cloud_gpu_policy' &&
            item.statement === SYNTHETIC_CLOUD_GPU_POLICY,
        ),
      )
      if (!cloud) throw new PlatformError('INTEGRITY_VIOLATION')
      return {
        ...input,
        evaluationRunId: evaluation.id,
        evaluationFingerprint: evaluation.document.fingerprint,
        caseRevisionId: changed.revision.id,
        alternativeRevisionId: cloud.id,
        policyVersion: SYNTHETIC_CLOUD_GPU_POLICY,
        syntheticDependency: true as const,
      }
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
}
