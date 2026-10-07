import type { OverviewScreenDto, ServiceScreenDto } from '../dtos/demo-screens'
import type { EnterpriseScreenContextDto } from '../dtos/screen-context'
import type { BusinessServiceViewDto } from '../dtos/services'
import type { DecisionCaseViewDto } from '../dtos/decisions'

export function customerScreenContext(
  title: string,
  periodLabel: string,
): EnterpriseScreenContextDto {
  return {
    title,
    periodLabel,
    dataMode: 'customer',
    actions: { freeze: { reason: '검토할 안건에서 입력을 확인한 뒤 고정합니다.' } },
  }
}
export function customerOverviewScreen(
  organizationId: string,
  services: readonly BusinessServiceViewDto[],
  cases: readonly DecisionCaseViewDto[],
): OverviewScreenDto {
  const root = `/enterprise/${organizationId}`
  const items: OverviewScreenDto['items'] = [
    ...services.map((item) => ({
      id: item.service.id,
      name: item.revision.name,
      kind: 'service' as const,
      status: { active: '운영 중', proposed: '업무 검토', suspended: '중단', retired: '종료' }[
        item.revision.lifecycleState
      ],
      role: item.revision.ownerRole,
      deadline: null,
      cash: null,
      humanHours: null,
      href: `${root}/services/${item.service.id}`,
    })),
    ...cases.map((item) => ({
      id: item.decisionCase.id,
      name: item.revision.name,
      kind: 'decision' as const,
      status: item.currentDecisionRecordId === null ? '검토 중' : '선택 기록 있음',
      role: item.revision.ownerRole,
      deadline: item.revision.deadline,
      cash: null,
      humanHours: null,
      href: `${root}/decision-cases/${item.decisionCase.id}`,
    })),
  ]
  return {
    context: customerScreenContext('전사 AI 의사결정', '등록된 업무와 안건'),
    state: items.length === 0 ? 'empty' : 'ready',
    selectedId: items[0]?.id ?? null,
    items,
    portfolio: null,
  }
}
export function customerServiceScreen(
  service: BusinessServiceViewDto,
  cases: readonly DecisionCaseViewDto[],
): ServiceScreenDto {
  const value = service.revision
  const related = cases.filter((item) =>
    item.revision.targets.some(
      (target) =>
        target.type === 'service' &&
        target.serviceId.toLowerCase() === service.service.id.toLowerCase(),
    ),
  )
  return {
    context: customerScreenContext(
      value.name,
      `${value.effectivePeriod.start.slice(0, 10)} ~ ${value.effectivePeriod.end.slice(0, 10)} (종료 미포함 · ${value.effectivePeriod.timeZone})`,
    ),
    id: service.service.id,
    name: value.name,
    purpose: value.purpose,
    description: value.consumerScope,
    ownerRole: value.ownerRole,
    definitionStatus:
      value.outcomeDefinitionRevisionIds.length > 0 && value.requirementRevisionId !== null
        ? '결과 정의 연결됨'
        : '결과 정의 확인 필요',
    mappingStatus: '매핑 자료 미조회',
    observedStatus: '실적 자료 미조회',
    directSourceLabel: '직접 비용 미조회',
    directCash: null,
    humanHours: null,
    sharedCash: null,
    sharedHumanHours: null,
    linkedCases: related.map((item) => ({
      id: item.decisionCase.id,
      name: item.revision.name,
      state: item.currentDecisionRecordId === null ? '검토 중' : '선택 기록 있음',
      href: `/enterprise/${value.organizationId}/decision-cases/${item.decisionCase.id}`,
      description: item.revision.purpose,
    })),
  }
}
