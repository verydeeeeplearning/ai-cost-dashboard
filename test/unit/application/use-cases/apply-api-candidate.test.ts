import { describe, expect, it, vi } from 'vitest'
import { ApplyApiCandidate } from '@/application/use-cases/apply-api-candidate'
import { createDecisionDraft, draftForWorkloadSet } from '@/application/scenario/decision-draft'
import { SetDecisionBaseline } from '@/application/use-cases/set-decision-baseline'
import { ReadDecisionWorkloads } from '@/application/use-cases/read-decision-workloads'
import { CompareModelPerformance } from '@/application/use-cases/compare-model-performance'
import { FakeModelCatalogRepository, syntheticCatalog } from '../../../support/catalog'
import { FakeModelPerformanceRepository } from '../../../support/model-performance'
import { normalizeStoredScenarioInput } from '@/application/scenario/normalize-scenario-input'
import { FakeReferenceDataRepository, syntheticScenario } from '../../../support/application'
import { releaseWithPrices, price } from '../../../support/concrete-api'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { decisionDraft } from '../../../support/decision-input'

function fixture() {
  const release = releaseWithPrices()
  const referenceData = new FakeReferenceDataRepository(release)
  const deps = { referenceData, hasher: new Sha256Hasher() }
  return { release, deps, apply: new ApplyApiCandidate(deps) }
}
const request = {
  workloadId: 'chat',
  modelId: 'alpha',
  sourceOptionId: 'api-balanced',
  priceRevisionId: 'groq-input',
  releaseId: 'synthetic-release',
  valuationDate: '2026-10-02',
}

describe('구체 API 후보의 업무 단위 적용', () => {
  it.each([
    '방식 미선택',
    '없는 방식',
    '없는 업무',
    '기준 미설정',
    '품질 미달',
    '데이터 제약',
  ] as const)('적용 조건이 부족하면 초안과 다른 선택을 유지하며 거부한다: %s', async (kind) => {
    const f = fixture()
    const draft = decisionDraft()
    const input = {
      ...draft,
      workloadSetId:
        kind === '방식 미선택' ? null : kind === '없는 방식' ? 'outside' : draft.workloadSetId,
      workloads: draft.workloads.map((row) =>
        row.workloadId !== request.workloadId
          ? row
          : {
              ...row,
              ...(kind === '품질 미달' ? { requiredTier: 'flagship' as const } : {}),
              ...(kind === '데이터 제약' ? { dataRequirement: 'self_managed_only' as const } : {}),
            },
      ),
    }
    const before = structuredClone(input)
    const result = await f.apply.execute(input, {
      ...request,
      ...(kind === '없는 업무' ? { workloadId: 'outside' } : {}),
      ...(kind === '기준 미설정' ? { target: 'baseline' as const } : {}),
    })
    expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_SCENARIO' } })
    expect(input).toEqual(before)
  })
  it('공급 가격을 선택하지 않으면 원래 경로로 새 대안을 만들고 같은 기본 경로를 재사용한다', async () => {
    const f = fixture()
    const { priceRevisionId, ...defaultRequest } = request
    void priceRevisionId
    const first = await f.apply.execute(syntheticScenario(), defaultRequest)
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.value.input.references?.vendorPriceSelections).toEqual([])
    const second = await f.apply.execute(first.value.input, defaultRequest)
    expect(second.ok).toBe(true)
    if (second.ok) {
      expect(second.value.input.apiOptions).toHaveLength(1)
      expect(second.value.input).toEqual(first.value.input)
    }
  })
  it('선택한 공급 경로에 출력 가격이 없으면 입력 가격만으로 적용하지 않는다', async () => {
    const release = releaseWithPrices([price('groq-input', 'Groq', 'input_token', '0.05')])
    const result = await new ApplyApiCandidate({
      referenceData: new FakeReferenceDataRepository(release),
      hasher: new Sha256Hasher(),
    }).execute(decisionDraft(), request)
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SCENARIO', message: '선택한 공급 경로의 입력·출력 가격을 확인한다.' },
    })
  })
  it('철회한 신규 릴리스는 현재 입력을 보존하고 별도 비교 적용도 거부한다', async () => {
    const f = fixture()
    const next = { ...f.release, releaseId: 'withdrawn-release' }
    const referenceData = new FakeReferenceDataRepository(f.release, next)
    const rows = await referenceData.listReleases()
    vi.spyOn(referenceData, 'listReleases').mockResolvedValue(
      rows.map((row) =>
        row.releaseId === next.releaseId
          ? { ...row, withdrawal: { replacementReleaseId: f.release.releaseId } }
          : row,
      ),
    )
    const input = syntheticScenario()
    const result = await new ApplyApiCandidate({ ...f.deps, referenceData }).execute(input, {
      ...request,
      releaseId: next.releaseId,
    })
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SCENARIO', message: '철회한 기준자료로 새 비교안을 만들 수 없다.' },
    })
    expect(input).toEqual(syntheticScenario())
  })
  it('구체 모델의 고정 단가는 기본 경로로 적용하되 없는 공급 개정은 적용하지 않는다', async () => {
    const f = fixture()
    const fixed = {
      ...f.release,
      options: f.release.options.map((row) =>
        row.id === request.sourceOptionId && row.kind === 'api'
          ? {
              ...row,
              priceSelection: undefined,
              priceReferences: {
                modelId: request.modelId,
                inputPriceRevisionId: 'fixed-input',
                outputPriceRevisionId: 'fixed-output',
              },
            }
          : row,
      ),
    }
    const service = new ApplyApiCandidate({
      ...f.deps,
      referenceData: new FakeReferenceDataRepository(fixed),
    })
    const { priceRevisionId, ...defaultRequest } = request
    void priceRevisionId
    const applied = await service.execute(syntheticScenario(), defaultRequest)
    expect(applied.ok).toBe(true)
    expect(await service.execute(decisionDraft(), request)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SCENARIO', message: '공급 가격 개정이 없는 대안이다.' },
    })
  })
  it('부분 초안의 누락 수요를 발행 참고값으로 채워 적용하지 않는다', async () => {
    const f = fixture()
    const raw = syntheticScenario()
    const draft = {
      ...draftForWorkloadSet(createDecisionDraft(raw.releaseId), f.release),
      periods: raw.periods,
      pricingCondition: raw.pricingCondition,
      workloads: raw.workloads.map((row) => ({
        ...row,
        demand: {
          requestsPerUserPerDay: '2',
          outputTokensPerRequest: '20',
          multiplier: '1',
          workingDaysPerMonth: '20',
        },
      })),
    }
    const result = await f.apply.execute(draft, request)
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'INVALID_SCENARIO',
        issues: [
          expect.objectContaining({
            path: 'workloads.chat.demand.inputTokensPerRequest',
            code: 'MISSING',
          }),
        ],
      },
    })
  })
  it('실제 요청 길이로 장문 가격을 확인하고 배치 전용 가격을 일반 요청에 적용하지 않는다', async () => {
    const release = releaseWithPrices([
      price('long-input', 'Groq', 'input_token', '0.05', {
        contextTokens: { from: 32000, until: null },
      }),
      price('long-output', 'Groq', 'output_token', '0.2', {
        contextTokens: { from: 32000, until: null },
      }),
    ])
    const deps = {
      referenceData: new FakeReferenceDataRepository(release),
      hasher: new Sha256Hasher(),
    }
    const raw = syntheticScenario()
    const original = {
      ...raw,
      workloads: raw.workloads.map((row) =>
        row.workloadId === 'chat'
          ? { ...row, demand: { ...row.demand, inputTokensPerRequest: '64000' } }
          : row,
      ),
    }
    const result = await new ApplyApiCandidate(deps).execute(original, {
      ...request,
      priceRevisionId: 'long-input',
    })
    expect(result.ok).toBe(true)
    const batch = releaseWithPrices([
      price('batch-input', 'Groq', 'input_token', '0.05', { batch: true }),
      price('batch-output', 'Groq', 'output_token', '0.2', { batch: true }),
    ])
    const rejected = await new ApplyApiCandidate({
      ...deps,
      referenceData: new FakeReferenceDataRepository(batch),
    }).execute(original, { ...request, priceRevisionId: 'batch-input' })
    expect(rejected.ok).toBe(false)
  })
  it('다른 업무와 기준안의 가격을 보존하고 같은 모델·공급 가격이면 계산 ID를 재사용한다', async () => {
    const f = fixture()
    const original = syntheticScenario({ baselineSelection: { ...syntheticScenario().selection } })
    const first = await f.apply.execute(original, request)
    expect(first.ok).toBe(true)
    if (!first.ok) return
    const changed = first.value.input
    expect(changed.schemaVersion).toBe(6)
    expect(changed.selection.analysis).toBe(original.selection.analysis)
    expect(changed.baselineSelection).toEqual(original.baselineSelection)
    expect(changed.selection.chat).not.toBe('api-balanced')
    expect(changed.apiOptions).toEqual([
      { id: changed.selection.chat, modelId: 'alpha', sourceOptionId: 'api-balanced' },
    ])
    expect(changed.references?.vendorPriceSelections).toEqual([
      { optionId: changed.selection.chat, priceRevisionId: 'groq-input' },
    ])
    const second = await f.apply.execute(changed, { ...request, workloadId: 'analysis' })
    expect(second.ok).toBe(true)
    if (second.ok) {
      expect(second.value.input.apiOptions).toHaveLength(1)
      expect(second.value.input.selection.analysis).toBe(changed.selection.chat)
      expect(second.value.input.baselineSelection).toEqual(original.baselineSelection)
    }
    expect(original).toEqual(
      syntheticScenario({ baselineSelection: { ...syntheticScenario().selection } }),
    )
  })
  it('최초 기준 전에는 선택만 초안에 보관하고 전체 입력을 만들지 않는다', async () => {
    const f = fixture()
    const raw = syntheticScenario()
    const draft = {
      ...draftForWorkloadSet(createDecisionDraft(raw.releaseId), f.release),
      periods: raw.periods,
      workloads: normalizeStoredScenarioInput(raw).workloads.map((row) => ({
        ...row,
        demand: {
          requestsPerUserPerDay: '2',
          inputTokensPerRequest: '100',
          outputTokensPerRequest: '20',
          multiplier: '1',
          workingDaysPerMonth: '20',
        },
      })),
      pricingCondition: raw.pricingCondition,
    }
    const result = await f.apply.execute(draft, request)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.input.baselineSelection).toBeNull()
    expect(result.value.input).not.toHaveProperty('schemaVersion')
    expect(result.value.input.selection).toEqual({ chat: expect.any(String) })
    const complete = {
      ...result.value.input,
      selection: { ...raw.selection, chat: result.value.input.selection.chat! },
    }
    const overview = await new ReadDecisionWorkloads(f.deps).execute(complete)
    expect(overview.ok && overview.value.canSetBaseline).toBe(true)
    const baseline = await new SetDecisionBaseline(f.deps).execute(complete)
    expect(baseline.ok).toBe(true)
    if (baseline.ok) {
      expect(baseline.value.schemaVersion).toBe(6)
      expect(baseline.value.baselineSelection).toEqual(complete.selection)
      expect(baseline.value.baselineSelection).not.toBe(complete.selection)
    }
  })
  it('명시적인 기준 변경은 선택안과 다른 업무의 기준을 유지한다', async () => {
    const f = fixture()
    const original = syntheticScenario()
    const result = await f.apply.execute(original, { ...request, target: 'baseline' })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.input.selection).toEqual(original.selection)
      expect(result.value.input.baselineSelection.chat).not.toBe(original.baselineSelection.chat)
      expect(result.value.input.baselineSelection.analysis).toBe(
        original.baselineSelection.analysis,
      )
      expect(result.value.beforeCost).toBeDefined()
      expect(result.value.afterCost).toBeDefined()
    }
  })
  it('계산 ID가 다른 구체 모델도 후보 표의 선택 가격과 선택 표시가 일치한다', async () => {
    const f = fixture()
    const result = await f.apply.execute(syntheticScenario(), request)
    if (!result.ok) throw new Error('적용 실패')
    const published = {
      ...f.release,
      options: f.release.options.map((row) =>
        row.id === 'api-balanced' ? { ...row, model: 'Alpha' } : row,
      ),
    }
    const compare = new CompareModelPerformance({
      ...f.deps,
      referenceData: new FakeReferenceDataRepository(published),
      catalogs: new FakeModelCatalogRepository([syntheticCatalog({ schemaVersion: 3 })]),
      performance: new FakeModelPerformanceRepository(),
    })
    const view = await compare.execute(
      {
        ...result.value.input,
        references: {
          ...result.value.input.references!,
          vendorPriceSelections: [
            { optionId: 'api-balanced', priceRevisionId: 'base-input' },
            ...result.value.input.references!.vendorPriceSelections!,
          ],
        },
      },
      { workloadId: request.workloadId },
    )
    if (!view.ok) throw new Error(JSON.stringify(view.error))
    expect(view).toMatchObject({ ok: true })
    if (view.ok) {
      expect(view.value.currentSelection).toMatchObject({ model: 'Alpha', inCandidates: true })
      expect(view.value.points.find((row) => row.modelId === 'alpha')).toMatchObject({
        selected: true,
        price: { inputPerMillion: { amount: '0.05' }, outputPerMillion: { amount: '0.2' } },
      })
      expect(view.value.candidates?.find((row) => row.id === 'alpha')?.applicableOptions).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            modelId: 'alpha',
            optionId: 'api-balanced',
            priceRevisionId: 'groq-input',
          }),
        ]),
      )
    }
  })
  it.each(['model', 'owner', 'group', 'missing'])(
    '모델·가격 소유자 불일치와 묶음·없는 가격을 적용하지 않는다: %s',
    async (kind) => {
      const f = fixture()
      const result = await f.apply.execute(syntheticScenario(), {
        ...request,
        ...(kind === 'model'
          ? { modelId: 'beta' }
          : kind === 'owner'
            ? { sourceOptionId: 'api-other' }
            : kind === 'group'
              ? { sourceOptionId: 'api-basic' }
              : { priceRevisionId: 'missing-price' }),
      })
      expect(result.ok).toBe(false)
    },
  )
  it('새 릴리스 적용은 원본을 변경하지 않고 전체 변경 확인을 요구한다', async () => {
    const f = fixture()
    const next = {
      ...f.release,
      releaseId: 'next-release',
      options: f.release.options.map((row) =>
        row.kind === 'api' && row.id === 'api-balanced'
          ? {
              ...row,
              priceSelection: {
                ...row.priceSelection!,
                revisions: [
                  price('next-input', 'Groq', 'input_token', '0.02'),
                  price('next-output', 'Groq', 'output_token', '0.1'),
                ],
              },
            }
          : row,
      ),
    }
    const apply = new ApplyApiCandidate({
      ...f.deps,
      referenceData: new FakeReferenceDataRepository(f.release, next),
    })
    const original = syntheticScenario()
    const result = await apply.execute(original, {
      ...request,
      releaseId: next.releaseId,
      priceRevisionId: 'next-input',
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.releaseChanged).toBe(true)
      expect(result.value.input.releaseId).toBe(next.releaseId)
      expect(result.value.input.baselineSelection).toEqual(original.baselineSelection)
      expect(result.value.beforeCost).toBeDefined()
      expect(result.value.afterCost).toBeDefined()
    }
    expect(original.releaseId).toBe(f.release.releaseId)
  })
})
