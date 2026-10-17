import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { DecisionHomeDto } from '@/application/enterprise/dtos/decision-home'
import type { AcpNotification } from '@/presentation/components/acp-header-tools'

export function decisionNotificationsOf(
  home: DecisionHomeDto,
  scope: EnterpriseScopeDto,
): readonly AcpNotification[] {
  if (
    home.format !== 'ai-cost-dashboard/decision-home' ||
    home.context.organizationId !== scope.organizationId ||
    home.context.dataMode !== scope.dataMode ||
    home.aggregateScope !== 'authorized_work_items' ||
    home.workItems.coverage.scope !== 'authorized_work_items' ||
    !Array.isArray(home.workItems.items) ||
    !Number.isFinite(Date.parse(home.workItems.asOf))
  )
    throw new Error('알림 자료의 조직·자료 모드·조회 범위를 확인하지 못했습니다.')

  const base = `/enterprise/${encodeURIComponent(scope.organizationId)}`
  return home.workItems.items
    .filter(
      (item) =>
        !['resolved', 'dismissed'].includes(item.state) &&
        item.occurrence?.status !== 'cleared' &&
        !(item.deferUntil && Date.parse(item.deferUntil) > Date.parse(home.workItems.asOf)),
    )
    .map((item) => {
      const link =
        item.sourcesVisibility === 'complete' ? home.caseLinks[item.workItemId] : undefined
      const query = new URLSearchParams({ dataMode: scope.dataMode })
      if (link) query.set('evaluationRunId', link.evaluationRunId)
      return {
        id: `${item.workItemId}:${item.revisionId}`,
        title: item.title,
        reason: item.reason,
        ...(item.dueAt ? { dueAt: item.dueAt } : {}),
        href: link
          ? `${base}/decision-cases/${encodeURIComponent(link.caseId)}/workspace?${query}`
          : `${base}/decision-home?${query}`,
        actionLabel: link ? '같은 평가의 안건 검토' : '결정 현황에서 확인',
      }
    })
}
