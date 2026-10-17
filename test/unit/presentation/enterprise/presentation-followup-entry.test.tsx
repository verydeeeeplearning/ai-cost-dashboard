import { describe, expect, it } from 'vitest'
import { presentationEditorHref } from '@/app/enterprise/presentation/case-editor'
import type { PresentationHubDetail } from '@/application/enterprise/dtos/presentation-hub'

describe('후속 검토와 적법 자료 교체의 입력 진입', () => {
  for (const key of ['CS-J05', 'CS-J06'])
    it(`${key}에서 기존 안건 입력 편집으로 이어집니다`, () => {
      const detail: PresentationHubDetail = {
        item: {
          key,
          family: 'J',
          title: '후속 검토',
          serviceName: '업무',
          departmentKey: 'IT',
          departmentName: 'IT플랫폼',
          conditionSummary: '입력 보완 후 새 평가를 검토합니다.',
          period: {
            start: '2026-10-01T00:00:00+09:00',
            end: '2027-01-01T00:00:00+09:00',
            timeZone: 'Asia/Seoul',
          },
          state: 'draft',
          href: '/enterprise/presentation?presentationCase=' + key,
        },
        sections: [],
      }
      expect(presentationEditorHref(detail)).toContain('edit=1')
    })
})
