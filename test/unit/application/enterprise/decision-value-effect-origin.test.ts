import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { decisionValueEffectOrigin } from '@/application/enterprise/decision-value-effect-origin'
const scope = { organizationId: '00000000-0000-4000-8000-000000000001', dataMode: 'demo' as const },
  hasher = { sha256Hex: async (x: string) => createHash('sha256').update(x).digest('hex') }
describe('고정 원천 사건으로 보존한 가치 효과 정체성', () => {
  it('원장·dataset 재생성이나 가치 종류 변경으로 같은 사건의 효과 키를 바꾸지 않습니다', async () => {
    const a = await decisionValueEffectOrigin(
      scope,
      ['event-one', 'event-two'],
      'cash_saving',
      hasher,
    )
    const b = await decisionValueEffectOrigin(
      scope,
      ['event-two', 'event-one', 'event-one'],
      'potential_labor',
      hasher,
    )
    expect(a.sourceEntityId).toBe(b.sourceEntityId)
    expect(a.economicEventId).toBe(b.economicEventId)
    expect(a.kind).not.toBe(b.kind)
  })
  it('빈 사건과 다른 조직·모드의 효과를 같은 키로 사용하지 않습니다', async () => {
    await expect(decisionValueEffectOrigin(scope, [], 'cash_saving', hasher)).rejects.toThrow()
    const a = await decisionValueEffectOrigin(scope, ['event-one'], 'cash_saving', hasher),
      b = await decisionValueEffectOrigin(
        { ...scope, dataMode: 'customer' },
        ['event-one'],
        'cash_saving',
        hasher,
      )
    expect(a.sourceEntityId).not.toBe(b.sourceEntityId)
  })
})
