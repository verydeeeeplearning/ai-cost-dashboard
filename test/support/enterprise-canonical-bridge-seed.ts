import { randomUUID } from 'node:crypto'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { ExistingProjectWorkload } from '@/domain/enterprise/service-workload-binding'
import { computeBusinessServiceRevisionHash } from '@/infrastructure/persistence/business-service-schema'
import {
  evidenceIdentity,
  evidenceSource,
  evidenceRights,
  evidenceAvailable,
  evidenceCapture,
  evidenceBytes,
  evidenceRevision,
  fixedEvidenceRevision,
} from './enterprise-evidence'

/** 새 격리 canonical 실행 전용이다. 기존 사용자 서비스와 고정 기록을 수정하지 않는다. */
export async function seedCanonicalBridgeMapping(input: {
  unitOfWork: Pick<EnterpriseUnitOfWork, 'writeSnapshot'>
  context: RequestContext
  scope: EnterpriseScope
  quantity: ExistingProjectWorkload['quantity']
}) {
  if (input.scope.dataMode !== 'demo' || input.context.actor.kind !== 'user')
    throw new Error('합성 시연 seed에는 demo 범위와 시험 사용자가 필요합니다.')
  const now = input.context.now.toISOString(),
    actorId = input.context.actor.userId,
    meta = () => ({
      id: randomUUID(),
      entityId: randomUUID(),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: now,
      createdBy: actorId,
    }),
    context = { scope: 'organization' as const, ...input.scope }
  const rawService = {
    ...input.scope,
    ...meta(),
    name: '원래 계획량 연결 합성 업무',
    purpose: '고정 프로젝트 작업량과 동일 기간의 서비스 비용 연결 검증',
    ownerRole: '합성 업무 책임자',
    organizationalUnitId: null,
    consumerScope: '합성 등록 작업량',
    lifecycleState: 'proposed' as const,
    effectivePeriod: input.quantity.period,
    outcomeDefinitionRevisionIds: [],
    operatingModelRevisionId: null,
    requirementRevisionId: null,
  }
  const service = {
      ...rawService,
      payloadHash: computeBusinessServiceRevisionHash(rawService),
    },
    source = fixedEvidenceRevision({
      ...evidenceSource,
      ...meta(),
      context,
      sourceUnit: input.quantity.unit,
      sourceLocation: 'upload:canonical-bridge-synthetic-assumption',
    }),
    rights = fixedEvidenceRevision({
      ...evidenceRights,
      ...meta(),
      sourceRevisionId: source.id,
      checkedAt: now,
    }),
    capture = fixedEvidenceRevision({
      ...evidenceCapture,
      ...meta(),
      context,
      sourceRevisionId: source.id,
      rightsRevisionId: rights.id,
      capture: {
        ...evidenceCapture.capture,
        sourceLocation: source.sourceLocation,
        capturedAt: now,
      },
    }),
    evidence = fixedEvidenceRevision({
      ...evidenceRevision,
      ...meta(),
      context,
      sourceRevisionId: source.id,
      captureRevisionId: capture.id,
      rightsRevisionId: rights.id,
      originalUnit: input.quantity.unit,
      population: input.quantity.populationId,
      measurementBoundary: '합성 계획량의 명시적 연결 가정; 실측 자료가 아닙니다.',
    }),
    state = fixedEvidenceRevision({
      ...evidenceAvailable,
      ...meta(),
      context,
      sourceRevisionId: source.id,
    }),
    applicability = fixedEvidenceRevision({
      ...meta(),
      context,
      evidenceContext: context,
      evidenceRevisionId: evidence.id,
      target: {
        type: 'business_service' as const,
        entityId: service.entityId,
        revisionId: service.id,
      },
      status: 'exact' as const,
      reviewedAs: 'general_reference' as const,
      differences: [],
      reason: '같은 기간·단위·모집단의 합성 계획량 연결 가정',
      reviewerId: actorId,
      reviewedAt: now,
    })
  await input.unitOfWork.writeSnapshot(async (tx) => {
    await tx.services.insert({
      ...input.scope,
      id: service.entityId,
      currentRevisionId: null,
      generation: 0,
      createdAt: now,
      updatedAt: now,
      createdBy: actorId,
      archivedAt: null,
    })
    if (
      !(await tx.services.saveRevision(input.scope, {
        serviceId: service.entityId,
        revision: service,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }))
    )
      throw new Error('합성 서비스 최초 개정 저장에 실패했습니다.')
    await tx.evidence.insertSource({
      ...evidenceIdentity,
      context,
      id: source.entityId,
      createdAt: now,
      updatedAt: now,
      createdBy: actorId,
    })
    const writes = [
      await tx.evidence.saveSourceRevision(context, {
        revision: source,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
      await tx.evidence.saveRightsRevision(context, {
        revision: rights,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
      await tx.evidence.saveSourceState(context, {
        revision: state,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }),
    ]
    if (writes.some((written) => !written)) throw new Error('합성 근거 개정 저장에 실패했습니다.')
    await tx.evidence.insertCapture(capture, evidenceBytes)
    await tx.evidence.insertEvidence(evidence)
    await tx.evidence.insertApplicability(applicability)
  })
  return {
    serviceId: service.entityId,
    serviceRevisionId: service.id,
    evidence: [
      {
        ...context,
        dataType: 'telemetry' as const,
        revisionId: evidence.id,
        applicabilityRevisionId: applicability.id,
      },
    ],
    service,
    source,
    evidenceRevision: evidence,
    applicability,
    syntheticDependency: true as const,
  }
}
