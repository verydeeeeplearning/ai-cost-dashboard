import { describe, expect, it } from 'vitest'
import { CreateDefaultScenario } from '@/application/use-cases/create-default-scenario'
import {
  FakeReferenceDataRepository,
  syntheticRelease,
  syntheticScenario,
  taskScenario,
  twoSetRepository,
} from '../../../support/application'

describe('CreateDefaultScenario', () => {
  it('기본 릴리스의 기본값으로 모든 입력을 채운 시나리오를 만든다', async () => {
    // Act
    const result = await new CreateDefaultScenario({
      referenceData: new FakeReferenceDataRepository(),
    }).execute()

    // Assert
    expect(result).toEqual({ ok: true, value: syntheticScenario() })
  })

  it('릴리스를 지정하면 그 릴리스의 기본값을 사용한다', async () => {
    // Arrange
    const base = syntheticRelease()
    const second = syntheticRelease({
      releaseId: 'second-release',
      defaults: { ...base.defaults, pricingCondition: 'on_demand' },
    })

    // Act
    const result = await new CreateDefaultScenario({
      referenceData: new FakeReferenceDataRepository(base, second),
    }).execute('second-release')

    // Assert
    expect(result).toMatchObject({
      ok: true,
      value: { releaseId: 'second-release', pricingCondition: 'on_demand' },
    })
  })

  it('없는 릴리스를 지정하면 RELEASE_NOT_FOUND 결과를 반환한다', async () => {
    // Act
    const result = await new CreateDefaultScenario({
      referenceData: new FakeReferenceDataRepository(),
    }).execute('missing')

    // Assert
    expect(result).toMatchObject({ ok: false, error: { code: 'RELEASE_NOT_FOUND' } })
  })
})

describe('CreateDefaultScenario 업무 묶음', () => {
  it('업무 묶음을 지정하지 않으면 릴리스의 첫 번째 업무 묶음을 사용한다', async () => {
    // Act
    const result = await new CreateDefaultScenario({ referenceData: twoSetRepository() }).execute()

    // Assert
    expect(result).toEqual({ ok: true, value: syntheticScenario() })
  })

  it('업무 묶음을 지정하면 그 묶음의 기간, 업무별 사용자 수, 기본 선택 조합을 사용한다', async () => {
    // Act
    const result = await new CreateDefaultScenario({ referenceData: twoSetRepository() }).execute(
      undefined,
      'synthetic-tasks',
    )

    // Assert
    expect(result).toEqual({ ok: true, value: taskScenario() })
  })

  it('없는 업무 묶음을 지정하면 WORKLOAD_SET_NOT_FOUND 결과를 반환한다', async () => {
    // Act
    const result = await new CreateDefaultScenario({ referenceData: twoSetRepository() }).execute(
      undefined,
      'missing',
    )

    // Assert
    expect(result).toMatchObject({ ok: false, error: { code: 'WORKLOAD_SET_NOT_FOUND' } })
  })
})
