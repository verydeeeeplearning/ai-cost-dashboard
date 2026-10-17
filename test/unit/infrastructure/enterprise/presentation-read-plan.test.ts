import { describe, expect, it } from 'vitest'
import { assertPresentationReadPlan } from '@/infrastructure/enterprise/presentation-read-plan'
import type { PresentationReadPlan } from '@/application/enterprise/dtos/presentation-cases'
const org = '11111111-1111-4111-8111-111111111111',
  base = `/api/organizations/${org}/enterprise/`
const plan: PresentationReadPlan = {
  key: 'read',
  title: '조회',
  path: base + 'services?dataMode=demo',
  method: 'GET',
  view: 'records',
}
describe('화면 조회 참조의 범위', () => {
  it('다른 조직·외부 주소·경로 이탈·중복 모드·쓰기 명령을 거부한다', () => {
    expect(() => assertPresentationReadPlan(org, plan)).not.toThrow()
    for (const path of [
      'https://example.com/',
      base + '../../services?dataMode=demo',
      base + '%2e%2e/%2e%2e/services?dataMode=demo',
      base + 'services?dataMode=customer',
      base + 'services?dataMode=demo&dataMode=demo',
    ])
      expect(() => assertPresentationReadPlan(org, { ...plan, path })).toThrow()
    expect(() =>
      assertPresentationReadPlan(org, { ...plan, method: 'POST', body: { dataMode: 'demo' } }),
    ).toThrow()
    expect(() =>
      assertPresentationReadPlan(org, {
        ...plan,
        path: base + 'contract-transition-previews',
        method: 'POST',
        body: { dataMode: 'demo' },
      }),
    ).not.toThrow()
  })
})
