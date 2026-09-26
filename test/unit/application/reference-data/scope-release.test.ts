import { describe, expect, it } from 'vitest'
import { scopeRelease } from '@/application/reference-data/scope-release'
import {
  SYNTHETIC_SET,
  syntheticRelease,
  TASK_SET,
  taskSetRelease,
  toReferenceReleases,
} from '../../../support/application'

/** 합성 전사 계획과 합성 업무 단위 견적을 모두 포함한 릴리스다. */
function twoSetRelease() {
  const [release] = toReferenceReleases([
    syntheticRelease({ workloadSets: [SYNTHETIC_SET, TASK_SET] }),
    taskSetRelease(),
  ])
  if (release === undefined) throw new Error('릴리스가 없다')
  return release
}

describe('scopeRelease', () => {
  it('업무 묶음의 기간, 업무, 기본 선택 조합, 기준안을 적용한다', () => {
    // Act
    const scoped = scopeRelease(twoSetRelease(), 'synthetic-tasks')

    // Assert
    expect(scoped?.workloadSet).toEqual(TASK_SET)
    expect(scoped?.periods.map(({ periodId }) => periodId)).toEqual(['annual'])
    expect(scoped?.workloads.map(({ id }) => id)).toEqual(['draft', 'coding'])
    expect(scoped?.defaults.selection).toEqual({ draft: 'api-basic', coding: 'api-flagship' })
    expect(scoped?.defaults.baselineSelection).toEqual({
      draft: 'api-flagship',
      coding: 'api-flagship',
    })
  })

  it('릴리스 공통 값(대안, GPU 산정 규칙, 단가 조건, 전환 지점 기본값)은 묶음과 관계없이 같다', () => {
    // Arrange
    const release = twoSetRelease()

    // Act
    const enterprise = scopeRelease(release, 'synthetic-set')
    const tasks = scopeRelease(release, 'synthetic-tasks')

    // Assert
    expect(tasks?.options).toBe(enterprise?.options)
    expect(tasks?.gpuSizing).toBe(enterprise?.gpuSizing)
    expect(tasks?.defaults.pricingCondition).toBe(enterprise?.defaults.pricingCondition)
    expect(tasks?.defaults.crossover).toBe(enterprise?.defaults.crossover)
    expect(tasks?.releaseId).toBe('synthetic-release')
  })

  it('릴리스의 모든 업무 묶음 요약을 순서대로 제공한다', () => {
    // Act
    const scoped = scopeRelease(twoSetRelease(), 'synthetic-tasks')

    // Assert
    expect(scoped?.workloadSets).toEqual([SYNTHETIC_SET, TASK_SET])
  })

  it('민감도 범위는 업무 묶음에 적용하는 범위만 포함한다', () => {
    // Arrange
    const release = twoSetRelease()

    // Act
    const enterprise = scopeRelease(release, 'synthetic-set')
    const tasks = scopeRelease(release, 'synthetic-tasks')

    // Assert
    expect(enterprise?.assumptionRanges.map(({ assumptionId }) => assumptionId)).toEqual([
      'gpu-throughput',
      'employee-growth',
    ])
    expect(tasks?.assumptionRanges.map(({ assumptionId }) => assumptionId)).toEqual([
      'gpu-throughput',
      'task-users',
    ])
    expect(tasks?.assumptionRanges[0]).not.toHaveProperty('workloadSetIds')
  })

  it('릴리스에 없는 업무 묶음이면 값이 없다', () => {
    expect(scopeRelease(twoSetRelease(), 'missing')).toBeUndefined()
  })
})
