import type { RequestContext } from '@/application/platform/request-context'
import type { Hasher } from '@/application/ports/hasher'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  assertSameEnterpriseScope,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import type { EnterpriseDecisions } from './decisions'
import type {
  EnterpriseReadPorts,
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '../ports/enterprise-unit-of-work'
import type {
  EvidenceTransferInputDto,
  EvidenceTransferSaveInputDto,
  EvidenceTransferPreviewDto,
  EvidenceTransferReceiptDto,
} from '../dtos/evidence-transfers'
import type { DecisionCandidateInputDto, DecisionCaseFieldsDto } from '../dtos/decisions'
import type { WorkloadEligibilityCheck } from '@/domain/enterprise/workload-requirement'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { enterpriseCostToDto } from '../mappers/alternative'
import { resolveDecisionTargetReferences } from '../decision-target-access'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'

const checks: readonly WorkloadEligibilityCheck[] = [
  {
    condition: 'quality',
    state: 'unknown',
    basis: 'unknown',
    reason: '공개 지수는 이 업무의 공동 품질 통과율이 아닙니다.',
  },
  {
    condition: 'slo',
    state: 'unknown',
    basis: 'unknown',
    reason: '공개 median·평균은 이 업무의 종단 p95/p99 증거가 아닙니다.',
  },
  {
    condition: 'capability',
    state: 'unknown',
    basis: 'unknown',
    reason: '이 업무의 도구·언어·문맥 조건을 확인한 결과가 필요합니다.',
  },
  {
    condition: 'policy',
    state: 'unknown',
    basis: 'unknown',
    reason: '이 업무의 region·보존·학습·격리 조건을 확인해야 합니다.',
  },
]

export class EnterpriseEvidenceTransfers {
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly hasher: Hasher
      readonly decisions: Pick<EnterpriseDecisions, 'revise' | 'authorizeReplay'>
    },
  ) {}
  private async resolve(
    context: RequestContext,
    scope: EnterpriseScope,
    caseId: string,
    input: EvidenceTransferInputDto,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process',
    historical = false,
  ) {
    assertEnterpriseScope(scope)
    assertEnterpriseUuid(caseId)
    assertEnterpriseUuid(input.expectedCaseRevisionId)
    if (input.format !== 'token-supply-chain/1' || input.version !== 1)
      throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const request = {
      actor: context.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read' as const,
    }
    await tx.currentAccess.requireReadAccess(request)
    const identity = await tx.cases.getById(scope, caseId)
    if (!identity) throw new PlatformError('NOT_FOUND')
    assertSameEnterpriseScope(scope, identity)
    if (!historical && identity.currentRevisionId !== input.expectedCaseRevisionId)
      throw new PlatformError('STALE_REVISION')
    const revision = await tx.cases.getRevision(scope, input.expectedCaseRevisionId)
    if (!revision || revision.entityId.toLowerCase() !== caseId.toLowerCase())
      throw new PlatformError('NOT_FOUND')
    assertSameEnterpriseScope(scope, revision)
    const alternatives = await Promise.all(
      revision.alternativeRevisionIds.map((id) => tx.cases.getAlternativeRevision(scope, id)),
    )
    if (alternatives.some((row) => row === null)) throw new PlatformError('INTEGRITY_VIOLATION')
    for (const row of alternatives) {
      assertSameEnterpriseScope(scope, row!)
      if (row!.caseRevisionId !== revision.id) throw new PlatformError('INTEGRITY_VIOLATION')
    }
    if (revision.requirementRevisionId !== input.requirementRevisionId)
      throw new PlatformError('REVISION_CONFLICT')
    let requirementHash: string | null = null
    if (input.requirementRevisionId !== null) {
      const requirement = await tx.measurements.getRequirement(scope, input.requirementRevisionId)
      if (!requirement) throw new PlatformError('NOT_FOUND')
      assertSameEnterpriseScope(scope, requirement)
      if (
        !sameEnterprisePeriod(requirement.period, revision.period) ||
        !revision.targets.some(
          (target) => target.type === 'service' && target.serviceId === requirement.serviceId,
        )
      )
        throw new PlatformError('REVISION_CONFLICT')
      requirementHash = requirement.payloadHash
    }
    const references = await resolveDecisionTargetReferences(tx, scope, revision.targets, {
      context,
      purpose,
    })
    await tx.currentAccess.requireReadAccess({
      ...request,
      references: [
        ...references,
        { kind: 'public' },
        ...(input.requirementRevisionId === null
          ? []
          : [
              {
                kind: 'organization' as const,
                organizationId: scope.organizationId,
                dataKind: 'measurement' as const,
              },
            ]),
      ],
    })
    if (!tx.registeredPublicSelections) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const selected = await tx.registeredPublicSelections.read(input.selection, purpose)
    const selectionHash = await this.deps.hasher.sha256Hex(canonicalJson(input.selection))
    const values = {
      ...selected,
      caseId,
      caseRevisionId: revision.id,
      generation: revision.revisionNo,
      requirementRevisionId: input.requirementRevisionId,
      selectionHash,
      syntheticDependency:
        scope.dataMode === 'demo' || alternatives.some((row) => row!.syntheticDependency),
      selectionStatus: 'draft_reference' as const,
      eligibilityStatus: 'pending_validation' as const,
      executionEligible: false as const,
      checks,
      allowedActions: ['save_alternative_draft'] as const,
    }
    const preview: EvidenceTransferPreviewDto = {
      ...values,
      previewHash: await this.deps.hasher.sha256Hex(
        canonicalJson({
          scope,
          ...values,
          casePayloadHash: revision.payloadHash,
          requirementHash,
        }),
      ),
    }
    return { preview, revision, alternatives }
  }
  async preview(
    context: RequestContext,
    scope: EnterpriseScope,
    caseId: string,
    input: EvidenceTransferInputDto,
  ): Promise<EvidenceTransferPreviewDto> {
    const result = await this.deps.unitOfWork.readSnapshot((tx) =>
      this.resolve(context, scope, caseId, input, tx, 'read'),
    )
    const checked = await this.deps.unitOfWork.readSnapshot((tx) =>
      this.resolve(context, scope, caseId, input, tx, 'read'),
    )
    if (result.preview.previewHash !== checked.preview.previewHash)
      throw new PlatformError('REVISION_CONFLICT')
    return result.preview
  }
  async authorizeReplay(
    context: RequestContext,
    scope: EnterpriseScope,
    caseId: string,
    input: EvidenceTransferSaveInputDto,
    tx: EnterpriseTransactionalPorts,
    logicalCommandId = 'public-evidence-transfer-replay',
  ): Promise<void> {
    await this.deps.decisions.authorizeReplay(
      context,
      {
        scope,
        caseId,
        command: 'revise',
        logicalCommandId,
        revisionId: input.expectedCaseRevisionId,
      },
      tx,
    )
    const resolved = await this.resolve(context, scope, caseId, input, tx, 'process', true)
    if (
      resolved.preview.previewHash !== input.expectedPreviewHash ||
      resolved.revision.revisionNo !== input.expectedGeneration
    )
      throw new PlatformError('REVISION_CONFLICT')
  }
  async save(
    context: RequestContext,
    scope: EnterpriseScope,
    caseId: string,
    input: EvidenceTransferSaveInputDto,
    logicalCommandId: string,
    transaction?: EnterpriseTransactionalPorts,
  ): Promise<EvidenceTransferReceiptDto> {
    const work = async (tx: EnterpriseTransactionalPorts) => {
      await this.authorizeReplay(context, scope, caseId, input, tx, logicalCommandId)
      const { preview, revision, alternatives } = await this.resolve(
        context,
        scope,
        caseId,
        input,
        tx,
        'process',
        true,
      )
      if (preview.previewHash !== input.expectedPreviewHash)
        throw new PlatformError('REVISION_CONFLICT')
      const candidates: DecisionCandidateInputDto[] = alternatives.map((alternative) => {
        const row = alternative!
        assertSameEnterpriseScope(scope, row)
        return {
          key: row.entityId,
          alternativeId: row.entityId,
          name: row.name,
          changeType: row.changeType,
          period: row.period,
          costCoverage: row.costCoverage,
          missingCostFields: row.missingCostFields,
          qualityRatio: row.qualityRatio,
          outcome: row.outcome,
          assumptions: row.assumptions,
          evidence: row.evidence,
          ...(row.publicEvidenceTransfer === undefined
            ? {}
            : { publicEvidenceTransfer: row.publicEvidenceTransfer }),
          ...(row.workloadResultBindings === undefined
            ? {}
            : { workloadResultBindings: row.workloadResultBindings }),
          serverResolvedOrigin: {
            syntheticDependency: row.syntheticDependency,
            outcomeConfidence: row.outcome.status === 'calculated' ? row.outcome.confidence : null,
            economicEventIds: row.components.map((component) =>
              component.costLines.map((line) => line.economicEventId),
            ),
            appliedEffectRefs: row.components.map((component) => component.appliedEffectRefs),
            costLineProvenances: row.components.map((component) =>
              component.costLines.map((line) => line.provenance),
            ),
          },
          components: row.components.map((component) => ({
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
              cost: enterpriseCostToDto(line.cost),
            })),
          })),
        }
      })
      candidates.push({
        key: 'public:' + preview.selectionHash,
        name: preview.name.slice(0, 100),
        changeType: input.selection.kind === 'model_endpoint' ? 'api' : 'self_hosted',
        period: revision.period,
        costCoverage: 'unknown',
        missingCostFields: [...new Set(['workload_cost', ...preview.missingFields])],
        qualityRatio: null,
        outcome: { status: 'unknown', reasonCode: 'PUBLIC_REFERENCE_NOT_WORKLOAD_OUTCOME' },
        components: [],
        assumptions: [
          {
            field: 'public_reference',
            statement:
              '공개 비교 참조를 보존한 초안이며 업무 적격성·실제 확보·지급을 확인하지 않았습니다.',
          },
        ],
        evidence: [],
        serverResolvedOrigin: {
          syntheticDependency: preview.syntheticDependency,
          outcomeConfidence: null,
          economicEventIds: [],
          appliedEffectRefs: [],
          costLineProvenances: [],
        },
        publicEvidenceTransfer: {
          format: 'token-supply-chain-evidence-transfer',
          version: 1,
          selection: input.selection,
          selectionHash: preview.selectionHash,
          previewHash: preview.previewHash,
          referenceManifestHash: preview.referenceManifestHash,
        },
      })
      const baselineKey =
        alternatives.find((row) => row?.id === revision.baselineAlternativeRevisionId)?.entityId ??
        null
      const fields: DecisionCaseFieldsDto = {
        name: revision.name,
        purpose: revision.purpose,
        decisionType: revision.decisionType,
        ownerRole: revision.ownerRole,
        targets: revision.targets,
        period: revision.period,
        currency: revision.currency,
        costBasis: revision.costBasis,
        outcomeDefinitionRevisionId: revision.outcomeDefinitionRevisionId,
        requirementRevisionId: revision.requirementRevisionId,
        costBoundaryRevisionId: revision.costBoundaryRevisionId,
        deadline: revision.deadline,
        reviewPolicyRevisionId: revision.reviewPolicyRevisionId,
        constraints: revision.constraints,
        baselineKey,
        candidates,
      }
      const caseView = await this.deps.decisions.revise(
        context,
        {
          scope,
          caseId,
          fields,
          expectedRevisionId: input.expectedCaseRevisionId,
          expectedGeneration: input.expectedGeneration,
          logicalCommandId,
        },
        tx,
      )
      return { previewHash: preview.previewHash, selectionHash: preview.selectionHash, caseView }
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
}
