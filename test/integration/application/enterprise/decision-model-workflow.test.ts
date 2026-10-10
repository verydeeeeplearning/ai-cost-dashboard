import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { MaterializeDecisionModelWorkflow } from '@/application/enterprise/use-cases/materialize-decision-model-workflow'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { HydrateDecisionServiceQuality } from '@/application/enterprise/use-cases/hydrate-decision-service-quality'
import { PlatformError } from '@/application/platform/platform-errors'
import { createDecisionModelWorkflowFixture } from '../../../support/decision-model-workflow-fixture'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { preparePublishedPublicEconomicSources } from '@/infrastructure/enterprise/published-public-economic-registry'

describe('고정 모델 대안 원장에서 후속 의사결정 평가로 연결', () => {
  let fixture: Awaited<ReturnType<typeof createDecisionModelWorkflowFixture>>
  let f: Awaited<ReturnType<typeof createDecisionModelWorkflowFixture>>['f']
  let workflow: MaterializeDecisionModelWorkflow
  let input: Parameters<MaterializeDecisionModelWorkflow['execute']>[1]
  let saved: Awaited<ReturnType<MaterializeDecisionModelWorkflow['execute']>>
  const counts = () => fixture.counts()
  beforeAll(async () => {
    fixture = await createDecisionModelWorkflowFixture()
    f = fixture.f
    workflow = fixture.workflow
    input = fixture.input
  }, 60_000)
  afterAll(async () => {
    vi.restoreAllMocks()
    await f?.close()
  })
  it('아직 저장하지 않은 후속 평가의 응답 재전송은 승인하지 않습니다', async () => {
    const before = await counts()
    await expect(
      f.unitOfWork.writeSnapshot((tx) => workflow.authorizeReplay(f.context, input, f.clock, tx)),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(await counts()).toEqual(before)
  }, 30_000)
  it('E0 기준안 exact TCA를 유지하고 API 부분 모델 TCA만 E1에 추가합니다', async () => {
    const old = await f.decisions.readWorkflowEvaluation(f.context, f.bootstrap, f.clock)
    saved = await workflow.execute(f.context, input, f.clock)
    expect(saved.id).not.toBe(old.id)
    expect(saved.caseRevisionId).toBe(old.caseRevisionId)
    const baseline = old.document.result.inputManifest.caseInput.baselineAlternativeRevisionId
    expect(
      saved.document.result.inputManifest.tcaInputs.filter(
        (r) => r.alternativeRevisionId === baseline,
      ),
    ).toEqual(
      old.document.result.inputManifest.tcaInputs.filter(
        (r) => r.alternativeRevisionId === baseline,
      ),
    )
    const refs = saved.document.result.inputManifest.tcaInputs.filter(
      (r) => r.alternativeRevisionId !== baseline,
    )
    expect(refs).toHaveLength(1)
    const candidate = saved.document.result.alternativeResults.find(
      (r) => r.alternativeRevisionId === refs[0]!.alternativeRevisionId,
    )!
    expect(candidate.totalCost.status).toBe('unknown')
    const projection = await fixture.writer.preview(f.context, input)
    const projected = projection.alternatives.find(
      (a) => a.alternativeRevisionId === candidate.alternativeRevisionId,
    )!
    if (candidate.totalCost.status !== 'unknown' || projected.total.status !== 'unknown')
      throw new Error('부분 모델 비용이 아닙니다.')
    expect(candidate.totalCost.knownPartial?.amount).toBe(
      projected.total.knownPartial?.amount.toString(),
    )
    const ledger = await f.unitOfWork.readSnapshot(async (tx) => {
      const tca = await tx.tcaEvaluations.getById(input.scope, refs[0]!.runId)
      return tx.costLedgers.getLedgerRevision(
        input.scope,
        tca!.document.inputManifest.ledgerRevisionId,
      )
    })
    expect(ledger?.lines.map((line) => line.sourceDecisionModel?.rowKind)).toEqual([
      'input_tokens',
      'output_tokens',
      'personnel',
    ])
    expect(candidate.completeness.missingFields.length).toBeGreaterThan(0)
    expect(saved.document.result.fullTcaRanking).toBeNull()
    expect(saved.document.result.selectionRecommended).toBe(false)
    const gpu = f.planning.sensitivityModel.model.segments[0]!.alternatives.find(
      (a) => a.operating === null,
    )!
    expect(
      saved.document.result.alternativeResults.find((r) => r.alternativeRevisionId === gpu.id)
        ?.totalCost.status,
    ).toBe('unknown')
    expect(await f.decisions.readWorkflowEvaluation(f.context, f.bootstrap, f.clock)).toEqual(old)
  }, 30_000)
  it('E1 자체 근거에서 기준안 품질을 읽으며 E0 모델을 E1 모델로 바꾸지 않습니다', async () => {
    const reader = new HydrateDecisionServiceQuality({ ...f.deps, workflowReader: f.decisions })
    const quality = await reader.execute(f.context, { ...f.bootstrap, evaluationRunId: saved.id })
    expect(quality.result.value).toBe('0.93')
    expect(quality.fixedSources.workflowEvaluationId).toBe(saved.id)
    expect(quality.fixedSources.workflowFingerprint).toBe(saved.document.fingerprint)
    expect(
      await f.hydrator.readFixed(f.context, { ...f.bootstrap, evaluationRunId: saved.id }),
    ).toBeNull()
    expect((await f.hydrator.readFixed(f.context, f.bootstrap))?.id).toBe(
      f.planning.sensitivityModel.id,
    )
  }, 30_000)
  it('완료 명령 재전송은 현재 권한을 확인하고 원장·TCA·평가·감사를 추가하지 않습니다', async () => {
    const before = await counts()
    expect(await workflow.execute(f.context, input, f.clock)).toEqual(saved)
    await f.unitOfWork.writeSnapshot((tx) =>
      workflow.authorizeReplay(f.context, input, f.clock, tx),
    )
    expect(await counts()).toEqual(before)
    await expect(
      workflow.execute(f.context, { ...input, expectedProjectionHash: 'f'.repeat(64) }, f.clock),
    ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
    await expect(
      workflow.execute(f.context, { ...input, modelSourceManifestHash: 'f'.repeat(64) }, f.clock),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      workflow.execute(
        f.context,
        { ...input, expectedCaseRevisionId: '00000000-0000-4000-8000-000000008299' },
        f.clock,
      ),
    ).rejects.toMatchObject({ code: 'STALE_REVISION' })
    expect(await counts()).toEqual(before)
  }, 30_000)
  it('후속 평가 직전 실패하면 먼저 만든 TCA와 감사도 롤백합니다', async () => {
    const fresh = await createDecisionModelWorkflowFixture()
    const before = await fresh.counts()
    let reached = false
    let createdTcaId = '',
      createdLedgerId = ''
    const failure = vi
      .spyOn(EnterpriseDecisions.prototype, 'freezeWorkflow')
      .mockImplementationOnce(async (_context, command, _clock, tx) => {
        if (!tx) throw new Error('후속 평가 transaction이 없습니다.')
        const baseline = fresh.f.planning.sensitivityModel.policy.baselineAlternativeId
        const candidate = command.tcaEvaluations.find(
          (ref) => ref.alternativeRevisionId !== baseline,
        )!
        const record = await tx.tcaEvaluations.getById(fresh.input.scope, candidate.runId)
        expect(record).not.toBeNull()
        createdTcaId = record!.id
        createdLedgerId = record!.document.inputManifest.ledgerRevisionId
        const ledger = await tx.costLedgers.getLedgerRevision(fresh.input.scope, createdLedgerId)
        expect(ledger?.lines).toHaveLength(3)
        reached = true
        throw new PlatformError('FORBIDDEN')
      })
    try {
      await expect(
        fresh.workflow.execute(fresh.f.context, fresh.input, fresh.f.clock),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
      expect(reached).toBe(true)
      expect(await fresh.counts()).toEqual(before)
      expect(
        await fresh.f.unitOfWork.readSnapshot((tx) =>
          tx.tcaEvaluations.getById(fresh.input.scope, createdTcaId),
        ),
      ).toBeNull()
      expect(
        await fresh.f.unitOfWork.readSnapshot((tx) =>
          tx.costLedgers.getLedgerRevision(fresh.input.scope, createdLedgerId),
        ),
      ).toBeNull()
    } finally {
      failure.mockRestore()
      await fresh.f.close()
    }
  }, 30_000)
  it('보관한 안건은 새 평가를 만들지 않고 기존 완료 결과만 재전송합니다', async () => {
    const before = await counts()
    await f.f.database.client.query(
      'update enterprise_decision_cases set archived_at=$1 where id=$2',
      [f.context.now, input.caseId],
    )
    try {
      expect(await workflow.execute(f.context, input, f.clock)).toEqual(saved)
      await expect(
        workflow.execute(f.context, { ...input, logicalCommandId: 'archived-case' }, f.clock),
      ).rejects.toMatchObject({ code: 'VALIDATION_REQUIRED' })
      expect(await counts()).toEqual(before)
    } finally {
      await f.f.database.client.query(
        'update enterprise_decision_cases set archived_at=null where id=$1',
        [input.caseId],
      )
    }
  }, 30_000)
  it('공개 가격 처리 권한 회수 뒤 완료 응답을 재전송하거나 새 평가를 만들지 않습니다', async () => {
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
    const before = await counts()
    expect(
      (
        await f.decisions.readWorkflowEvaluation(
          f.context,
          { ...f.bootstrap, evaluationRunId: saved.id },
          f.clock,
        )
      ).id,
    ).toBe(saved.id)
    await expect(workflow.execute(f.context, input, f.clock)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    await expect(
      workflow.execute(f.context, { ...input, logicalCommandId: 'public-denied' }, f.clock),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(await counts()).toEqual(before)
  }, 30_000)
})
