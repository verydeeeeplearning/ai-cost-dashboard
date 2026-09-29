import { describe, expect, it } from 'vitest'
import { MAX_HARDWARE_OPTIONS } from '@/application/dtos/scenario-input'
import { screenQuery } from '@/app/app-services'
import { hardwareOptionInput, hardwareScenario } from '../../../support/hardware-options'
import { platformProjectViews } from '../../../support/platform-project-views'

describe('screenQuery 화면 이동 주소', () => {
  it('저장한 개정본을 열었으면, 시나리오 상태 대신 개정본 ID와 보기 방식을 기록한다', async () => {
    // Arrange
    const f = await platformProjectViews()

    // Act
    const query = screenQuery({
      status: 'ready',
      scenario: f.revision.input,
      savedRevision: f.revision,
      viewMode: 'review',
    })

    // Assert
    expect(Object.fromEntries(new URLSearchParams(query))).toEqual({
      rev: f.revision.id,
      viewMode: 'review',
    })
  })

  it('저장한 개정본이 없으면, 시나리오 상태를 기록하고, 공유 문자열로 만들 수 없는 시나리오는 빈 문자열이다', async () => {
    // Arrange: 하드웨어 대안이 한도(20개)를 넘는 시나리오는 공유 입력 스키마를 통과하지 못한다.
    const f = await platformProjectViews()
    const tooMany = hardwareScenario(
      Array.from({ length: MAX_HARDWARE_OPTIONS + 1 }, (_, index) =>
        hardwareOptionInput({ optionId: `hw-b200-${index + 1}` }),
      ),
    )

    // Act
    const query = new URLSearchParams(screenQuery({ status: 'ready', scenario: f.revision.input }))

    // Assert
    expect([...query.keys()]).toEqual(['s'])
    expect(screenQuery({ status: 'ready', scenario: tooMany })).toBe('')
  })
})
