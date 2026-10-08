import { randomUUID } from 'node:crypto'
import type { EnterpriseInvestmentApiDependencies } from '@/infrastructure/http/routes/enterprise-investments-api'
import type {
  EnterpriseApplicabilityRevision,
  EnterpriseEvidenceContext,
} from '@/domain/enterprise/evidence-source'
import { crossContext, type createUiV6V7Fixture } from './enterprise-ui-v6v7-fixture'
import { seedRepairApproval } from './enterprise-ui-v6v7-repair-seed'
import { USER_ID } from './platform-db'
import {
  evidenceSource,
  evidenceRights,
  evidenceCapture,
  evidenceRevision,
  evidenceAvailable,
  evidenceBytes,
  fixedEvidenceRevision,
} from './enterprise-evidence'
/** USD 원래 계산·투자 통화를 맞춘 합성 fixture. 공개 가격 자체는 기존 고정 catalog를 사용한다. */
export async function seedUiBudgetLinkJourney(
  f: Awaited<ReturnType<typeof createUiV6V7Fixture>>,
  deps: EnterpriseInvestmentApiDependencies,
) {
  const portfolio = await seedRepairApproval(f, deps, { currency: 'USD' })
  const catalog = (
    await f.database.client.query<{ id: string }>(
      "select id from reference_revisions where scope_key='public' order by id limit 1",
    )
  ).rows[0]
  if (!catalog)
    throw new Error(
      '원래 고정 public catalog 참조가 필요합니다. 합성 공개 가격으로 대체하지 않습니다.',
    )
  const context: EnterpriseEvidenceContext = { scope: 'public' }
  const time = crossContext.now.toISOString()
  const meta = () => ({
    id: randomUUID(),
    entityId: randomUUID(),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: time,
    createdBy: USER_ID,
  })
  const source = fixedEvidenceRevision({
    ...evidenceSource,
    ...meta(),
    context,
    sourceKind: 'user_assumption' as const,
    sourceLocation: 'upload:synthetic-j06-period-interpretation',
    publisher: '합성 독립 예산 기간 해석 fixture',
  })
  const rights = fixedEvidenceRevision({
    ...evidenceRights,
    ...meta(),
    sourceRevisionId: source.id,
    sourceKind: source.sourceKind,
  })
  const capture = fixedEvidenceRevision({
    ...evidenceCapture,
    ...meta(),
    context,
    sourceRevisionId: source.id,
    rightsRevisionId: rights.id,
    capture: { ...evidenceCapture.capture, sourceLocation: source.sourceLocation },
  })
  const evidence = fixedEvidenceRevision({
    ...evidenceRevision,
    ...meta(),
    context,
    sourceRevisionId: source.id,
    captureRevisionId: capture.id,
    rightsRevisionId: rights.id,
    referenceRevisionId: null,
    provenance: { sourceKind: source.sourceKind, syntheticDependency: true },
  })
  const state = fixedEvidenceRevision({
    ...evidenceAvailable,
    ...meta(),
    context,
    sourceRevisionId: source.id,
  })
  const applicability: EnterpriseApplicabilityRevision = fixedEvidenceRevision({
    ...meta(),
    context,
    evidenceContext: context,
    evidenceRevisionId: evidence.id,
    target: { type: 'catalog_reference', revisionId: catalog.id },
    status: 'approximate',
    reviewedAs: 'general_reference',
    differences: ['원래 예산 기간을 투자 검토 기간에 연결한 명시적 합성 가정'],
    reason: '원래 고정 원본을 보존하며 기간 해석만 고정',
    reviewerId: USER_ID,
    reviewedAt: time,
  })
  await deps.unitOfWork.writeSnapshot(async (tx) => {
    await tx.evidence.insertSource({
      context,
      id: source.entityId,
      currentRevisionId: null,
      generation: 0,
      createdAt: time,
      updatedAt: time,
      createdBy: USER_ID,
    })
    if (
      !(await tx.evidence.saveSourceRevision(context, {
        revision: source,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }))
    )
      throw new Error('source CAS fixture 실패')
    if (
      !(await tx.evidence.saveRightsRevision(context, {
        revision: rights,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }))
    )
      throw new Error('rights CAS fixture 실패')
    if (
      !(await tx.evidence.saveSourceState(context, {
        revision: state,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }))
    )
      throw new Error('state CAS fixture 실패')
    await tx.evidence.insertCapture(capture, evidenceBytes)
    await tx.evidence.insertEvidence(evidence)
    await tx.evidence.insertApplicability(applicability)
  })
  return {
    ...portfolio,
    mappingEvidence: {
      revisionId: evidence.id,
      applicabilityRevisionId: applicability.id,
      sourceRevisionId: source.id,
      rightsRevisionId: rights.id,
      targetRevisionId: catalog.id,
    },
    syntheticDependency: true,
  }
}
