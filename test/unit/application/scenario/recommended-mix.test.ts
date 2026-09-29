import { describe, expect, it } from 'vitest'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import { evaluateMix } from '@/application/scenario/mix-evaluation'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { searchRecommendedMix } from '@/application/scenario/recommended-mix'
import { BuildDeploymentMix } from '@/application/use-cases/build-deployment-mix'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { JsonReferenceDataRepository } from '@/infrastructure/reference-data/json-reference-data-repository'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  releaseWithSeatOption,
  syntheticRelease,
  syntheticScenario,
} from '../../../support/application'
import { PARITY_SCENARIOS } from '../../../support/scenarios'
import { d } from '../../../support/values'

async function modelOf(
  scenario = syntheticScenario(),
  release: ScopedRelease = syntheticRelease(),
) {
  const { model } = await prepareScenario(scenario, {
    referenceData: new FakeReferenceDataRepository(release),
    hasher: new FakeHasher(),
  })
  return model
}

/** API basic·balanced 단가를 입력 1.5, 출력 3으로 바꾼 릴리스다. GPU 1개를 두 업무가 함께 쓰면, API보다 저렴하다. */
function sharedGpuRelease(): ScopedRelease {
  const base = syntheticRelease()
  return syntheticRelease({
    options: base.options.map((option) =>
      option.kind === 'api' && option.id !== 'api-flagship'
        ? {
            ...option,
            pricing: { ...option.pricing, inputPerMillion: d('1.5'), outputPerMillion: d('3') },
          }
        : option,
    ),
  })
}

/** sharedGpuRelease에서 GPU 단가를 10배로 올린 릴리스다. API 조합이 가장 저렴하다. */
function expensiveGpuRelease(): ScopedRelease {
  const base = sharedGpuRelease()
  return {
    ...base,
    options: base.options.map((option) =>
      option.id === 'gpu-rental' && option.kind === 'gpu' && option.acquisition.kind === 'rental'
        ? {
            ...option,
            acquisition: {
              ...option.acquisition,
              prices: option.acquisition.prices.map((price) => ({
                ...price,
                ...(price.pricePerGpu === undefined
                  ? {}
                  : { pricePerGpu: price.pricePerGpu.times(d('10')) }),
              })),
            },
          }
        : option,
    ),
  }
}

const totalOf = (cumulative: { status: string; value?: { toString(): string } }) =>
  cumulative.status === 'calculated' ? cumulative.value?.toString() : cumulative.status

describe('searchRecommendedMix', () => {
  it('워크북 기본 시나리오에서는 리서치·의사결정 업무만 Open API · Balanced로 바꾸고, 조합 화면의 선택 시 차이와 같은 금액을 줄인다', async () => {
    // Arrange
    const input = PARITY_SCENARIOS.find(([label]) => label === '전사 기본')?.[1]
    if (input === undefined) throw new Error('기본 시나리오를 찾을 수 없다.')
    const dependencies = {
      referenceData: new JsonReferenceDataRepository([workbookRelease], workbookRelease.releaseId),
      hasher: new Sha256Hasher(),
    }
    const { model } = await prepareScenario(input, dependencies)
    const mix = await new BuildDeploymentMix(dependencies).execute(input)
    if (!mix.ok) throw new Error(JSON.stringify(mix.error))
    const cell = mix.value.cells.find(
      ({ workloadId, optionId }) => workloadId === 'research' && optionId === 'open-api-balanced',
    )

    // Act
    const recommendation = searchRecommendedMix(model)

    // Assert
    expect(recommendation?.selection).toEqual({
      ...model.input.selection,
      research: 'open-api-balanced',
    })
    expect(recommendation?.method).toBe('exhaustive')
    const selected = evaluateMix(model, model.input.selection).cumulative
    if (recommendation === undefined || selected.status !== 'calculated')
      throw new Error('산정 실패')
    expect(recommendation.total.minus(selected.value).toString()).toBe(
      `${cell?.deltaIfSelected?.status === 'calculated' ? cell.deltaIfSelected.value.amount : ''} USD`,
    )
  })

  it('공유 GPU를 두 업무가 함께 쓰는 조합은 업무별로 한 대안씩 바꿔서는 찾을 수 없어도, 조합 평가로 찾는다', async () => {
    // Arrange: 선택 조합 26,640에서 한 업무만 GPU로 바꾸면, 27,960과 40,920으로 늘지만, 두 업무를 함께 바꾸면, 24,720이다.
    const model = await modelOf(
      syntheticScenario({
        selection: { chat: 'api-basic', analysis: 'api-balanced', agent: 'api-flagship' },
      }),
      sharedGpuRelease(),
    )

    // Act
    const recommendation = searchRecommendedMix(model)

    // Assert
    expect(recommendation?.selection).toEqual({
      chat: 'gpu-rental',
      analysis: 'gpu-rental',
      agent: 'api-flagship',
    })
    expect(recommendation?.total.toString()).toBe('24720 USD')
    expect(totalOf(evaluateMix(model, model.input.selection).cumulative)).toBe('26640 USD')
  })

  it('확인 필요 조건이 있는 대안과 금액을 산정하지 못한 대안은 후보에서 제외한다', async () => {
    // Arrange: 좌석형 대안은 사용량 한도 확인이 필요하고, gpu-instance는 GPU 단가가 없어 미산정이다.
    const model = await modelOf(
      syntheticScenario({
        selection: { chat: 'seat-team', analysis: 'gpu-rental', agent: 'api-flagship' },
      }),
      releaseWithSeatOption(),
    )

    // Act
    const recommendation = searchRecommendedMix(model)

    // Assert
    expect(Object.values(recommendation?.selection ?? {})).not.toContain('seat-team')
    expect(Object.values(recommendation?.selection ?? {})).not.toContain('gpu-instance')
    expect(recommendation?.excluded).toContainEqual({
      workloadId: 'chat',
      optionId: 'seat-team',
      reason: 'UNCONFIRMED_CONDITION',
    })
  })

  it('합계가 같은 조합이 여러 개이면, 선택 조합과 다른 업무가 적은 조합을 선택한다', async () => {
    // Arrange: chat 업무는 api-basic과 api-balanced의 금액이 같고, GPU는 단가가 높아 후보 중 가장 비싸다.
    const release = expensiveGpuRelease()
    const [keepBasic, keepBalanced] = await Promise.all([
      modelOf(
        syntheticScenario({
          selection: { chat: 'api-basic', analysis: 'api-balanced', agent: 'api-flagship' },
        }),
        release,
      ),
      modelOf(
        syntheticScenario({
          selection: { chat: 'api-balanced', analysis: 'api-flagship', agent: 'api-flagship' },
        }),
        release,
      ),
    ])

    // Act
    const [basic, balanced] = [searchRecommendedMix(keepBasic), searchRecommendedMix(keepBalanced)]

    // Assert
    expect(basic?.selection).toEqual(keepBasic.input.selection)
    expect(balanced?.selection).toEqual({
      chat: 'api-balanced',
      analysis: 'api-balanced',
      agent: 'api-flagship',
    })
    expect(basic?.total.toString()).toBe(balanced?.total.toString())
  })

  it('조합 수가 한도를 넘으면, 업무 순서의 좌표 탐색을 개선이 없을 때까지 반복한다', async () => {
    // Arrange: 전수 탐색의 최저 조합은 13,680이지만, 선택 조합(35,520)에서 한 업무씩 바꾸면, 24,720에서 멈춘다.
    const model = await modelOf()

    // Act
    const exhaustive = searchRecommendedMix(model)
    const coordinate = searchRecommendedMix(model, { exhaustiveLimit: 1 })

    // Assert
    expect(exhaustive?.total.toString()).toBe('13680 USD')
    expect(coordinate).toMatchObject({
      method: 'coordinate',
      selection: { chat: 'gpu-rental', analysis: 'gpu-rental', agent: 'api-flagship' },
    })
    expect(coordinate?.total.toString()).toBe('24720 USD')
  })
})
