import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { DecisionModelCostAccess } from '@/infrastructure/enterprise/decision-model-cost-access'
import { createDecisionPlanningBrowserFixture } from '../../../support/decision-workspace-browser-fixture'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'

describe('실제 planning 모델의 같은 SQL snapshot 권리 체인', () => {
  let f: Awaited<ReturnType<typeof createDecisionPlanningBrowserFixture>>
  beforeAll(async () => {
    f = await createDecisionPlanningBrowserFixture()
  })
  afterAll(async () => {
    await f?.close()
  })
  it('저장 모델과 고정 E0 평가를 재검사하고 최신 모델로 치환하지 않는다', async () => {
    const fixed = f.model
    const boundary = { ...f.bootstrap.scope, id: randomUUID() } as CostBoundaryRevision
    const line = {
      ...f.bootstrap.scope,
      schemaVersion: 4,
      boundaryRevisionId: boundary.id,
      sourceDecisionModel: {
        model: {
          id: fixed.id,
          hash: fixed.payloadHash,
          sourceManifestHash: fixed.sourceManifestHash,
        },
        sourceEvaluation: {
          id: fixed.selection.evaluationRunId,
          fingerprint: fixed.evaluationFingerprint,
        },
        case: { id: fixed.selection.caseId, revisionId: fixed.selection.caseRevisionId },
        alternativeRevisionId: fixed.selection.alternatives[0]!.alternativeRevisionId,
      },
    } as CostLineRevision
    const check = vi.spyOn(f.hydrator, 'requireFixedAccess')
    await f.deps.unitOfWork.readSnapshot(async (tx) => {
      const latest = vi
        .spyOn(tx.analysisModels!, 'getByEvaluation')
        .mockImplementation(async () => {
          throw new Error('최신 포인터를 읽으면 안 됩니다.')
        })
      const adapter = new DecisionModelCostAccess({ ports: () => tx, hydrator: f.hydrator })
      await adapter.requireAccess(f.context, boundary, [line, line], 'read')
      expect(check).toHaveBeenCalledTimes(1)
      expect(check.mock.calls[0]![1].selection.evaluationRunId).toBe(
        fixed.selection.evaluationRunId,
      )
      expect(check.mock.calls[0]![2]).toBe(tx)
      expect(latest).not.toHaveBeenCalled()
      await adapter.requireAccess(f.context, boundary, [line], 'process')
      expect(check).toHaveBeenCalledTimes(2)
      await adapter.requireAccess(f.context, boundary, [line], 'internal_report')
      expect(check).toHaveBeenLastCalledWith(f.context, fixed, tx, 'internal_report')
      expect(tx.decisionModelCostAccess).toBeDefined()
      await tx.decisionModelCostAccess!.requireAccess(f.context, boundary, [line], 'read')
      await tx.decisionModelCostAccess!.requireAccess(f.context, boundary, [line], 'process')
      latest.mockRestore()
    })
    check.mockRestore()
    const snapshots = vi.spyOn(f.deps.unitOfWork, 'readSnapshot')
    await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.decisionModelCostAccess!.requireAccess(f.context, boundary, [line], 'read'),
    )
    expect(snapshots).toHaveBeenCalledTimes(1)
    snapshots.mockRestore()
    const sourceRevisionId = fixed.publicSources[0]!.sourceRevisionId
    const head = await f.deps.unitOfWork.readSnapshot(async (tx) => {
      const control = await tx.evidence.getSourceControl({ scope: 'public' }, sourceRevisionId)
      const rights = await tx.evidence.getRightsRevision(
        { scope: 'public' },
        control!.currentRightsRevisionId!,
      )
      return { control: control!, rights: rights! }
    })
    await new ReviewEnterpriseSourceRights({
      uow: f.deps.unitOfWork,
      clock: f.clock,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    }).execute(
      f.context.actor,
      { scope: 'public' },
      sourceRevisionId,
      {
        evidenceLocation: head.rights.evidenceLocation,
        permissions: { ...head.rights.permissions, process: 'denied' },
        validFrom: head.rights.validFrom,
        validUntil: head.rights.validUntil,
        attribution: head.rights.attribution,
        restrictions: head.rights.restrictions,
      },
      { revisionId: head.rights.id, generation: head.control.rightsGeneration },
    )
    await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.decisionModelCostAccess!.requireAccess(f.context, boundary, [line], 'read'),
    )
    await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.decisionModelCostAccess!.requireAccess(f.context, boundary, [line], 'internal_report'),
    )
    await expect(
      f.deps.unitOfWork.readSnapshot((tx) =>
        tx.decisionModelCostAccess!.requireAccess(f.context, boundary, [line], 'process'),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
