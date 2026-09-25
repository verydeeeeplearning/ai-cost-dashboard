import { describe, expect, it } from 'vitest'
import { createApiOption, createGpuOption } from '@/domain/entities/deployment-option'
import { createWorkload } from '@/domain/entities/workload'
import { evaluateEligibility } from '@/domain/policies/eligibility'
import { apiOptionProps, gpuOptionProps, workloadProps } from '../../../support/builders'

describe('evaluateEligibility', () => {
  it('Flagship 업무에 Balanced 자체 운영 대안을 선택하면 TIER_INSUFFICIENT로 차단한다', () => {
    // Arrange
    const workload = createWorkload(workloadProps({ id: 'agentic', requiredTier: 'flagship' }))
    const option = createGpuOption(gpuOptionProps({ qualityTier: 'balanced' }))

    // Act
    const eligibility = evaluateEligibility(workload, option)

    // Assert
    expect(eligibility).toEqual({
      eligible: false,
      violations: [{ code: 'TIER_INSUFFICIENT', required: 'flagship', offered: 'balanced' }],
    })
  })

  it('자체 관리 환경이 필요한 업무에 외부 API 대안을 선택하면 DATA_CONSTRAINT로 차단한다', () => {
    // Arrange
    const workload = createWorkload(workloadProps({ dataRequirement: 'self_managed_only' }))
    const option = createApiOption(apiOptionProps())

    // Act
    const eligibility = evaluateEligibility(workload, option)

    // Assert
    expect(eligibility).toEqual({
      eligible: false,
      violations: [
        { code: 'DATA_CONSTRAINT', required: 'self_managed', offered: 'provider_managed' },
      ],
    })
  })

  it('여러 조건을 위반하면 사유를 모두 반환한다', () => {
    // Arrange
    const workload = createWorkload(
      workloadProps({ requiredTier: 'flagship', dataRequirement: 'self_managed_only' }),
    )
    const option = createApiOption(apiOptionProps({ qualityTier: 'balanced' }))

    // Act
    const eligibility = evaluateEligibility(workload, option)

    // Assert
    expect(eligibility.eligible).toBe(false)
    if (eligibility.eligible) return
    expect(eligibility.violations.map((violation) => violation.code)).toEqual([
      'TIER_INSUFFICIENT',
      'DATA_CONSTRAINT',
    ])
  })

  it('조건을 충족하면 선택할 수 있다', () => {
    // Arrange
    const workload = createWorkload(workloadProps({ requiredTier: 'basic' }))

    // Act & Assert
    expect(evaluateEligibility(workload, createApiOption(apiOptionProps()))).toEqual({
      eligible: true,
    })
  })

  it('요구 등급보다 높은 등급의 대안도 선택할 수 있다', () => {
    // Arrange
    const workload = createWorkload(workloadProps({ requiredTier: 'balanced' }))
    const option = createApiOption(apiOptionProps({ qualityTier: 'flagship' }))

    // Act & Assert
    expect(evaluateEligibility(workload, option).eligible).toBe(true)
  })

  it('자체 관리 환경 요구 조건은 자체 관리 GPU 대안이 충족한다', () => {
    // Arrange
    const workload = createWorkload(workloadProps({ dataRequirement: 'self_managed_only' }))

    // Act & Assert
    expect(evaluateEligibility(workload, createGpuOption(gpuOptionProps())).eligible).toBe(true)
  })
})
