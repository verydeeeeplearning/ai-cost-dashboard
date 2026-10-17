'use client'

import { useState } from 'react'
import { DemoTcDetailClient } from './demo-tc-detail-client'
import {
  DEFAULT_DEMAND,
  DEFAULT_TRANSITION,
  previewDemoDemand,
  previewDemoTransition,
  previewDemoRedeployment,
} from '@/application/enterprise/demo-planning'
import { DemandPolicyEditor } from '@/presentation/enterprise/demand-policy-editor'
import { RedeploymentPlanEditor } from '@/presentation/enterprise/redeployment-plan-editor'
import { ContractTransitionPanel } from '@/presentation/enterprise/contract-transition-panel'
import { WorkspaceFeedback } from '@/presentation/enterprise/workspace-feedback'
import { createDemoInvestmentPanels } from '@/application/enterprise/demo-investment-panels'
import { ProductRevenuePanel } from '@/presentation/enterprise/product-revenue-panel'
import { InvestmentExamples } from '@/presentation/enterprise/investment-examples'
import { useDemoWorkspace } from './demo-workspace-state'
import {
  previewDemoActuals,
  DEMO_ACTUALS_FIXTURE,
} from '@/application/enterprise/demo-observations'
import {
  createDemoOverview,
  createDemoService,
  createDemoComparison,
  demoScreenContext,
} from '@/application/enterprise/demo-screen-data'
import {
  createDemoCashPlan,
  createDemoOperations,
  createDemoProduct,
} from '@/application/enterprise/demo-economics'
import { DEMO_SCREEN_PATHS as paths } from '@/application/enterprise/dtos/screen-context'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
import { OverviewScreen } from '@/presentation/enterprise/overview-screen'
import { ServiceScreen } from '@/presentation/enterprise/service-screen'
import { ComparisonScreen } from '@/presentation/enterprise/comparison-screen'
import { EconomicsScreen } from '@/presentation/enterprise/economics-screen'
import { OperationsScreen } from '@/presentation/enterprise/operations-screen'
import { ResourceScreen } from '@/presentation/enterprise/resource-screen'
import { ContractScreen } from '@/presentation/enterprise/contract-screen'
import { DemoSavedReviewClient } from './demo-saved-review-client'
import { ActualsScreen } from '@/presentation/enterprise/actuals-screen'
import { ProductScreen } from '@/presentation/enterprise/product-screen'

export function DemoOverviewClient() {
  const [dto] = useState(createDemoOverview)
  return (
    <EnterpriseShell
      dto={dto.context}
      activeArea="home"
      tabs={[]}
      action={{ label: '투자 검토 열기', href: paths.portfolio }}
    >
      <OverviewScreen dto={dto} />
    </EnterpriseShell>
  )
}
export function DemoServiceClient() {
  const [dto] = useState(createDemoService)
  return (
    <EnterpriseShell
      dto={dto.context}
      activeArea="case"
      tabs={[]}
      action={{ label: '안건 열기', href: paths.decision }}
    >
      <ServiceScreen dto={dto} />
      <p>
        <a href={paths.product}>별도 고객 AI 상품 예시 열기</a>
      </p>
    </EnterpriseShell>
  )
}
export function DemoComparisonClient() {
  const [dto] = useState(createDemoComparison)
  return (
    <EnterpriseShell
      dto={dto.context}
      activeArea="cost"
      tabs={[]}
      statusLabel="현재 편집값"
      action={{ label: '투자 조합으로 돌아가기', href: paths.portfolio }}
    >
      <ComparisonScreen dto={dto} />
    </EnterpriseShell>
  )
}
export function DemoEconomicsClient() {
  const [dto] = useState(createDemoCashPlan)
  return (
    <EnterpriseShell
      dto={dto.context}
      activeArea="cost"
      tabs={[]}
      action={{ label: '계약 근거 열기', href: paths.contract }}
    >
      <EconomicsScreen dto={dto} />
      <DemoTcDetailClient />
    </EnterpriseShell>
  )
}
export function DemoOperationsClient() {
  const store = useDemoWorkspace('OPS-MONTH')
  const [dto, setDto] = useState(createDemoOperations),
    [error, setError] = useState('')
  return (
    <EnterpriseShell
      dto={dto.context}
      activeArea="case"
      tabs={[]}
      action={{ label: '업무 상세', href: paths.service }}
    >
      <OperationsScreen
        dto={dto}
        error={error}
        demandPanel={
          store.initialized === false ? (
            <WorkspaceFeedback store={store} />
          ) : (
            <DemandPolicyEditor
              store={store}
              initial={DEFAULT_DEMAND}
              onPreview={previewDemoDemand}
            />
          )
        }
        redeploymentPanel={
          store.initialized === false ? (
            <WorkspaceFeedback store={store} />
          ) : (
            <RedeploymentPlanEditor store={store} onPreview={previewDemoRedeployment} />
          )
        }
        onPreview={(values) => {
          try {
            setDto(createDemoOperations(values))
            setError('')
          } catch {
            setError('0 이상의 유효한 수량과 0~100% 비율을 입력해 주세요.')
          }
        }}
      />
    </EnterpriseShell>
  )
}
export function DemoResourceClient() {
  const [dto] = useState(() => ({
    ...createDemoService(),
    context: demoScreenContext('공통 평가 기반 S', '2026년 4분기 · 공통 기반 S', 'PF-Q4'),
  }))
  return (
    <EnterpriseShell
      dto={dto.context}
      activeArea="resource"
      tabs={[]}
      action={{ label: '투자 조합', href: paths.portfolio }}
    >
      <ResourceScreen dto={dto} />
      <InvestmentExamples dto={createDemoInvestmentPanels()} resource />
    </EnterpriseShell>
  )
}
export function DemoContractClient() {
  const store = useDemoWorkspace('CONTRACT-TRANSITION')
  const [dto] = useState(() => ({
    ...createDemoCashPlan(),
    context: demoScreenContext(
      'B 실증 계약·현금 계획',
      '2026년 10~12월 · B 가상 지급 조건',
      'B-CASH',
    ),
  }))
  return (
    <EnterpriseShell
      dto={dto.context}
      activeArea="resource"
      tabs={[]}
      statusLabel="계약 가정 · 체결 전"
      action={{ label: '비용 명세', href: paths.economics }}
    >
      <ContractScreen dto={dto} />
      {store.initialized === false ? (
        <WorkspaceFeedback store={store} />
      ) : (
        <ContractTransitionPanel
          store={store}
          initial={DEFAULT_TRANSITION}
          onPreview={previewDemoTransition}
        />
      )}
      <InvestmentExamples dto={createDemoInvestmentPanels()} />
    </EnterpriseShell>
  )
}
export function DemoReviewClient({ reviewId }: { readonly reviewId?: string }) {
  return <DemoSavedReviewClient reviewId={reviewId} />
}
export function DemoActualsClient() {
  const store = useDemoWorkspace('B-CASH')
  const [dto] = useState(() => ({
    ...createDemoCashPlan(),
    context: demoScreenContext(
      '실적 자료와 후속 검토',
      '2026년 4분기 · B 계획과 자료 준비',
      'B-CASH',
    ),
  }))
  return (
    <EnterpriseShell
      dto={dto.context}
      activeArea="evidence"
      tabs={[]}
      statusLabel="합성 시연 · 고객 연결 보류"
      action={{ label: '관련 안건 보기', href: paths.decision }}
    >
      <ActualsScreen
        dto={dto}
        store={store}
        onPreview={previewDemoActuals}
        onLoadFixture={(kind) => DEMO_ACTUALS_FIXTURE[kind]}
      />
    </EnterpriseShell>
  )
}
export function DemoProductClient() {
  const store = useDemoWorkspace('P-PRODUCT')
  const [dto, setDto] = useState(createDemoProduct),
    [error, setError] = useState('')
  return (
    <EnterpriseShell
      dto={dto.context}
      activeArea="case"
      tabs={[]}
      action={{ label: '전사 현황 · 다른 범위', href: paths.overview }}
    >
      <ProductScreen
        dto={dto}
        store={store}
        error={error}
        onCompare={(values) => {
          try {
            setDto(createDemoProduct(values))
            setError('')
          } catch {
            setError('가격·완료 수·서비스 비용을 0 이상의 숫자로 입력해 주세요.')
          }
        }}
      />
      <ProductRevenuePanel
        store={store}
        onPreview={(text) => previewDemoActuals('revenue', text)}
        fixture={DEMO_ACTUALS_FIXTURE.revenue}
      />
    </EnterpriseShell>
  )
}
