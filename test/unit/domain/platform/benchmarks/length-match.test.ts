import { describe, expect, it } from 'vitest'
import {
  matchScenarioLength,
  type BenchmarkScenario,
} from '@/domain/platform/benchmarks/length-match'
import { d } from '../../../../support/values'

const SCENARIOS: readonly BenchmarkScenario[] = [
  { id: '1k/1k', benchmarkType: 'fixed', isl: 1024, osl: 1024, active: false },
  { id: '1k/8k', benchmarkType: 'fixed', isl: 1024, osl: 8192, active: false },
  { id: '8k/1k', benchmarkType: 'fixed', isl: 8192, osl: 1024, active: true },
  { id: 'agentx', benchmarkType: 'agentx', isl: null, osl: null, active: true },
]

const match = (input: string, output: string, scenarios = SCENARIOS) =>
  matchScenarioLength({ inputTokens: d(input), outputTokens: d(output) }, scenarios)

describe('matchScenarioLength', () => {
  it.each([
    ['800', '1200', '1k/1k'],
    ['4000', '800', '8k/1k'],
    ['20000', '5000', '8k/1k'],
    ['75000', '25000', '8k/1k'],
  ])(
    '요청당 입력 %s·출력 %s토큰은 로그 거리가 가장 짧은 %s 시나리오를 선택한다',
    (input, output, id) => {
      // Act
      const result = match(input, output)

      // Assert
      expect(result?.scenario.id).toBe(id)
      expect(result?.approximated).toBe(true)
    },
  )

  it('측정 길이와 업무 길이, 로그 거리를 결과에 기록한다', () => {
    // Act: √(ln(800/1024)² + ln(1200/1024)²) ≈ 0.2934
    const result = match('800', '1200')

    // Assert
    expect(result).toMatchObject({
      workload: { inputTokens: '800', outputTokens: '1200' },
      measured: { isl: 1024, osl: 1024 },
    })
    expect(result?.distance).toBeCloseTo(0.2934, 4)
  })

  it('업무 길이와 측정 길이가 같으면, 근사값이 아니다', () => {
    // Act
    const result = match('8192', '1024')

    // Assert
    expect(result).toMatchObject({ approximated: false, distance: 0 })
    expect(result?.scenario.id).toBe('8k/1k')
  })

  it('AgentX 시나리오는 길이가 없으므로, 자동으로 선택하지 않고, 고정 길이 시나리오가 없으면, 결과가 없다', () => {
    // Act
    const agentOnly = match(
      '8192',
      '1024',
      SCENARIOS.filter(({ id }) => id === 'agentx'),
    )

    // Assert
    expect(agentOnly).toBeUndefined()
  })

  it('거리가 소수 12자리 안에서 같으면, 활성 시나리오를 우선한다', () => {
    // Arrange: 입력 2,896토큰은 1k와 8k의 기하 평균에 가까워 시나리오 2개의 거리가 같다.
    const scenarios: readonly BenchmarkScenario[] = [
      { id: 'short', benchmarkType: 'fixed', isl: 1024, osl: 1024, active: false },
      { id: 'long', benchmarkType: 'fixed', isl: 8192, osl: 1024, active: true },
    ]

    // Act
    const result = matchScenarioLength(
      { inputTokens: d(String(Math.sqrt(1024 * 8192))), outputTokens: d('1024') },
      scenarios,
    )

    // Assert
    expect(result?.scenario.id).toBe('long')
  })
})
