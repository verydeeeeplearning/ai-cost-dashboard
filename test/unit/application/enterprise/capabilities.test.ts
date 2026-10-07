import { describe, expect, it } from 'vitest'
import {
  assertEnterpriseWriterEnabled,
  enterpriseCapabilities,
} from '@/application/enterprise/capabilities'

describe('전사 기능별 저장 허용', () => {
  it('명시적으로 활성화하지 않은 직접 저장은 거부한다', () => {
    expect(() => assertEnterpriseWriterEnabled(enterpriseCapabilities(), 'services')).toThrow(
      'ENGINE_VERSION_UNAVAILABLE',
    )
  })
  it('서비스 저장 활성화가 평가와 투자 승인 저장까지 허용하지 않는다', () => {
    const capabilities = enterpriseCapabilities({ services: true })
    expect(() => assertEnterpriseWriterEnabled(capabilities, 'services')).not.toThrow()
    expect(() => assertEnterpriseWriterEnabled(capabilities, 'decision_evaluations')).toThrow(
      'ENGINE_VERSION_UNAVAILABLE',
    )
    expect(() => assertEnterpriseWriterEnabled(capabilities, 'portfolios')).toThrow(
      'ENGINE_VERSION_UNAVAILABLE',
    )
    expect(Object.isFrozen(capabilities)).toBe(true)
  })
})
