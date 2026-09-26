import { describe, expect, it } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { LoadScenario } from '@/application/use-cases/load-scenario'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  FakeScenarioRepository,
  syntheticScenario,
  withParticipation,
} from '../../../support/application'

function setup(scenario: ScenarioInput) {
  const scenarios = new FakeScenarioRepository()
  scenarios.entries.set('plan-a', {
    id: 'plan-a',
    name: '예산 검토안',
    savedAt: '2026-09-26T09:00:00.000Z',
    scenario,
  })
  const useCase = new LoadScenario({
    referenceData: new FakeReferenceDataRepository(),
    hasher: new FakeHasher(),
    scenarios,
  })
  return { scenarios, useCase }
}

describe('LoadScenario', () => {
  it('저장한 시나리오를 계산 규칙으로 검사한 뒤 반환한다', async () => {
    // Arrange
    const scenario = syntheticScenario({ pricingCondition: 'on_demand' })
    const { useCase } = setup(scenario)

    // Act
    const result = await useCase.execute('plan-a')

    // Assert
    expect(result).toEqual({
      ok: true,
      value: {
        id: 'plan-a',
        name: '예산 검토안',
        savedAt: '2026-09-26T09:00:00.000Z',
        scenario,
      },
    })
  })

  it('지금의 계산 규칙을 벗어난 시나리오는 반환하지 않고 입력 항목별 오류를 반환한다', async () => {
    // Arrange
    const { useCase } = setup(
      withParticipation(syntheticScenario(), { chat: { Y1: '1.5', Y2: '0.5' } }),
    )

    // Act & Assert
    expect(await useCase.execute('plan-a')).toMatchObject({
      ok: false,
      error: {
        code: 'INVALID_SCENARIO',
        issues: [{ path: 'workloads.chat.participationRates.Y1' }],
      },
    })
  })

  it('기준정보 릴리스가 없는 시나리오는 RELEASE_NOT_FOUND 결과를 반환한다', async () => {
    // Arrange
    const { useCase } = setup(syntheticScenario({ releaseId: 'retired-release' }))

    // Act & Assert
    expect(await useCase.execute('plan-a')).toMatchObject({
      ok: false,
      error: { code: 'RELEASE_NOT_FOUND' },
    })
  })

  it('없는 시나리오는 SCENARIO_NOT_FOUND 결과를 반환한다', async () => {
    // Arrange
    const { useCase } = setup(syntheticScenario())

    // Act & Assert
    expect(await useCase.execute('ghost')).toMatchObject({
      ok: false,
      error: { code: 'SCENARIO_NOT_FOUND' },
    })
  })
})
