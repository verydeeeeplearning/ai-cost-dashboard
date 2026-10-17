'use client'

import { usePathname } from 'next/navigation'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useCallback, useMemo } from 'react'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { OrganizationFxDto } from '@/application/platform/dtos/exchange-rates'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { ContextBar, type ContextBarServices } from '@/presentation/components/context-bar'
import { NavRail, NextStepLink } from '@/presentation/components/nav-rail'
import type { ScenarioLibraryServices } from '@/presentation/components/scenario-library'
import { useScenarioStore } from '@/presentation/state/scenario-store'
import { buildShareUrl, container, screenQuery, currentOrganizationId } from './app-services'
import { fxOptionsLoader } from './fx-options'
import { browserSessionToken } from './saved-scenario-services'

const baseServices: Omit<ContextBarServices, 'exchangeRates'> = {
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
}

/**
 * 기준정보를 HTTP로 읽는 배포만 환율 개정을 선택지로 제공한다(2C 6-4). 로그인 기능이 있으면 현재 조직의 수동 기준과 기본
 * 환율도 합친다(2C 6-5).
 */
function barServicesFor(
  authEnabled: boolean,
  reader: typeof container.exchangeRates,
): ContextBarServices {
  if (reader === null) return baseServices
  const api = authEnabled ? new PlatformApiClient({ getToken: browserSessionToken }) : null
  const list = fxOptionsLoader({
    publicList: () => reader.list(),
    ...(api === null
      ? {}
      : {
          organization: {
            currentId: currentOrganizationId,
            read: (organizationId: string) =>
              api.request<OrganizationFxDto>(`/api/organizations/${organizationId}/exchange-rates`),
          },
        }),
  })
  return { ...baseServices, exchangeRates: { list } }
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
/** 이동 링크가 함께 쓰는 현재 경로, 시나리오 문맥을 붙인 주소, 현재 프로젝트다. */
function useRouteContext() {
  const pathname = usePathname()
  const { state } = useScenarioStore()
  const query = useMemo(() => (state.status === 'ready' ? screenQuery(state) : ''), [state])
  const hrefFor = useCallback((path: string) => `${path}${query}`, [query])
  const projectId =
    pathname.match(/^\/projects\/([^/]+)(?:\/|$)/)?.[1] ??
    (pathname === '/projects' || state.status !== 'ready'
      ? undefined
      : state.savedRevision?.projectId)
  return { pathname, hrefFor, projectId }
}

export function NavRailClient({ authEnabled = false }: { readonly authEnabled?: boolean }) {
  const { pathname, hrefFor, projectId } = useRouteContext()
  return authEnabled ? (
    <ManagementNavRail
      currentPath={pathname}
      hrefFor={hrefFor}
      workflow
      {...(projectId === undefined ? {} : { projectId })}
    />
  ) : (
    <NavRail
      currentPath={pathname}
      hrefFor={hrefFor}
      workflow
      {...(projectId === undefined ? {} : { projectId })}
      management={{
        isSignedIn: false,
        organizations: [],
        currentOrganizationId: null,
        onSelectOrganization: () => undefined,
      }}
    />
  )
}

/** 검토 흐름 단계 화면의 끝에 다음 단계 링크를 표시한다. */
export function NextStepClient() {
  const { pathname, hrefFor, projectId } = useRouteContext()
  const { state } = useScenarioStore()
  // 검토 홈 시작 화면은 '새 검토 시작'이 주요 행동이므로, 다음 단계 연결을 함께 표시하지 않는다.
  if (pathname === '/' && state.status === 'draft') return null
  return (
    <NextStepLink
      currentPath={pathname}
      hrefFor={hrefFor}
      {...(projectId === undefined ? {} : { projectId })}
    />
  )
}

/** 문맥 막대에 현재 시나리오, 시나리오 변경, 시나리오 불러오기, 유스케이스를 연결한다. */
export function ContextBarClient({ authEnabled = false }: { readonly authEnabled?: boolean }) {
  const { state, setScenario, replaceScenario, dirty, comparisonSource, restoreComparison } =
    useScenarioStore()
  const publicRateReader = container.exchangeRates
  const barServices = useMemo(
    () => barServicesFor(authEnabled, publicRateReader),
    [authEnabled, publicRateReader],
  )
  const library = useMemo(
    () => ({ services: libraryServices, onLoad: replaceScenario }),
    [replaceScenario],
  )
  return (
    <>
      {comparisonSource === undefined ? null : (
        <aside aria-label="별도 비교안">
          <p>원래 입력을 보존한 비교안이다.</p>
          <Link href={state.status === 'ready' ? `/mix${screenQuery(state)}` : '/workloads'}>
            비교안 계속 검토
          </Link>
          <button type="button" onClick={restoreComparison}>
            원래 검토로 돌아가기
          </button>
        </aside>
      )}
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
    </>
  )
}
