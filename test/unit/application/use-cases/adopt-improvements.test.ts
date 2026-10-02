import { describe, expect, it } from 'vitest'
import type { ExperimentSettingsInput, ScenarioInput } from '@/application/dtos/scenario-input'
import { AdoptImprovements } from '@/application/use-cases/adopt-improvements'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { FakeReferenceDataRepository, syntheticScenario } from '../../../support/application'
import { input as concreteInput, releaseWithPrices } from '../../../support/concrete-api'
import { revisionInputHash } from '@/application/platform/revision-input-hash'
import { prepareScenario } from '@/application/scenario/prepare-scenario'

const rules: ExperimentSettingsInput = {
  contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' },
}
const proposal = { mode: 'adopt' as const, rules }
function fixture() {
  return new AdoptImprovements({
    referenceData: new FakeReferenceDataRepository(),
    hasher: new Sha256Hasher(),
  })
}

describe('개선 규칙의 명시적 채택', () => {
  it.each<ExperimentSettingsInput>([
    {},
    { contextReduction: { enabled: false, workloadIds: ['chat'], reduction: '0.2' } },
    { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '' } },
    { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '1' } },
    { contextReduction: { enabled: true, workloadIds: ['missing'], reduction: '0.2' } },
    { contextReduction: { enabled: true, workloadIds: ['chat', 'chat'], reduction: '0.2' } },
    {
      commitment: { enabled: true, pricingCondition: 'unknown' },
    } as unknown as ExperimentSettingsInput,
    {
      contextReduction: rules.contextReduction,
      context_reduction: rules.contextReduction,
    } as ExperimentSettingsInput,
  ])('빈 값·꺼진 값·잘못된 수치·대상·중복 종류는 채택하지 않는다: %j', async (invalid) => {
    const input = syntheticScenario()
    expect(await fixture().preview(input, { ...proposal, rules: invalid })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SCENARIO' },
    })
    expect(input).toEqual(syntheticScenario())
  })

  it('미리보기와 채택이 원본 수요와 기준안을 바꾸지 않고 같은 규칙을 교체한다', async () => {
    const service = fixture()
    const original = syntheticScenario()
    const preview = await service.preview(original, proposal)
    expect(preview.ok).toBe(true)
    if (!preview.ok) return
    expect(original.adoptedImprovements).toBeUndefined()
    const adopted = await service.execute(original, { ...proposal, ...preview.value })
    expect(adopted.ok).toBe(true)
    if (!adopted.ok) return
    expect(adopted.value).toMatchObject({ schemaVersion: 6, adoptedImprovements: rules })
    expect(adopted.value.periods).toEqual(original.periods)
    expect(adopted.value.workloads).toEqual(original.workloads)
    expect(adopted.value.baselineSelection).toEqual(original.baselineSelection)
    const second = await service.preview(adopted.value, proposal)
    expect(second.ok).toBe(true)
    if (!second.ok) return
    expect(await service.execute(adopted.value, { ...proposal, ...second.value })).toEqual(adopted)
    expect(original).toEqual(syntheticScenario())
  })

  it.each(['수요', '가격 참조', '기존 채택', '제안 규칙', '미리보기 해시'] as const)(
    '미리보기 후 검토 근거가 바뀌면 다시 계산하게 한다: %s',
    async (change) => {
      const service = fixture()
      const input = syntheticScenario()
      const preview = await service.preview(input, proposal)
      if (!preview.ok) throw new Error('미리보기가 실패했다')
      const changed: ScenarioInput = {
        ...input,
        ...(change === '수요'
          ? { periods: [{ periodId: 'Y1', employees: '1500' }, input.periods[1]!] }
          : {}),
        ...(change === '가격 참조'
          ? {
              references: {
                publicReleaseId: input.releaseId,
                contractReleaseId: null,
                contractPolicy: 'public_only',
                valuationDate: '2026-10-03',
                exchangeRateRevisionId: null,
                throughputSelections: [],
              },
            }
          : {}),
        ...(change === '기존 채택' ? { schemaVersion: 6, adoptedImprovements: rules } : {}),
      }
      const request = {
        ...proposal,
        ...preview.value,
        ...(change === '제안 규칙'
          ? { rules: { contextReduction: { ...rules.contextReduction!, reduction: '0.3' } } }
          : {}),
        ...(change === '미리보기 해시' ? { previewHash: '0'.repeat(64) } : {}),
      }
      expect(await service.execute(changed, request)).toMatchObject({
        ok: false,
        error: {
          code: 'INVALID_SCENARIO',
          issues: [expect.objectContaining({ code: 'STALE_IMPROVEMENT_PREVIEW' })],
        },
      })
    },
  )

  it('동일한 원본·참조·규칙은 표기와 속성·업무 순서가 달라도 같은 해시를 만든다', async () => {
    const service = fixture()
    const input = syntheticScenario()
    const settings = {
      contextReduction: { enabled: true, workloadIds: ['chat', 'agent'], reduction: '0.20' },
    }
    const first = await service.preview(input, { ...proposal, rules: settings })
    const second = await service.preview(
      { ...input, periods: input.periods.toReversed(), workloads: input.workloads.toReversed() },
      {
        ...proposal,
        rules: {
          contextReduction: { reduction: '0.2', workloadIds: ['agent', 'chat'], enabled: true },
        },
      },
    )
    expect(first).toEqual(second)
  })

  it('사용하지 않은 실험 조작값은 근거 해시에 넣지 않고 최종 채택 규칙은 넣는다', async () => {
    const service = fixture()
    const input = syntheticScenario()
    const first = await service.preview(input, proposal)
    const second = await service.preview(
      {
        ...input,
        experiments: { batchProcessing: { enabled: true, workloadIds: ['chat'], share: '0.5' } },
      },
      proposal,
    )
    expect(first).toEqual(second)
    const different = await service.preview(input, {
      ...proposal,
      rules: { contextReduction: { ...rules.contextReduction!, reduction: '0.3' } },
    })
    expect(different).not.toEqual(first)
  })

  it('명시적 제거만 빈 최종 규칙을 허용하고 구형 입력의 의미를 복원한다', async () => {
    const service = fixture()
    const input = syntheticScenario({ schemaVersion: 6, adoptedImprovements: rules })
    const remove = { mode: 'remove' as const, rules: {} }
    const preview = await service.preview(input, remove)
    if (!preview.ok) throw new Error('제거 미리보기가 실패했다')
    expect(await service.execute(input, { ...remove, ...preview.value })).toEqual({
      ok: true,
      value: syntheticScenario(),
    })
    expect(await service.preview(input, { ...remove, rules })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SCENARIO' },
    })
  })

  it('발행된 구체 API 대안 ID로 라우팅 규칙을 검증한다', async () => {
    const service = new AdoptImprovements({
      referenceData: new FakeReferenceDataRepository(releaseWithPrices()),
      hasher: new Sha256Hasher(),
    })
    const result = await service.preview(concreteInput(), {
      ...proposal,
      rules: {
        modelRouting: {
          enabled: true,
          workloadIds: ['analysis'],
          topShare: '0.5',
          routedOptionId: 'api-alpha-groq',
        },
      },
    })
    expect(result.ok).toBe(true)
  })

  it('기존 한 달 약정 조건도 채택할 수 있다', async () => {
    expect(
      await fixture().preview(syntheticScenario(), {
        ...proposal,
        rules: { commitment: { enabled: true, pricingCondition: 'reserved_1_month' } },
      }),
    ).toMatchObject({ ok: true })
  })

  it('미리보기는 개정 해시만 바꾸고 채택은 일반 계산 근거를 바꾸며 제거는 원래 해시를 복원한다', async () => {
    const hasher = new Sha256Hasher()
    const dependencies = { referenceData: new FakeReferenceDataRepository(), hasher }
    const service = new AdoptImprovements(dependencies)
    const original = syntheticScenario()
    const trial = { ...original, experiments: rules }
    expect(await revisionInputHash(trial, hasher)).not.toBe(
      await revisionInputHash(original, hasher),
    )
    expect((await prepareScenario(trial, dependencies)).record.inputHash).toBe(
      (await prepareScenario(original, dependencies)).record.inputHash,
    )
    const preview = await service.preview(trial, proposal)
    if (!preview.ok) throw new Error('미리보기가 실패했다')
    const adopted = await service.execute(trial, { ...proposal, ...preview.value })
    if (!adopted.ok) throw new Error('채택이 실패했다')
    expect(await revisionInputHash(adopted.value, hasher)).not.toBe(
      await revisionInputHash(trial, hasher),
    )
    const remove = { mode: 'remove' as const, rules: {} }
    const removal = await service.preview(adopted.value, remove)
    if (!removal.ok) throw new Error('제거 미리보기가 실패했다')
    const removed = await service.execute(adopted.value, { ...remove, ...removal.value })
    if (!removed.ok) throw new Error('제거가 실패했다')
    expect(await revisionInputHash(removed.value, hasher)).toBe(
      await revisionInputHash(trial, hasher),
    )
    expect((await prepareScenario(removed.value, dependencies)).record.inputHash).toBe(
      (await prepareScenario(original, dependencies)).record.inputHash,
    )
  })
})
