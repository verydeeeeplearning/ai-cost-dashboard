import { describe, expect, it } from 'vitest'
import { decisionNotificationsOf } from '@/presentation/view-models/decision-notifications'
import { decisionHomeFixture } from '../../../support/decision-home-screen'

describe('ACP 알림의 작업 범위와 고정 근거', () => {
  it('현재 조직의 작업을 같은 평가 링크로 연결하고 원천의 외부 주소를 쓰지 않습니다', () => {
    const home = decisionHomeFixture()
    const id = home.workItems.items[0]!.workItemId
    const link = home.caseLinks[id]!
    const items = decisionNotificationsOf(
      {
        ...home,
        caseLinks: { ...home.caseLinks, [id]: { ...link, href: 'https://outside.invalid/' } },
      },
      home.context,
    )
    expect(items).toHaveLength(2)
    expect(items[0]?.href).toBe(
      `/enterprise/${home.context.organizationId}/decision-cases/${link.caseId}/workspace?dataMode=demo&evaluationRunId=${link.evaluationRunId}`,
    )
    expect(items[0]?.reason).toBe(home.workItems.items[0]?.reason)
  })
  it('다른 조직·자료 모드의 응답을 현재 알림으로 표시하지 않습니다', () => {
    const home = decisionHomeFixture()
    expect(() => decisionNotificationsOf(home, { ...home.context, dataMode: 'customer' })).toThrow()
    expect(() =>
      decisionNotificationsOf(home, { ...home.context, organizationId: 'another-organization' }),
    ).toThrow()
  })
  it('해결·기각·해제한 항목과 아직 보류 중인 작업을 다시 알림으로 올리지 않습니다', () => {
    const home = decisionHomeFixture()
    const first = home.workItems.items[0]!
    const items = [
      { ...first, state: 'resolved' as const },
      { ...first, workItemId: 'dismissed', state: 'dismissed' as const },
      { ...first, workItemId: 'deferred', deferUntil: '2026-10-12T01:00:00Z' },
      {
        ...first,
        workItemId: 'cleared',
        occurrence: { ...first.occurrence!, status: 'cleared' as const },
      },
    ]
    expect(
      decisionNotificationsOf({ ...home, workItems: { ...home.workItems, items } }, home.context),
    ).toEqual([])
  })
})
