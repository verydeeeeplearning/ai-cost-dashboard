import { expect, it } from 'vitest'
import {
  presentationCapacityReadPlan,
  assertPresentationReadPlan,
} from '@/infrastructure/enterprise/presentation-read-plan'
import type { PresentationCaseBinding } from '@/application/enterprise/dtos/presentation-cases'
const org = '11111111-1111-4111-8111-111111111111',
  base = '/api/organizations/' + org + '/enterprise/'
const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const binding = {
  catalogKey: 'CS-D05',
  serviceId: id(3),
  period: {
    start: '2026-10-01T00:00:00+09:00',
    end: '2027-01-01T00:00:00+09:00',
    timeZone: 'Asia/Seoul',
  },
  target: { kind: 'resource', entityId: id(1), revisionId: id(2) },
  reads: [1, 2, 3, 4].map((n) => ({
    key: 'usage-' + (n - 1),
    path: base + 'resource-usage-revisions/' + id(n + 10) + '?dataMode=demo',
    method: 'GET',
    view: 'records',
    title: '관측 사용량',
  })),
} as PresentationCaseBinding
it('동일 조직의 고정 사용 개정 네 개를 기존 순수 자원 합산 API에 전달합니다', () => {
  const plan = presentationCapacityReadPlan(org, binding)!
  expect(plan.path).toBe(base + 'resource-usage-summaries')
  expect(plan.body).toEqual({
    dataMode: 'demo',
    poolRevisionId: id(2),
    usageRevisionIds: [11, 12, 13, 14].map(id),
  })
  expect(() => assertPresentationReadPlan(org, plan)).not.toThrow()
})
it('타 조직·누락·중복 사용 참조로 불완전한 용량 요약을 만들지 않습니다', () => {
  expect(() =>
    presentationCapacityReadPlan(org, { ...binding, reads: binding.reads!.slice(1) }),
  ).toThrow()
  expect(() =>
    presentationCapacityReadPlan(org, {
      ...binding,
      reads: [binding.reads![0]!, ...binding.reads!.slice(0, 3)],
    }),
  ).toThrow()
  expect(() =>
    presentationCapacityReadPlan(org, {
      ...binding,
      reads: binding.reads!.map((r) => ({ ...r, path: r.path.replace(org, id(99)) })),
    }),
  ).toThrow()
})
it('다른 사례의 조회 계획을 늘리지 않고 자원이 아닌 대상은 거부합니다', () => {
  expect(presentationCapacityReadPlan(org, { ...binding, catalogKey: 'CS-D01' })).toBeNull()
  expect(() =>
    presentationCapacityReadPlan(org, {
      ...binding,
      target: { ...binding.target, kind: 'service' },
    }),
  ).toThrow()
})
