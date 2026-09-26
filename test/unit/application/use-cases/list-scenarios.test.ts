import { describe, expect, it } from 'vitest'
import { ListScenarios } from '@/application/use-cases/list-scenarios'
import { FakeScenarioRepository, syntheticScenario } from '../../../support/application'

describe('ListScenarios', () => {
  it('저장한 시나리오를 최근에 저장한 순서로 반환하고, 손상된 저장 항목의 개수를 함께 반환한다', async () => {
    // Arrange
    const scenarios = new FakeScenarioRepository()
    for (const [id, savedAt] of [
      ['old', '2026-09-24T10:00:00.000Z'],
      ['new', '2026-09-25T10:00:00.000Z'],
    ] as const) {
      scenarios.entries.set(id, {
        id,
        name: `시나리오 ${id}`,
        savedAt,
        scenario: syntheticScenario(),
      })
    }
    scenarios.corruptCount = 2

    // Act
    const result = await new ListScenarios({ scenarios }).execute()

    // Assert
    expect(result).toEqual({
      ok: true,
      value: {
        entries: [
          { id: 'new', name: '시나리오 new', savedAt: '2026-09-25T10:00:00.000Z' },
          { id: 'old', name: '시나리오 old', savedAt: '2026-09-24T10:00:00.000Z' },
        ],
        corruptCount: 2,
      },
    })
  })

  it('저장소를 사용할 수 없으면 STORAGE_UNAVAILABLE 결과를 반환한다', async () => {
    // Arrange
    const scenarios = new FakeScenarioRepository()
    scenarios.unavailable = true

    // Act & Assert
    expect(await new ListScenarios({ scenarios }).execute()).toMatchObject({
      ok: false,
      error: { code: 'STORAGE_UNAVAILABLE' },
    })
  })
})
