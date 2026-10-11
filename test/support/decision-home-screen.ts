import type { DecisionHomeDto } from '@/application/enterprise/dtos/decision-home'
import type { DecisionHomeWorkItemDetail } from '@/infrastructure/api-client/decision-home-api-client'
export function decisionHomeFixture(): DecisionHomeDto {
  const id = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`
  const options = {
    users: [{ userId: id(9), displayName: '시연 검토자', roles: ['editor' as const] }],
    roles: ['enterprise-review', 'editor'],
  }
  const item = {
    workItemId: id(1),
    revisionId: id(11),
    generation: 1,
    state: 'open' as const,
    title: '청구 정정 확인',
    ownerRole: 'enterprise-review',
    assigneeUserId: null,
    assignmentStatus: 'role_unassigned' as const,
    dueAt: '2026-10-10T01:00:00Z',
    deferUntil: null,
    reason: '합성 시연의 검토 작업',
    serviceId: id(3),
    targetRevisionId: id(4),
    occurrence: {
      status: 'active' as const,
      occurrence: 1,
      match: 'matched' as const,
      severity: 'major' as const,
    },
    sources: [],
    sourcesVisibility: 'complete' as const,
    priority: { tier: 0, reasonCodes: ['OVERDUE'], impact: null },
    syntheticDependency: true,
    canManage: true,
  }
  return {
    format: 'ai-cost-dashboard/decision-home',
    context: {
      organizationId: id(20),
      dataMode: 'demo',
      checkedAt: '2026-10-11T01:00:00Z',
      timeZone: 'Asia/Seoul',
    },
    aggregateScope: 'authorized_work_items',
    workItems: {
      items: [
        item,
        {
          ...item,
          workItemId: id(2),
          revisionId: id(12),
          title: '품질 근거 확인',
          priority: { tier: 1, reasonCodes: ['POLICY_RISK'], impact: null },
        },
      ],
      nextCursor: null,
      asOf: '2026-10-11T01:00:00Z',
      fingerprint: 'a'.repeat(64),
      assigneeOptions: options,
      summary: { scope: 'authorized_work_items', all: 2, mine: 0, unassigned: 2, overdue: 1 },
      coverage: { scope: 'authorized_work_items', complete: false, maximumScanned: 500 },
    },
    caseLinks: {
      [id(1)]: {
        name: '상담 지원 구성 검토',
        purpose: '합성 자료의 비용과 품질 근거를 검토합니다.',
        caseId: id(30),
        evaluationRunId: id(31),
        period: {
          start: '2026-09-01T00:00:00+09:00',
          end: '2026-10-01T00:00:00+09:00',
          timeZone: 'Asia/Seoul',
        },
        href: `/enterprise/${id(20)}/decision-cases/${id(30)}/workspace?dataMode=demo&evaluationRunId=${id(31)}`,
      },
    },
    trend: { status: 'unavailable', reason: 'NO_AUTHORIZED_LINKED_GRAPH' },
  }
}
export function decisionHomeDetail(home: DecisionHomeDto): DecisionHomeWorkItemDetail {
  return { item: home.workItems.items[0]!, assigneeOptions: home.workItems.assigneeOptions }
}
