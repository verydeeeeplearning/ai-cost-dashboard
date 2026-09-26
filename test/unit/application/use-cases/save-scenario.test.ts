import { describe, expect, it } from 'vitest'
import { SaveScenario } from '@/application/use-cases/save-scenario'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  FakeScenarioRepository,
  FixedClock,
  SequenceIdGenerator,
  syntheticScenario,
  withParticipation,
} from '../../../support/application'

function setup(times?: readonly string[]) {
  const scenarios = new FakeScenarioRepository()
  const useCase = new SaveScenario({
    referenceData: new FakeReferenceDataRepository(),
    hasher: new FakeHasher(),
    scenarios,
    clock: new FixedClock(times),
    ids: new SequenceIdGenerator(),
  })
  return { scenarios, useCase }
}

describe('SaveScenario', () => {
  it('이름의 앞뒤 공백을 지우고, 새 ID와 저장 시각으로 시나리오를 저장한다', async () => {
    // Arrange
    const { scenarios, useCase } = setup()
    const scenario = syntheticScenario()

    // Act
    const result = await useCase.execute({ name: '  예산 검토안  ', scenario })

    // Assert
    expect(result).toEqual({
      ok: true,
      value: {
        id: 'scenario-1',
        name: '예산 검토안',
        savedAt: '2026-09-26T09:00:00.000Z',
        replaced: false,
      },
    })
    expect(scenarios.entries.get('scenario-1')).toEqual({
      id: 'scenario-1',
      name: '예산 검토안',
      savedAt: '2026-09-26T09:00:00.000Z',
      scenario,
    })
  })

  it.each<[string, string, string]>([
    ['빈 이름', '   ', 'REQUIRED'],
    ['101자 이름', '가'.repeat(101), 'TOO_LONG'],
  ])('%s은 저장하지 않고 이름 항목의 입력 오류를 반환한다', async (_label, name, code) => {
    // Arrange
    const { scenarios, useCase } = setup()

    // Act
    const result = await useCase.execute({ name, scenario: syntheticScenario() })

    // Assert
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SCENARIO', issues: [{ path: 'name', code }] },
    })
    expect(scenarios.entries.size).toBe(0)
  })

  it('계산 규칙을 벗어난 시나리오는 저장하지 않고 입력 항목별 오류를 반환한다', async () => {
    // Arrange
    const { scenarios, useCase } = setup()
    const scenario = withParticipation(syntheticScenario(), { chat: { Y1: '1.5', Y2: '0.5' } })

    // Act
    const result = await useCase.execute({ name: '잘못된 입력', scenario })

    // Assert
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'INVALID_SCENARIO',
        issues: [{ path: 'workloads.chat.participationRates.Y1' }],
      },
    })
    expect(scenarios.entries.size).toBe(0)
  })

  it('같은 이름이 있으면 덮어쓰기를 고르기 전에는 저장하지 않고 SCENARIO_NAME_TAKEN 결과를 반환한다', async () => {
    // Arrange
    const { scenarios, useCase } = setup(['2026-09-26T09:00:00.000Z', '2026-09-26T10:00:00.000Z'])
    await useCase.execute({ name: '예산 검토안', scenario: syntheticScenario() })

    // Act
    const result = await useCase.execute({
      name: '예산 검토안',
      scenario: syntheticScenario({ pricingCondition: 'on_demand' }),
    })

    // Assert
    expect(result).toMatchObject({ ok: false, error: { code: 'SCENARIO_NAME_TAKEN' } })
    expect(scenarios.entries.get('scenario-1')?.scenario.pricingCondition).toBe('reserved_1_year')
  })

  it('덮어쓰기를 고르면 같은 이름의 시나리오를 같은 ID로 바꾸고 저장 시각을 갱신한다', async () => {
    // Arrange
    const { scenarios, useCase } = setup(['2026-09-26T09:00:00.000Z', '2026-09-26T10:00:00.000Z'])
    await useCase.execute({ name: '예산 검토안', scenario: syntheticScenario() })

    // Act
    const result = await useCase.execute({
      name: '예산 검토안',
      scenario: syntheticScenario({ pricingCondition: 'on_demand' }),
      overwrite: true,
    })

    // Assert
    expect(result).toEqual({
      ok: true,
      value: {
        id: 'scenario-1',
        name: '예산 검토안',
        savedAt: '2026-09-26T10:00:00.000Z',
        replaced: true,
      },
    })
    expect(scenarios.entries.size).toBe(1)
    expect(scenarios.entries.get('scenario-1')?.scenario.pricingCondition).toBe('on_demand')
  })

  it('앞뒤 공백을 지운 뒤 100자인 이름은 저장한다', async () => {
    // Arrange
    const { scenarios, useCase } = setup()
    const name = '가'.repeat(100)

    // Act
    const result = await useCase.execute({ name: ` ${name} `, scenario: syntheticScenario() })

    // Assert
    expect(result).toMatchObject({ ok: true, value: { name } })
    expect(scenarios.entries.get('scenario-1')?.name).toBe(name)
  })

  it('앞뒤 공백만 다른 이름도 같은 이름으로 보고 SCENARIO_NAME_TAKEN 결과를 반환한다', async () => {
    // Arrange
    const { scenarios, useCase } = setup()
    await useCase.execute({ name: '예산 검토안', scenario: syntheticScenario() })

    // Act
    const result = await useCase.execute({ name: '  예산 검토안 ', scenario: syntheticScenario() })

    // Assert
    expect(result).toMatchObject({ ok: false, error: { code: 'SCENARIO_NAME_TAKEN' } })
    expect(scenarios.entries.size).toBe(1)
  })

  it('덮어쓰기를 골랐지만 같은 이름의 시나리오가 없으면(다른 곳에서 삭제) 새 ID로 저장하고 바꾸지 않았음을 알린다', async () => {
    // Arrange
    const { scenarios, useCase } = setup()

    // Act
    const result = await useCase.execute({
      name: '예산 검토안',
      scenario: syntheticScenario(),
      overwrite: true,
    })

    // Assert
    expect(result).toMatchObject({ ok: true, value: { id: 'scenario-1', replaced: false } })
    expect(scenarios.entries.size).toBe(1)
  })

  it('저장소를 사용할 수 없으면 STORAGE_UNAVAILABLE 결과를 반환한다', async () => {
    // Arrange
    const { scenarios, useCase } = setup()
    scenarios.unavailable = true

    // Act & Assert
    expect(
      await useCase.execute({ name: '예산 검토안', scenario: syntheticScenario() }),
    ).toMatchObject({ ok: false, error: { code: 'STORAGE_UNAVAILABLE' } })
  })
})
