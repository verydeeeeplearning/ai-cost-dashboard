import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { describe, expect, it } from 'vitest'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { preparePublishedPublicEconomicSources } from '@/infrastructure/enterprise/published-public-economic-registry'
import { MaterializeDecisionModelCosts } from '@/application/enterprise/use-cases/materialize-decision-model-costs'
import { MaterializeDecisionModelWorkflow } from '@/application/enterprise/use-cases/materialize-decision-model-workflow'
import { DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH } from '@/application/enterprise/decision-analysis-engine-artifact'
import { projectDecisionModelCostsAtArtifact } from '@/infrastructure/enterprise/decision-analysis-engine-registry'
import { createDecisionModelWorkflowFixture } from '../../../support/decision-model-workflow-fixture'

const archivedHash = '2bfe763cd658eba67f9ddcd9f7219275b230ec6fd57b9dbc1442b35415f3c2cd'
describe('완료한 모델 후속 평가의 고정 엔진 재전송', () => {
  it('현재 엔진이 바뀌어도 과거 엔진으로 저장한 E1을 추가 저장 없이 반환합니다', async () => {
    const fixture = await createDecisionModelWorkflowFixture({
      project: (model, selection, hash) =>
        projectDecisionModelCostsAtArtifact(
          hash ?? archivedHash,
          model,
          selection,
          new NodeSha256Hasher(),
        ),
    })
    try {
      const { f, input } = fixture
      const saved = await fixture.workflow.execute(f.context, input, f.clock)
      const baseline = saved.document.result.inputManifest.caseInput.baselineAlternativeRevisionId
      const artifactHashes = await f.unitOfWork.readSnapshot(async (tx) => {
        const hashes: string[] = []
        for (const ref of saved.document.result.inputManifest.tcaInputs.filter(
          (r) => r.alternativeRevisionId !== baseline,
        )) {
          const tca = await tx.tcaEvaluations.getById(input.scope, ref.runId)
          const ledger = await tx.costLedgers.getLedgerRevision(
            input.scope,
            tca!.document.inputManifest.ledgerRevisionId,
          )
          hashes.push(
            ...ledger!.lines.map((line) => line.sourceDecisionModel!.analysisEngineArtifactHash),
          )
        }
        return hashes
      })
      expect(artifactHashes.length).toBeGreaterThan(0)
      expect(new Set(artifactHashes)).toEqual(new Set([archivedHash]))
      const before = await fixture.counts()
      const writer = new MaterializeDecisionModelCosts({
        ...f.deps,
        hydrator: f.hydrator,
        projector: {
          project: (model, selection, hash) =>
            projectDecisionModelCostsAtArtifact(
              hash ?? DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH,
              model,
              selection,
              f.deps.hasher,
            ),
        },
      })
      const current = await writer.preview(f.context, input)
      expect(current.projectionHash).not.toBe(input.expectedProjectionHash)
      const workflow = new MaterializeDecisionModelWorkflow({ ...f.deps, writer })
      expect((await workflow.execute(f.context, input, f.clock)).id).toBe(saved.id)
      expect(
        (
          await f.unitOfWork.writeSnapshot((tx) =>
            workflow.authorizeReplay(f.context, input, f.clock, tx),
          )
        ).id,
      ).toBe(saved.id)
      expect(await fixture.counts()).toEqual(before)
      await expect(
        workflow.execute(f.context, { ...input, expectedProjectionHash: '0'.repeat(64) }, f.clock),
      ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
      await expect(
        workflow.execute(f.context, { ...input, logicalCommandId: 'new-current-command' }, f.clock),
      ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
      expect(await fixture.counts()).toEqual(before)
      const plan = preparePublishedPublicEconomicSources().find(
        (p) => p.revisionId === 'gemini-api-2026-10-11',
      )!
      const source = f.planning.publicSources.find((p) => p.revisionId === plan.revisionId)!
      await new ReviewEnterpriseSourceRights({
        uow: { run: f.unitOfWork.run.bind(f.unitOfWork) },
        clock: f.clock,
        ids: f.deps.ids,
        hasher: f.deps.hasher,
      }).execute(
        f.context.actor,
        { scope: 'public' },
        source.source.source.id,
        { ...plan.rights, permissions: { ...plan.rights.permissions, process: 'denied' } },
        { revisionId: source.rights.id, generation: 1 },
      )
      const revokedCounts = await fixture.counts()
      await expect(workflow.execute(f.context, input, f.clock)).rejects.toMatchObject({
        code: 'FORBIDDEN',
      })
      await expect(
        f.unitOfWork.writeSnapshot((tx) => workflow.authorizeReplay(f.context, input, f.clock, tx)),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
      expect(await fixture.counts()).toEqual(revokedCounts)
    } finally {
      await fixture.f.close()
    }
  }, 90_000)
})
