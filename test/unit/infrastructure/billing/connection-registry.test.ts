import { describe, expect, it } from 'vitest'
import { EnvBillingConnectionRegistry } from '@/infrastructure/billing/connection-registry'

const ORG = '00000000-0000-4000-8000-000000000201'
const OTHER = '00000000-0000-4000-8000-000000000202'
const entry = (overrides: Record<string, unknown> = {}) => ({
  alias: 'acme-openai',
  organizationId: ORG,
  provider: 'openai',
  externalAccountId: 'org-acme',
  credentialEnv: 'BILLING_OPENAI_ACME',
  allowedDimensions: ['project_id', 'line_item'],
  ...overrides,
})
const registry = (entries: unknown, env: Record<string, string | undefined> = {}) =>
  new EnvBillingConnectionRegistry({
    BILLING_CONNECTION_REGISTRY: JSON.stringify(entries),
    BILLING_OPENAI_ACME: 'sk-admin-secret-value',
    ...env,
  })

describe('청구 연결의 서버 등록부(2C 7-5, Test 7.13)', () => {
  it('등록한 alias의 조직·공급업체·계정·허용 차원을 반환하고, 키 원문과 환경 변수 이름은 반환하지 않는다', () => {
    // Act
    const found = registry([entry()]).find('acme-openai')

    // Assert
    expect(found).toEqual({
      alias: 'acme-openai',
      organizationId: ORG,
      provider: 'openai',
      externalAccountId: 'org-acme',
      allowedDimensions: ['project_id', 'line_item'],
      credentialConfigured: true,
    })
    expect(JSON.stringify(found)).not.toContain('sk-admin-secret-value')
    expect(JSON.stringify(found)).not.toContain('BILLING_OPENAI_ACME')
  })

  it('키 환경 변수는 BILLING_ 접두어만 참조하므로, DB 주소나 Clerk 키 같은 임의 환경 변수를 등록할 수 없다', () => {
    // Act
    const arbitrary = registry([entry({ credentialEnv: 'DATABASE_URL' })], {
      DATABASE_URL: 'postgres://secret',
    })

    // Assert
    expect(arbitrary.find('acme-openai')).toBeNull()
    expect(arbitrary.credential('acme-openai')).toBeNull()
  })

  it('키가 설정되지 않은 alias는 credentialConfigured가 false이고, 키를 서버 어댑터에만 제공한다', () => {
    // Act
    const missing = registry([entry()], { BILLING_OPENAI_ACME: undefined })
    const configured = registry([entry()])

    // Assert
    expect(missing.find('acme-openai')?.credentialConfigured).toBe(false)
    expect(missing.credential('acme-openai')).toBeNull()
    expect(configured.credential('acme-openai')).toBe('sk-admin-secret-value')
  })

  it('형식이 틀린 등록부, 지원하지 않는 공급업체, 중복 alias는 등록하지 않는다', () => {
    // Act and Assert
    expect(
      new EnvBillingConnectionRegistry({ BILLING_CONNECTION_REGISTRY: '{not json' }).find(
        'acme-openai',
      ),
    ).toBeNull()
    expect(registry([entry({ provider: 'aws' })]).find('acme-openai')).toBeNull()
    expect(registry([entry({ organizationId: 'not-uuid' })]).find('acme-openai')).toBeNull()
    expect(registry([entry(), entry({ organizationId: OTHER })]).find('acme-openai')).toBeNull()
    expect(new EnvBillingConnectionRegistry({}).find('acme-openai')).toBeNull()
  })

  it('미리보기 배포에서는 실제 수집을 허용하지 않는다', () => {
    // Act and Assert
    expect(registry([entry()], { VERCEL_ENV: 'preview' }).liveSyncAllowed()).toBe(false)
    expect(registry([entry()], { VERCEL_ENV: 'production' }).liveSyncAllowed()).toBe(true)
    expect(registry([entry()]).liveSyncAllowed()).toBe(true)
  })
})
