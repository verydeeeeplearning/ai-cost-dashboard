import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createDecisionModelMaterializationFixture } from '../../../support/decision-model-materialization'
import { PlatformError } from '@/application/platform/platform-errors'
import { decisionModelCostMaterializationInputSchema } from '@/infrastructure/persistence/decision-model-cost-materialization-input-schema'
import { evaluateCostLedger } from '@/domain/tca/cost-ledger'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'

vi.setConfig({ testTimeout: 30000 })

describe('고정 E0 모델 후보의 실제 native v4 원장 쓰기', () => {
  let f: Awaited<ReturnType<typeof createDecisionModelMaterializationFixture>>
  beforeAll(async () => {
    f = await createDecisionModelMaterializationFixture()
  }, 60000)
  afterAll(async () => {
    vi.restoreAllMocks()
    await f?.close()
  })
  const counts = async () =>
    (
      await f.f.database.client.query<{
        ledgers: number
        lines: number
        revisions: number
        audits: number
      }>(
        "select (select count(*) from tca_ledgers)::int as ledgers,(select count(*) from tca_cost_line_revisions)::int as lines,(select count(*) from tca_ledger_revisions)::int as revisions,(select count(*) from audit_events where action='enterprise.cost_ledger_revised')::int as audits",
      )
    ).rows[0]!
  it('preview는쓰기0이며검토hash불일치·수동금액·고객mode를거부한다', async () => {
    const before = await counts()
    const projection = await f.writer.preview(f.context, f.selection)
    expect(projection.alternatives).toHaveLength(f.model.selection.alternatives.length)
    expect(await counts()).toEqual(before)
    await expect(
      f.writer.execute(f.context, { ...f.selection, expectedProjectionHash: 'f'.repeat(64) }),
    ).rejects.toMatchObject({ code: 'FINGERPRINT_CHANGED' })
    await expect(
      f.writer.execute(f.context, {
        ...f.selection,
        scope: { ...f.selection.scope, dataMode: 'customer' },
        expectedProjectionHash: projection.projectionHash,
      }),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
    expect(
      decisionModelCostMaterializationInputSchema.safeParse({
        ...f.selection,
        expectedProjectionHash: projection.projectionHash,
        amount: '1',
      }).success,
    ).toBe(false)
    expect(await counts()).toEqual(before)
  })
  it('candidate부분3행을저장하고baseline/unknown은보존하며재실행0write와E0불변을유지한다', async () => {
    const projection = await f.writer.preview(f.context, f.selection)
    const before = await counts()
    const e0 = await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.evaluations.getWorkflowById(f.selection.scope, f.selection.evaluationRunId),
    )
    const saved = await f.writer.execute(f.context, {
      ...f.selection,
      expectedProjectionHash: projection.projectionHash,
    })
    expect(saved.alternatives).toHaveLength(projection.alternatives.length)
    expect(
      saved.alternatives.find(
        (alt) => alt.alternativeRevisionId === f.model.policy.baselineAlternativeId,
      ),
    ).toMatchObject({
      status: 'unavailable',
      ledgerRevisionId: null,
      missingFields: expect.arrayContaining(['MODEL_BASELINE_IS_REFERENCE_ONLY']),
    })
    const materialized = saved.alternatives.filter((alt) => alt.status === 'materialized')
    expect(materialized).toHaveLength(1)
    expect(materialized[0]!.missingFields).toContain('fixedCostClassification')
    await f.deps.unitOfWork.readSnapshot(async (tx) => {
      const ledger = await tx.costLedgers.getLedgerRevision(
        f.selection.scope,
        materialized[0]!.ledgerRevisionId!,
      )
      const boundary = await tx.costLedgers.getBoundaryRevision(
        f.selection.scope,
        materialized[0]!.boundaryRevisionId!,
      )
      expect(ledger!.lines).toHaveLength(3)
      expect(
        ledger!.lines.every(
          (line) =>
            line.schemaVersion === 4 && line.sourceDecisionModel!.fixedCostClassification === null,
        ),
      ).toBe(true)
      const total = evaluateCostLedger(boundary!, ledger!).total
      expect(total.status).toBe('unknown')
      expect(total.status === 'unknown' && total.knownPartial).toBeTruthy()
      expect(boundary!.categoryScope.every((category) => category.status === 'included')).toBe(true)
      expect(
        await tx.evaluations.getWorkflowById(f.selection.scope, f.selection.evaluationRunId),
      ).toEqual(e0)
    })
    const after = await counts()
    expect(after.ledgers - before.ledgers).toBe(1)
    expect(after.lines - before.lines).toBe(3)
    expect(after.audits - before.audits).toBe(1)
    expect(
      await f.writer.execute(
        { ...f.context, now: new Date(f.context.now.getTime() + 1000) },
        { ...f.selection, expectedProjectionHash: projection.projectionHash },
      ),
    ).toEqual(saved)
    expect(await counts()).toEqual(after)
  })
  it('현재process권리거부는저장replay에도적용한다', async () => {
    const projection = await f.writer.preview(f.context, f.selection),
      before = await counts()
    const denied = vi
      .spyOn(f.hydrator, 'requireFixedAccess')
      .mockRejectedValueOnce(new PlatformError('FORBIDDEN'))
    await expect(
      f.writer.execute(f.context, {
        ...f.selection,
        expectedProjectionHash: projection.projectionHash,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    denied.mockRestore()
    expect(await counts()).toEqual(before)
  })
  it('분류가달라진projection도동일경제사건을한원장에중복합산할수없다', async () => {
    const candidate = f.model.model.segments
      .flatMap((segment) => segment.alternatives)
      .find(
        (alt) =>
          alt.id !== f.model.policy.baselineAlternativeId &&
          alt.fixedCash?.flows.some((flow) => flow.evidence.length),
      )!
    const evidence = candidate.fixedCash!.flows.flatMap((flow) => flow.evidence)[0]!
    const selection = {
      ...f.selection,
      projectionSelection: {
        recognitionBasis: 'period_cost' as const,
        fixedCostClassifications: [
          {
            alternativeRevisionId: candidate.id,
            categoryId: 'platform' as const,
            policyVersion: 'test-fixed-classification/1',
            reason: '고정 비용의 명시 분류 가정',
            evidence,
          },
        ],
      },
    }
    const projection = await f.writer.preview(f.context, selection)
    const second = await f.writer.execute(f.context, {
      ...selection,
      expectedProjectionHash: projection.projectionHash,
    })
    const first = await f.writer.execute(f.context, {
      ...f.selection,
      expectedProjectionHash: (await f.writer.preview(f.context, f.selection)).projectionHash,
    })
    await f.deps.unitOfWork.readSnapshot(async (tx) => {
      const a = first.alternatives.find((alt) => alt.alternativeRevisionId === candidate.id)!
      const b = second.alternatives.find((alt) => alt.alternativeRevisionId === candidate.id)!
      const ledgerA = (await tx.costLedgers.getLedgerRevision(
        f.selection.scope,
        a.ledgerRevisionId!,
      ))!
      const ledgerB = (await tx.costLedgers.getLedgerRevision(
        f.selection.scope,
        b.ledgerRevisionId!,
      ))!
      const boundary = (await tx.costLedgers.getBoundaryRevision(
        f.selection.scope,
        a.boundaryRevisionId!,
      ))!
      const tokenA = ledgerA.lines.find(
        (line) => line.sourceDecisionModel?.rowKind === 'input_tokens',
      )!
      const tokenB = ledgerB.lines.find(
        (line) => line.sourceDecisionModel?.rowKind === 'input_tokens',
      )!
      expect(tokenA.id).not.toBe(tokenB.id)
      expect(tokenA.economicEventId).toBe(tokenB.economicEventId)
      expect(() =>
        evaluateCostLedger(boundary, {
          ...ledgerA,
          lines: [...ledgerA.lines, { ...tokenB, boundaryRevisionId: boundary.id }],
        }),
      ).toThrow('중복 합산')
    })
  })
  it('원장저장뒤감사실패는전체변경을rollback한다', async () => {
    const candidate = f.model.model.segments
      .flatMap((segment) => segment.alternatives)
      .find(
        (alt) =>
          alt.id !== f.model.policy.baselineAlternativeId &&
          alt.fixedCash?.flows.some((flow) => flow.evidence.length),
      )!
    const evidence = candidate.fixedCash!.flows.flatMap((flow) => flow.evidence)[0]!
    const selection = {
      ...f.selection,
      projectionSelection: {
        recognitionBasis: 'period_cost' as const,
        fixedCostClassifications: [
          {
            alternativeRevisionId: candidate.id,
            categoryId: 'platform' as const,
            policyVersion: 'test-rollback/1',
            reason: '감사 원자성 시험',
            evidence,
          },
        ],
      },
    }
    const projection = await f.writer.preview(f.context, selection),
      before = await counts()
    await expect(
      f.deps.unitOfWork.writeSnapshot(async (tx) => {
        vi.spyOn(tx.audit, 'append').mockRejectedValueOnce(new PlatformError('VALIDATION_BLOCKED'))
        return f.writer.execute(
          f.context,
          { ...selection, expectedProjectionHash: projection.projectionHash },
          tx,
        )
      }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(await counts()).toEqual(before)
  })
  it('실제public처리권리회수후읽기는유지하고재저장은쓰기0으로거부한다', async () => {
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
        permissions: { ...head.rights.permissions, process: 'denied' },
        validFrom: head.rights.validFrom,
        validUntil: head.rights.validUntil,
        attribution: head.rights.attribution,
        restrictions: head.rights.restrictions,
      },
      { revisionId: head.rights.id, generation: head.control.rightsGeneration },
    )
    const before = await counts()
    const projection = await f.writer.preview(f.context, f.selection)
    await expect(
      f.writer.execute(f.context, {
        ...f.selection,
        expectedProjectionHash: projection.projectionHash,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(await counts()).toEqual(before)
  })
})
