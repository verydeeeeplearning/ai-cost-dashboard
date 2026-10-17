import { afterAll, beforeAll, expect, it } from 'vitest'
import { createDecisionModelWorkflowFixture } from '../../../support/decision-model-workflow-fixture'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { createSyntheticCompanyRolePhaseSource } from '@/infrastructure/enterprise/synthetic-company-role-phase-source'
import {
  MoelPublishedLaborReference,
  MOEL_LABOR_REVISION_ID,
  MOEL_LABOR_ITEM_ID,
  MOEL_LABOR_NORMALIZED_HASH,
} from '@/infrastructure/enterprise/moel-published-labor-reference'

let fixture: Awaited<ReturnType<typeof createDecisionModelWorkflowFixture>>
beforeAll(async () => {
  fixture = await createDecisionModelWorkflowFixture(undefined, { multiRole: true })
}, 60000)
afterAll(async () => {
  await fixture?.f.close()
})

it('합성 시스템의 고정 역할 근거를 채택해 역할 모델3과 native 원장·새 평가를 저장한다', async () => {
  const { f, input, workflow, writer } = fixture
  const first = await workflow.execute(f.context, input, f.clock)
  const original = f.model
  const selected = original.selection.alternatives.find(
    (a) =>
      a.operatingRevisionId && a.alternativeRevisionId !== original.policy.baselineAlternativeId,
  )!
  const op = await f.unitOfWork.readSnapshot((tx) =>
    tx.operations!.getRevision(input.scope, selected.operatingRevisionId!),
  )
  if (!op || op.kind !== 'operating_model') throw new Error('고정 운영 자료가 없습니다.')
  const source = createSyntheticCompanyRolePhaseSource({
    unitOfWork: new DrizzleEnterpriseObservationUnitOfWork(f.f.database.db),
    evidence: {
      uow: { run: f.unitOfWork.run.bind(f.unitOfWork) },
      clock: f.clock,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    },
    requestNow: () => f.context.now,
  })
  const binding = await source.prepare(f.context, {
    ...input.scope,
    serviceId: op.serviceId,
    period: op.model.period,
    operatingRevisionId: op.id,
    operatingHash: op.payloadHash,
  })
  if (!binding) throw new Error('명시 역할 근거가 없습니다.')
  expect(binding.phases).toEqual([
    { phase: 'review', roleId: 'reviewer' },
    { phase: 'accepted_adjustment', roleId: 'operator' },
    { phase: 'fallback', roleId: 'operator' },
    { phase: 'operations', roleId: 'operator' },
  ])
  const reference = (await new MoelPublishedLaborReference({
    bindings: { findSourceRevision: async () => null },
  }).readInput({
    kind: 'labor_statistics',
    revisionId: MOEL_LABOR_REVISION_ID,
    itemId: MOEL_LABOR_ITEM_ID,
  }))!.reference
  const { dataReferences: refs, ...fixedBinding } = binding
  expect(refs.length).toBeGreaterThan(0)
  const adoption = {
    ...original.selection,
    evaluationRunId: first.id,
    rolePhaseBindings: [fixedBinding],
    laborSelections: ['reviewer', 'operator'].map((roleId) => ({
      alternativeRevisionId: selected.alternativeRevisionId,
      roleId,
      phases: binding.phases.filter((p) => p.roleId === roleId).map((p) => p.phase),
      population: reference.population,
      timeBasis: 'worked' as const,
      reason: '합성 시스템이 선언한 역할별 시간에 전체 직무 공개 임금을 명시 적용합니다.',
      reference: {
        revisionId: MOEL_LABOR_REVISION_ID,
        itemId: MOEL_LABOR_ITEM_ID,
        normalizedHash: MOEL_LABOR_NORMALIZED_HASH,
      },
    })),
  }
  const beforeTamper = await fixture.counts()
  await expect(
    f.hydrator.fix(f.context, {
      ...adoption,
      rolePhaseBindings: [
        { ...fixedBinding, sourcePin: { ...fixedBinding.sourcePin, payloadHash: '0'.repeat(64) } },
      ],
    }),
  ).rejects.toThrow()
  expect(await fixture.counts()).toEqual(beforeTamper)
  const model = await f.hydrator.fix(f.context, adoption)
  expect(model.version).toBe(3)
  const selection = {
    ...input,
    evaluationRunId: first.id,
    modelSourceManifestHash: model.sourceManifestHash,
  }
  const projected = await writer.preview(f.context, selection)
  const alternative = projected.alternatives.find(
    (a) => a.alternativeRevisionId === selected.alternativeRevisionId,
  )!
  expect(alternative.roleLaborRows?.map((r) => r.roleId)).toEqual(['reviewer', 'operator'])
  const personnel = alternative.rows.find((r) => r.sourceDecisionModel.rowKind === 'personnel')!
  expect(personnel.originalAmount.status).toBe('unknown')
  expect(personnel.sourceDecisionModel.version).toBe(3)
  const result = await workflow.execute(
    f.context,
    {
      ...selection,
      expectedProjectionHash: projected.projectionHash,
      logicalCommandId: 'role-labor-fixed',
    },
    f.clock,
  )
  expect(result.document.result.fullTcaRanking).toBeNull()
  const counts = await fixture.counts()
  expect(
    await f.hydrator.readFixed(f.context, { ...f.bootstrap, evaluationRunId: first.id }),
  ).toEqual(model)
  expect(await fixture.counts()).toEqual(counts)
})
