import { describe, expect, it } from 'vitest'
import { classifyCandidates } from '@/application/platform/use-cases/publication/classify-candidates'

describe('기존 측정을 보존하는 성능 자료의 자동 발행', () => {
  it('기존 9개 곡선을 유지한 새 곡선 1개는 자동 후보로 분류한다', () => {
    const validation = {
      rulesVersion: 'test/1',
      issues: [],
      items: [],
      counts: { added: 0, changed: 0, removed: 0, unchanged: 0 },
    }
    const throughputItems = Array.from({ length: 10 }, (_, i) => ({
      logicalKey: `curve-${i}`,
      action: i === 9 ? ('added' as const) : ('unchanged' as const),
      before: i === 9 ? null : { points: 2, maxInteractivity: '10' },
      after: { points: 2, maxInteractivity: '10' },
    }))
    expect(
      classifyCandidates({ base: [], changes: [], validation, throughputItems }).automatic,
    ).toBe(true)
  })
  it('기존 측정 수정은 강화 검토로 분류한다', () => {
    const result = classifyCandidates({
      base: [],
      changes: [],
      validation: {
        rulesVersion: 'test/1',
        issues: [],
        items: [],
        counts: { added: 0, changed: 0, removed: 0, unchanged: 0 },
      },
      throughputItems: [
        {
          logicalKey: 'curve',
          action: 'changed',
          before: { points: 2, maxInteractivity: '10' },
          after: { points: 2, maxInteractivity: '12' },
        },
      ],
    })
    expect(result.items[0]?.grade).toBe('C')
    expect(result.automatic).toBe(false)
  })
})
