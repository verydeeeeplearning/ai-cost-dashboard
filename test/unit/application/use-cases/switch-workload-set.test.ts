import { describe, expect, it } from 'vitest'
import { SwitchWorkloadSet } from '@/application/use-cases/switch-workload-set'
import {
  measuredCurve,
  syntheticScenario,
  taskScenario,
  twoSetRepository,
} from '../../../support/application'
import { hardwareScenario } from '../../../support/hardware-options'

const switcher = () => new SwitchWorkloadSet({ referenceData: twoSetRepository() })

describe('SwitchWorkloadSet', () => {
  it('업무 조건, 기간별 직원 수, 선택 조합, 기준안을 새 묶음의 기본값으로 바꾸고 단가 조건과 처리량은 유지한다', async () => {
    // Arrange
    const current = syntheticScenario({
      pricingCondition: 'on_demand',
      throughput: measuredCurve(),
      budget: { mode: 'total', currency: 'USD', total: '1000000' },
    })

    // Act
    const result = await switcher().execute(current, 'synthetic-tasks')

    // Assert: 예산은 기간 구성이 다른 묶음에 적용할 수 없으므로 뺀다.
    expect(result).toEqual({
      ok: true,
      value: taskScenario({ pricingCondition: 'on_demand', throughput: measuredCurve() }),
    })
  })

  it('표시 통화와 사용자 입력 환율은 업무와 관계없으므로 유지한다', async () => {
    // Act
    const result = await switcher().execute(
      syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1400' }),
      'synthetic-tasks',
    )

    // Assert
    expect(result).toEqual({
      ok: true,
      value: taskScenario({ displayCurrency: 'KRW', exchangeRate: '1400' }),
    })
  })

  it('실험 설정은 유지하고, 실험을 적용할 업무는 새 묶음에 있는 업무로 제한한다', async () => {
    // Act
    const result = await switcher().execute(
      syntheticScenario({
        experiments: {
          promptCaching: {
            enabled: true,
            workloadIds: ['chat', 'agent'],
            readShare: '0.5',
            writeShare: '0.1',
          },
          commitment: { enabled: true, pricingCondition: 'on_demand' },
        },
      }),
      'synthetic-tasks',
    )

    // Assert
    expect(result).toEqual({
      ok: true,
      value: taskScenario({
        experiments: {
          promptCaching: { enabled: true, workloadIds: [], readShare: '0.5', writeShare: '0.1' },
          commitment: { enabled: true, pricingCondition: 'on_demand' },
        },
      }),
    })
  })

  it('하드웨어 대안은 이전 묶음의 업무별 곡선이므로, 제거하고, 형식 3 시나리오로 바꾼다', async () => {
    // Act
    const result = await switcher().execute(hardwareScenario(), 'synthetic-tasks')

    // Assert
    expect(result).toEqual({ ok: true, value: taskScenario() })
  })

  it('원래 묶음으로 돌아가면 그 묶음의 기본값을 사용한다', async () => {
    // Act
    const result = await switcher().execute(
      taskScenario({ pricingCondition: 'on_demand' }),
      'synthetic-set',
    )

    // Assert
    expect(result).toEqual({
      ok: true,
      value: syntheticScenario({ pricingCondition: 'on_demand' }),
    })
  })

  it('없는 업무 묶음이면 WORKLOAD_SET_NOT_FOUND 결과를 반환한다', async () => {
    expect(await switcher().execute(syntheticScenario(), 'missing')).toMatchObject({
      ok: false,
      error: { code: 'WORKLOAD_SET_NOT_FOUND' },
    })
  })

  it('없는 릴리스이면 RELEASE_NOT_FOUND 결과를 반환한다', async () => {
    expect(
      await switcher().execute(syntheticScenario({ releaseId: 'missing' }), 'synthetic-tasks'),
    ).toMatchObject({ ok: false, error: { code: 'RELEASE_NOT_FOUND' } })
  })
})
