import { createDemoPortfolioScreen } from './demo-portfolio'
import type { EnterpriseDemoScopeKey, EnterpriseScreenContextDto } from './dtos/screen-context'
import { DEMO_SCREEN_PATHS } from './dtos/screen-context'
import type { OverviewScreenDto, ServiceScreenDto, ComparisonScreenDto } from './dtos/demo-screens'
import type { EnterpriseCostAmountDto } from './dtos/context'

export { DEMO_SCREEN_PATHS }
export function demoScreenContext(
  title: string,
  periodLabel: string,
  scopeKey: EnterpriseDemoScopeKey,
): EnterpriseScreenContextDto {
  return {
    title,
    periodLabel,
    dataMode: 'demo',
    scopeKey,
    actions: { freeze: { reason: '서버 저장·승인 기능이 연결되지 않았습니다.' } },
  }
}
export function createDemoOverview(): OverviewScreenDto {
  const portfolio = createDemoPortfolioScreen()
  return {
    context: demoScreenContext('전사 현황', '2026년 4분기 · 초기 실증 투자', 'PF-Q4'),
    state: 'ready',
    selectedId: 'q4-review',
    portfolio,
    items: [
      {
        id: 'q4-review',
        name: '초기 실증 투자 묶음',
        kind: 'portfolio',
        status: '검토 중 · 승인 전',
        role: '의사결정자',
        deadline: null,
        cash: portfolio.current.cash,
        humanHours: portfolio.current.humanHours,
        href: DEMO_SCREEN_PATHS.portfolio,
      },
      {
        id: 'b-quality',
        name: 'B 품질 기준 정의',
        kind: 'quality',
        status: '품질 자료 확인 필요',
        role: '업무 책임자',
        deadline: null,
        cash: null,
        humanHours: null,
        href: DEMO_SCREEN_PATHS.service,
      },
      {
        id: 's-capacity',
        name: '공통 기반 용량 자료 연결',
        kind: 'resource',
        status: '품질 자료 확인 필요',
        role: '플랫폼 담당',
        deadline: null,
        cash: null,
        humanHours: null,
        href: DEMO_SCREEN_PATHS.resource,
      },
    ],
  }
}
export function createDemoService(): ServiceScreenDto & {
  readonly directCash: EnterpriseCostAmountDto
  readonly sharedCash: EnterpriseCostAmountDto
  readonly humanHours: string
  readonly sharedHumanHours: string
} {
  const portfolio = createDemoPortfolioScreen()
  const b = portfolio.rows.find((row) => row.code === 'B')!,
    s = portfolio.rows.find((row) => row.code === 'S')!
  return {
    context: demoScreenContext('사내 문서 검색', '2026년 4분기 · B 초기 실증', 'B-CASH'),
    id: 'support',
    name: b.name,
    purpose: '사내 문서를 찾아 근거와 함께 답변합니다.',
    description: '사내 문서 기반 질의응답 검색 기능을 실증하고, 결과와 근거를 확인합니다.',
    majorContents: ['문서 검색과 근거 제시', '업무 사용성 검증 및 품질 기준 수립'],
    deliverables: ['실증 서비스', '검색 결과 및 근거 문서 표시', '검토할 품질 기준'],
    verificationScope:
      '지정된 문서 범위 내 기능·성능·사용성 실증입니다. 전체 사내 문서의 완전한 검색을 보장하지 않습니다.',
    directSourceLabel: 'B',
    sharedSourceName: '공통 평가 기반 S',
    links: {
      operations: DEMO_SCREEN_PATHS.operations,
      resource: DEMO_SCREEN_PATHS.resource,
      contract: DEMO_SCREEN_PATHS.contract,
    },
    ownerRole: '업무 책임자',
    definitionStatus: '완료·품질 기준 정의 필요',
    mappingStatus: '연결 범위 확인 필요',
    observedStatus: '관측 자료 미입수',
    directCash: b.cash,
    humanHours: b.humanHours,
    sharedCash: s.cash,
    sharedHumanHours: s.humanHours,
    linkedCases: [
      {
        id: 'assist',
        name: 'B 초기 실증 검토',
        state: '검토 중',
        href: DEMO_SCREEN_PATHS.decision,
        code: 'B',
        description: '사내 문서 검색 실증 실시 여부 검토',
      },
    ],
  }
}
export function createDemoComparison(): ComparisonScreenDto {
  const portfolio = createDemoPortfolioScreen(['B', 'S']),
    service = createDemoService(),
    baseline = createDemoPortfolioScreen([])
  return {
    context: demoScreenContext(
      '사내 문서 검색 실증 대안 비교',
      '2026년 4분기 · 신규 실증의 추가 현금',
      'PF-Q4',
    ),
    baselineCash: baseline.current.cash,
    pilotCash: portfolio.current.cash,
    pilotHumanHours: portfolio.current.humanHours,
    directCash: service.directCash,
    sharedCash: service.sharedCash,
  }
}
