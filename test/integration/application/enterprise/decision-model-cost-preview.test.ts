import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createDecisionModelMaterializationFixture } from '../../../support/decision-model-materialization'
import { ReadDecisionModelCostPreview } from '@/application/enterprise/use-cases/read-decision-model-cost-preview'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { projectDecisionModelCandidateCosts } from '@/application/enterprise/project-decision-model-candidate-costs'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'

vi.setConfig({ testTimeout: 30000 })
describe('고정 모델 미리보기의 응답 전 현재 권리 확인', () => {
  let f: Awaited<ReturnType<typeof createDecisionModelMaterializationFixture>>
  let preview: ReadDecisionModelCostPreview
  beforeAll(async () => {
    f = await createDecisionModelMaterializationFixture()
    preview = new ReadDecisionModelCostPreview({
      unitOfWork: f.deps.unitOfWork,
      decisions: f.decisions,
      writer: f.writer,
      hydrator: f.hydrator,
      projector: {
        project: (model, selection) =>
          projectDecisionModelCandidateCosts(model, selection, f.deps.hasher),
      },
      capabilities: f.deps.capabilities,
      canCreateScenario: true,
    })
  }, 60000)
  afterAll(async () => {
    vi.restoreAllMocks()
    await f?.close()
  })
  const input = () => ({
    scope: f.selection.scope,
    caseId: f.selection.caseId,
    evaluationRunId: f.selection.evaluationRunId,
  })
  const revise = async (permission: 'process' | 'read', value: 'allowed' | 'denied') => {
    const sourceRevisionId = f.model.publicSources[0]!.sourceRevisionId
    const head = await f.deps.unitOfWork.readSnapshot(async (tx) => {
      const control = (await tx.evidence.getSourceControl({ scope: 'public' }, sourceRevisionId))!
      const rights = (await tx.evidence.getRightsRevision(
        { scope: 'public' },
        control.currentRightsRevisionId!,
      ))!
      return { control, rights }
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
        permissions: { ...head.rights.permissions, [permission]: value },
        validFrom: head.rights.validFrom,
        validUntil: head.rights.validUntil,
        attribution: head.rights.attribution,
        restrictions: head.rights.restrictions,
      },
      { revisionId: head.rights.id, generation: head.control.rightsGeneration },
    )
  }
  it('지원되는 고정 원천은 계산 1회와 읽기 snapshot 2회로 검토한다', async () => {
    const calculation = vi.spyOn(f.writer, 'preview')
    const snapshots = vi.spyOn(f.deps.unitOfWork, 'readSnapshot')
    const result = await preview.execute(f.context, input(), f.clock)
    expect(result.startAvailable).toBe(true)
    expect(result.reasonCodes).toEqual([])
    expect(calculation).toHaveBeenCalledTimes(1)
    expect(snapshots).toHaveBeenCalledTimes(2)
    calculation.mockRestore()
    snapshots.mockRestore()
  })
  it.each(['cash', 'baseline_missing'] as const)(
    'POST와 같은 지원 조건을 확인한다: %s',
    async (kind) => {
      const read = f.decisions.readWorkflowEvaluationInSnapshot.bind(f.decisions)
      const changed = vi
        .spyOn(f.decisions, 'readWorkflowEvaluationInSnapshot')
        .mockImplementation(async (...args) => {
          const stored = await read(...args),
            manifest = stored.document.result.inputManifest
          return {
            ...stored,
            document: {
              ...stored.document,
              result: {
                ...stored.document.result,
                inputManifest: {
                  ...manifest,
                  ...(kind === 'cash'
                    ? {
                        comparisonScope: {
                          ...manifest.comparisonScope,
                          costBasis: 'cash' as const,
                        },
                      }
                    : {
                        tcaInputs: manifest.tcaInputs.filter(
                          (ref) =>
                            ref.alternativeRevisionId !==
                            manifest.caseInput.baselineAlternativeRevisionId,
                        ),
                      }),
                },
              },
            },
          }
        })
      const result = await preview.execute(f.context, input(), f.clock)
      changed.mockRestore()
      expect(result.startAvailable).toBe(false)
      expect(result.reasonCodes).toContain(
        kind === 'cash' ? 'MODEL_PERIOD_COST_ONLY' : 'BASELINE_TCA_UNAVAILABLE',
      )
    },
  )
  it('첫 snapshot 종료 후 실제 처리권 회수를 두 번째 snapshot에서 반영한다', async () => {
    const original = f.deps.unitOfWork.readSnapshot.bind(f.deps.unitOfWork)
    let armed = true
    const reads = vi
      .spyOn(f.deps.unitOfWork, 'readSnapshot')
      .mockImplementation(async <T>(work: (tx: EnterpriseReadPorts) => Promise<T>): Promise<T> => {
        const result = await original(work)
        if (armed) {
          armed = false
          await revise('process', 'denied')
        }
        return result
      })
    const result = await preview.execute(f.context, input(), f.clock)
    reads.mockRestore()
    expect(result.model?.sourceManifestHash).toBe(f.model.sourceManifestHash)
    expect(result.startAvailable).toBe(false)
    expect(result.reasonCodes).toContain('CURRENT_PROCESS_PERMISSION_REQUIRED')
    await revise('process', 'allowed')
  })
  it('첫 snapshot 종료 후 실제 읽기권 회수는 응답 전체를 거부한다', async () => {
    const original = f.deps.unitOfWork.readSnapshot.bind(f.deps.unitOfWork)
    let armed = true
    const reads = vi
      .spyOn(f.deps.unitOfWork, 'readSnapshot')
      .mockImplementation(async <T>(work: (tx: EnterpriseReadPorts) => Promise<T>): Promise<T> => {
        const result = await original(work)
        if (armed) {
          armed = false
          await revise('read', 'denied')
        }
        return result
      })
    await expect(preview.execute(f.context, input(), f.clock)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    reads.mockRestore()
  })
})
