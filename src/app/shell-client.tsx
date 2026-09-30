'use client'

import { usePathname } from 'next/navigation'
import dynamic from 'next/dynamic'
import { useCallback, useMemo } from 'react'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { ContextBar, type ContextBarServices } from '@/presentation/components/context-bar'
import { NavRail } from '@/presentation/components/nav-rail'
import type { ScenarioLibraryServices } from '@/presentation/components/scenario-library'
import { useScenarioStore } from '@/presentation/state/scenario-store'
import { buildShareUrl, container, screenQuery } from './app-services'

const barServices: ContextBarServices = {
  calculateScenario: (input: ScenarioInput) => container.calculateScenario.execute(input),
  exportCsv: (input: ScenarioInput) => container.exportResultCsv.execute(input),
  switchWorkloadSet: (input: ScenarioInput, workloadSetId: string) =>
    container.switchWorkloadSet.execute(input, workloadSetId),
  referenceVersions: {
    listVersions: () => container.listReferenceVersions.execute(),
    changeVersion: (input: ScenarioInput, releaseId: string) =>
      container.changeReferenceVersion.execute(input, releaseId),
    currentData: () => container.resolveCurrentDataBundle.execute(),
    previewImpact: (input: ScenarioInput, releaseId: string) =>
      container.previewPriceImpact.execute(input, releaseId),
  },
  // 기준정보를 HTTP로 읽는 배포만 공개 환율 개정을 선택지로 제공한다(2C 6-4).
  ...(container.exchangeRates === null
    ? {}
    : { exchangeRates: { list: () => container.exchangeRates!.list() } }),
}

const libraryServices: ScenarioLibraryServices = {
  saveScenario: (request) => container.saveScenario.execute(request),
  listScenarios: () => container.listScenarios.execute(),
  loadScenario: (id) => container.loadScenario.execute(id),
  deleteScenario: (id) => container.deleteScenario.execute(id),
}

const AuthArea = dynamic(() => import('./auth-area').then((module) => module.AuthArea), {
  ssr: false,
})
const PlatformScenarioControls = dynamic(
  () => import('./platform-scenario-controls').then((module) => module.PlatformScenarioControls),
  {
    ssr: false,
    loading: () => (
      <button type="button" disabled>
        프로젝트에 저장
      </button>
    ),
  },
)
const ManagementNavRail = dynamic(
  () => import('./management-nav').then((module) => module.ManagementNavRail),
  { ssr: false },
)

/** 이동 막대의 링크에 현재 시나리오와 보기 상태를 붙인다. */
export function NavRailClient({ authEnabled = false }: { readonly authEnabled?: boolean }) {
  const pathname = usePathname()
  const { state } = useScenarioStore()
  const query = useMemo(() => (state.status === 'ready' ? screenQuery(state) : ''), [state])
  const hrefFor = useCallback((path: string) => `${path}${query}`, [query])
  return authEnabled ? (
    <ManagementNavRail currentPath={pathname} hrefFor={hrefFor} />
  ) : (
    <NavRail
      currentPath={pathname}
      hrefFor={hrefFor}
      management={{
        isSignedIn: false,
        organizations: [],
        currentOrganizationId: null,
        onSelectOrganization: () => undefined,
      }}
    />
  )
}

/** 문맥 막대에 현재 시나리오, 시나리오 변경, 시나리오 불러오기, 유스케이스를 연결한다. */
export function ContextBarClient({ authEnabled = false }: { readonly authEnabled?: boolean }) {
  const { state, setScenario, replaceScenario, dirty } = useScenarioStore()
  const library = useMemo(
    () => ({ services: libraryServices, onLoad: replaceScenario }),
    [replaceScenario],
  )
  return (
    <ContextBar
      state={state}
      services={barServices}
      onScenarioChange={setScenario}
      buildShareUrl={buildShareUrl}
      library={library}
      unsavedChanges={dirty}
      // 로그인 기능이 없는 배포는 계약 가격을 읽을 수 없다. 로그인 기능이 있으면 조직 자료 조회(P15)가 권한을 확인한다.
      contractAccess={authEnabled ? 'signed_in' : 'signed_out'}
      {...(authEnabled ? { accountArea: <AuthArea /> } : {})}
      {...(authEnabled
        ? { platform: { render: (record) => <PlatformScenarioControls client={record} /> } }
        : {})}
    />
  )
}
