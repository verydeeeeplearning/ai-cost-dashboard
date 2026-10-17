import Link from 'next/link'
import type { MeDto, OrganizationSummary } from '@/application/platform/dtos/me'
import { COPY } from '@/presentation/copy'
import styles from './nav-rail.module.css'

type RouteIcon =
  'summary' | 'mix' | 'crossover' | 'hardware' | 'models' | 'experiments' | 'catalog' | 'report'

/** 이동 막대에 표시하는 화면이다. */
export const NAV_ROUTES: readonly {
  readonly path: string
  readonly label: string
  readonly icon: RouteIcon
}[] = [
  { path: '/', label: COPY.nav.summary, icon: 'summary' },
  { path: '/mix', label: COPY.nav.mix, icon: 'mix' },
  { path: '/crossover', label: COPY.nav.crossover, icon: 'crossover' },
  { path: '/hardware', label: COPY.nav.hardware, icon: 'hardware' },
  { path: '/models', label: COPY.nav.models, icon: 'models' },
  { path: '/experiments', label: COPY.nav.experiments, icon: 'experiments' },
  { path: '/catalog', label: COPY.nav.catalog, icon: 'catalog' },
  { path: '/report', label: COPY.nav.report, icon: 'report' },
]

export const WORKFLOW_ROUTES = [
  { path: '/', label: '검토 홈', icon: 'summary', paths: ['/'] },
  { path: '/workloads', label: '업무·조건', icon: 'mix', paths: ['/workloads'] },
  {
    path: '/models',
    label: '대안 비교',
    icon: 'models',
    paths: ['/models', '/catalog', '/hardware'],
  },
  {
    path: '/mix',
    label: '비용·개선',
    icon: 'crossover',
    paths: ['/mix', '/experiments', '/crossover'],
  },
  {
    path: '/report/brief',
    label: '검토·승인',
    icon: 'report',
    paths: ['/report', '/report/brief', '/calculations/'],
  },
  { path: '/projects', label: '실적·변경', icon: 'catalog', paths: ['/projects'] },
] as const

const ANALYSIS_ROUTES = NAV_ROUTES.filter(
  (route) => !WORKFLOW_ROUTES.some((workflowRoute) => workflowRoute.path === route.path),
)

interface NavRailProps {
  readonly workflow?: boolean
  readonly projectId?: string
  readonly currentPath: string
  /** 화면 경로에 현재 시나리오 상태를 붙인 주소를 만든다. */
  readonly hrefFor: (path: string) => string
  readonly management?: {
    readonly isSignedIn: boolean
    readonly platformRoles?: MeDto['platformRoles']
    readonly organizations: readonly Pick<OrganizationSummary, 'id' | 'name' | 'permissions'>[]
    readonly currentOrganizationId: string | null
    readonly onSelectOrganization: (organizationId: string) => void
  }
}

/** 왼쪽 이동 막대다. 현재 화면은 aria-current로 표시하고, 이동 링크는 현재 시나리오를 유지한다. */
export function NavRail({
  currentPath,
  hrefFor,
  management,
  workflow = false,
  projectId,
}: NavRailProps) {
  const selectedOrganization = management?.organizations.find(
    (organization) => organization.id === management.currentOrganizationId,
  )
  const canManage =
    management?.isSignedIn &&
    (selectedOrganization?.permissions.includes('membership.manage') ?? false)
  // 공개 가격은 가격 게시 역할, 조직 계약 단가는 현재 조직의 계약 관리 권한으로 관리한다.
  const canManageCatalog =
    management?.isSignedIn === true &&
    ((management.platformRoles?.includes('price_publisher') ?? false) ||
      (selectedOrganization?.permissions.includes('contract.manage') ?? false))
  return (
    <nav aria-label={COPY.nav.label} className={styles.rail}>
      <span className={styles.brand}>{COPY.appTitle}</span>
      {management?.isSignedIn && management.organizations.length > 0 ? (
        <div className={styles.organization}>
          {management.organizations.length > 1 ? (
            <>
              <label htmlFor="nav-current-organization">{COPY.nav.currentOrganization}</label>
              <select
                id="nav-current-organization"
                value={management.currentOrganizationId ?? ''}
                onChange={(event) => management.onSelectOrganization(event.target.value)}
              >
                {management.organizations.map((organization) => (
                  <option value={organization.id} key={organization.id}>
                    {organization.name}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <>
              <span>{COPY.nav.currentOrganization}</span>
              <strong>{management.organizations[0]?.name}</strong>
            </>
          )}
        </div>
      ) : null}
      {workflow ? (
        <>
          <WorkflowRoute currentPath={currentPath} hrefFor={hrefFor} projectId={projectId} />
          <details className={styles.detailLinks}>
            <summary>{COPY.nav.analysisTools}</summary>
            <ul className={styles.list} aria-label={COPY.nav.analysisTools}>
              {ANALYSIS_ROUTES.map((route) => (
                <li key={route.path}>
                  <Link
                    href={hrefFor(route.path)}
                    className={styles.link}
                    aria-current={route.path === currentPath ? 'page' : undefined}
                  >
                    {route.label}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        </>
      ) : (
        <ul className={styles.list}>
          {NAV_ROUTES.map((route) => (
            <li key={route.path}>
              <Link
                href={hrefFor(route.path)}
                className={styles.link}
                aria-current={route.path === currentPath ? 'page' : undefined}
              >
                <RouteGlyph icon={route.icon} />
                <span>{route.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div role="group" aria-label="전사 검토 시연" className={styles.management}>
        <span className={styles.groupTitle}>전사 검토 시연</span>
        <Link href="/enterprise/demo" className={styles.link}>
          전사 투자·예산 시연
        </Link>
      </div>
      {management?.isSignedIn ? (
        <div role="group" aria-label="저장과 승인" className={styles.management}>
          <span className={styles.groupTitle}>저장과 승인</span>
          <ul className={styles.list}>
            <li>
              <ManagementLink path="/projects" currentPath={currentPath}>
                프로젝트
              </ManagementLink>
            </li>
          </ul>
        </div>
      ) : null}
      {/*
       * 관리 기능(조직 설정, 감사 기록, 가격 관리, 내 계정)은 모두 로그인이 필요하다. 따라서 로그인하지 않으면 '관리'
       * 제목 없이 개인정보 처리 안내 링크만 표시해, 관리할 대상이 없는 제목이 버튼처럼 보이지 않게 한다.
       */}
      {management?.isSignedIn === false ? (
        <div className={styles.management}>
          <ul className={styles.list}>
            <li>
              <ManagementLink path="/privacy" currentPath={currentPath}>
                {COPY.nav.privacy}
              </ManagementLink>
            </li>
          </ul>
        </div>
      ) : null}
      {management?.isSignedIn ? (
        <div role="group" aria-label={COPY.nav.management} className={styles.management}>
          <span className={styles.groupTitle}>{COPY.nav.management}</span>
          <ul className={styles.list}>
            {canManage ? (
              <>
                <li>
                  <ManagementLink path="/settings/organization" currentPath={currentPath}>
                    {COPY.nav.organizationSettings}
                  </ManagementLink>
                </li>
                <li>
                  <ManagementLink path="/settings/audit" currentPath={currentPath}>
                    {COPY.nav.audit}
                  </ManagementLink>
                </li>
              </>
            ) : null}
            {canManageCatalog ? (
              <li>
                <ManagementLink path="/settings/data" currentPath={currentPath} matchPrefix>
                  {COPY.nav.catalogManagement}
                </ManagementLink>
              </li>
            ) : null}
            <li>
              <ManagementLink path="/account" currentPath={currentPath}>
                {COPY.nav.account}
              </ManagementLink>
            </li>
            {management.platformRoles?.includes('platform_admin') ? (
              <li>
                <ManagementLink path="/settings/platform" currentPath={currentPath}>
                  플랫폼 역할 관리
                </ManagementLink>
              </li>
            ) : null}
            <li>
              <ManagementLink path="/privacy" currentPath={currentPath}>
                {COPY.nav.privacy}
              </ManagementLink>
            </li>
          </ul>
        </div>
      ) : null}
    </nav>
  )
}

type StationState = 'done' | 'current' | 'next'

/** 단계의 이동 주소다. 실적·변경 단계는 현재 프로젝트가 있으면 그 프로젝트의 실적 화면으로 연결한다. */
function stationHref(
  route: (typeof WORKFLOW_ROUTES)[number],
  hrefFor: (path: string) => string,
  projectId: string | undefined,
): string {
  if (route.path !== '/projects') return hrefFor(route.path)
  return projectId === undefined
    ? '/projects'
    : `/projects/${encodeURIComponent(projectId)}/actuals`
}

/**
 * 검토 흐름 단계 화면의 끝에 두는 다음 단계 링크다. 왼쪽 메뉴와 같은 단계 번호와 이름을 표시하며, 마지막 단계와
 * 검토 흐름 밖의 화면(분석 도구, 관리)에서는 표시하지 않는다.
 */
export function NextStepLink({
  currentPath,
  hrefFor,
  projectId,
}: {
  readonly currentPath: string
  readonly hrefFor: (path: string) => string
  readonly projectId?: string
}) {
  const currentIndex = WORKFLOW_ROUTES.findIndex((route) => routeMatches(route, currentPath))
  const next = currentIndex < 0 ? undefined : WORKFLOW_ROUTES[currentIndex + 1]
  if (next === undefined) return null
  return (
    <nav aria-label="다음 단계" className={styles.nextStep}>
      <Link
        className={styles.nextLink}
        href={stationHref(next, hrefFor, projectId)}
        aria-label={`다음 단계: ${next.label}`}
      >
        <span className={styles.nextCaption}>다음 단계</span>
        <span className={styles.nextName}>
          <span className={styles.nextMarker} aria-hidden="true">
            {currentIndex + 2}
          </span>
          {next.label}
        </span>
      </Link>
    </nav>
  )
}

/** 경로가 검토 흐름 단계에 속하는지 판단한다. 하위 경로(계산 실행, 프로젝트 상세)도 같은 단계로 본다. */
function routeMatches(route: (typeof WORKFLOW_ROUTES)[number], currentPath: string): boolean {
  return route.paths.some(
    (path) =>
      currentPath === path ||
      (path !== '/' && path.endsWith('/') && currentPath.startsWith(path)) ||
      (path === '/projects' && currentPath.startsWith('/projects/')),
  )
}

/**
 * 6단계 검토 흐름을 세로 단계 목록으로 표시한다. 현재 단계는 aria-current와 큰 번호 표시로 알리고, 앞 단계는 완료한 단계,
 * 뒤 단계는 남은 단계로 구분한다. 단계 번호는 보조 기술에 숨기므로 링크 이름은 메뉴 이름과 같다.
 */
function WorkflowRoute({
  currentPath,
  hrefFor,
  projectId,
}: {
  readonly currentPath: string
  readonly hrefFor: (path: string) => string
  readonly projectId: string | undefined
}) {
  const currentIndex = WORKFLOW_ROUTES.findIndex((route) => routeMatches(route, currentPath))
  const stateAt = (index: number): StationState =>
    currentIndex < 0 || index > currentIndex ? 'next' : index === currentIndex ? 'current' : 'done'
  return (
    <div className={styles.flow} data-testid="nav-flow">
      <ul className={styles.route} aria-label="검토 흐름">
        {WORKFLOW_ROUTES.map((route, index) => {
          const state = stateAt(index)
          return (
            <li key={route.path} className={styles.stop} data-state={state}>
              <Link
                className={styles.station}
                data-state={state}
                href={stationHref(route, hrefFor, projectId)}
                aria-current={state === 'current' ? 'page' : undefined}
              >
                <span className={styles.marker} aria-hidden="true">
                  {index + 1}
                </span>
                <span className={styles.stationName}>{route.label}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function ManagementLink({
  path,
  currentPath,
  matchPrefix = false,
  children,
}: {
  readonly path: string
  readonly currentPath: string
  /** 하위 화면(예: 변경 세트 상세)에서도 현재 위치로 표시한다. */
  readonly matchPrefix?: boolean
  readonly children: React.ReactNode
}) {
  const current = path === currentPath || (matchPrefix && currentPath.startsWith(`${path}/`))
  return (
    <Link href={path} className={styles.link} aria-current={current ? 'page' : undefined}>
      {children}
    </Link>
  )
}

/** 화면 종류를 구분하는 16px 기호다. 이름은 옆의 글자로 전달하므로 보조 기술에는 숨긴다. */
function RouteGlyph({ icon }: { readonly icon: RouteIcon }) {
  return (
    <svg className={styles.glyph} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      {icon === 'summary' ? (
        <>
          <rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1" />
          <rect x="9" y="1.5" width="5.5" height="5.5" rx="1" />
          <rect x="1.5" y="9" width="13" height="5.5" rx="1" />
        </>
      ) : icon === 'mix' ? (
        <>
          <rect x="1.5" y="1.5" width="13" height="13" rx="1.5" />
          <path d="M1.5 6h13M1.5 10.5h13M6 1.5v13" />
        </>
      ) : icon === 'crossover' ? (
        <path d="M1.5 14.5h13M2.5 12l4-5 3 3 4.5-7" />
      ) : icon === 'hardware' ? (
        <>
          <rect x="4" y="4" width="8" height="8" rx="1" />
          <path d="M6 1.5V4M10 1.5V4M6 12v2.5M10 12v2.5M1.5 6H4M1.5 10H4M12 6h2.5M12 10h2.5" />
        </>
      ) : icon === 'models' ? (
        <>
          <path d="M1.5 1.5v13h13" />
          <circle cx="5" cy="10" r="1.3" />
          <circle cx="8.5" cy="6.5" r="1.3" />
          <circle cx="12" cy="4" r="1.3" />
          <circle cx="11" cy="10.5" r="1.3" />
        </>
      ) : icon === 'catalog' ? (
        <>
          <path d="M6 3h8.5M6 8h8.5M6 13h8.5" />
          <circle cx="2.75" cy="3" r="1.1" />
          <circle cx="2.75" cy="8" r="1.1" />
          <circle cx="2.75" cy="13" r="1.1" />
        </>
      ) : icon === 'report' ? (
        <path d="M3.5 1.5h6l3 3v10h-9zM9.5 1.5v3h3M5.5 8h5M5.5 11h5" />
      ) : (
        <path d="M5.5 1.5h5M6.5 1.5v4.5l-4.3 7.1a1 1 0 0 0 .9 1.4h9.8a1 1 0 0 0 .9-1.4L9.5 6V1.5M4.2 10.5h7.6" />
      )}
    </svg>
  )
}
