import { describe, expect, it } from 'vitest'
import { DeleteScenario } from '@/application/use-cases/delete-scenario'
import { FakeScenarioRepository, syntheticScenario } from '../../../support/application'

describe('DeleteScenario', () => {
  it('저장한 시나리오를 삭제한다', async () => {
    // Arrange
    const scenarios = new FakeScenarioRepository()
    scenarios.entries.set('plan-a', {
      id: 'plan-a',
      name: '예산 검토안',
      savedAt: '2026-09-26T09:00:00.000Z',
      scenario: syntheticScenario(),
    })

    // Act
    const result = await new DeleteScenario({ scenarios }).execute('plan-a')

    // Assert
    expect(result).toEqual({ ok: true, value: { id: 'plan-a' } })
    expect(scenarios.entries.size).toBe(0)
  })

  it('없는 시나리오는 SCENARIO_NOT_FOUND 결과를 반환한다', async () => {
    // Act & Assert
    expect(
      await new DeleteScenario({ scenarios: new FakeScenarioRepository() }).execute('ghost'),
    ).toMatchObject({ ok: false, error: { code: 'SCENARIO_NOT_FOUND' } })
  })
})
