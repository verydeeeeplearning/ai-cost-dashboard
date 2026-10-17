'use client'

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { EnterpriseShellWorkspaceContext } from '@/application/enterprise/dtos/ui-editing'
import Link from 'next/link'
import { AppShell } from '@/presentation/components/app-shell'
import { AcpHeaderTools } from '@/presentation/components/acp-header-tools'
import {
  DEMO_NAVIGATION_PATHS,
  type EnterpriseScreenContextDto,
  type EnterpriseNavigationArea,
} from '@/application/enterprise/dtos/screen-context'
import styles from './enterprise-shell.module.css'
import { usePresentationNavigation } from './presentation-navigation-context'

export type EnterpriseShellBasisController = {
  readonly busy: boolean
  readonly onRequest: (
    basis: EnterpriseShellWorkspaceContext['boundary']['recognitionBasis'],
  ) => void
}
type PublishedContext = {
  readonly token: string
  readonly context: EnterpriseShellWorkspaceContext
  readonly basis?: EnterpriseShellBasisController
}
const ShellContext = createContext<{
  publish: (value: PublishedContext) => void
  clear: (token: string) => void
} | null>(null)
/** subtree의 typed 저장 화면이 자신의 현재 경계와 표시 문맥을 shell에 제공한다. */
export function useEnterpriseShellWorkspaceContext(
  context: EnterpriseShellWorkspaceContext,
  basis?: EnterpriseShellBasisController,
) {
  const publisher = useContext(ShellContext),
    token = useId()
  useEffect(() => {
    publisher?.publish({ token, context, basis })
    return () => publisher?.clear(token)
  }, [publisher, token, context, basis])
}
export function enterpriseContextHref(href: string, context?: EnterpriseShellWorkspaceContext) {
  if (!context || !href.startsWith('/enterprise/synthetic-server/')) return href
  const [path, search = ''] = href.split('?'),
    query = new URLSearchParams(search)
  query.set('organizationId', context.scope.organizationId)
  query.set('dataMode', context.scope.dataMode)
  query.set('serviceRevisionId', context.service.id)
  query.set('periodStart', context.period.start)
  query.set('periodEnd', context.period.end)
  query.set('timeZone', context.period.timeZone)
  query.set('recognitionBasis', context.boundary.recognitionBasis)
  if (context.ledger) query.set('editableLedger', context.ledger.ledgerId)
  if (context.evaluation) query.set('tcaRun', context.evaluation.runId)
  if (context.baseline.baselineAlternativeRevisionId)
    query.set('baselineAlternativeRevisionId', context.baseline.baselineAlternativeRevisionId)
  return `${path}?${query}`
}

type IconName =
  | 'home'
  | 'case'
  | 'analysis'
  | 'cost'
  | 'resource'
  | 'investment'
  | 'evidence'
  | 'chevron'
  | 'search'
  | 'warning'
  | 'info'
export function EnterpriseIcon({
  name,
  className,
}: {
  readonly name: IconName
  readonly className?: string
}) {
  const paths: Record<IconName, ReactNode> = {
    home: (
      <>
        <path d="m3 10 9-8 9 8" />
        <path d="M5 9v12h5v-7h4v7h5V9" />
      </>
    ),
    case: (
      <>
        <rect x="5" y="5" width="15" height="17" rx="2" />
        <path d="M9 5V2m7 3V2M8 12l2 2 4-5m-3 8h5" />
      </>
    ),
    analysis: (
      <>
        <path d="M3 3v18h18M7 16l4-6 4 3 5-8" />
        <circle cx="7" cy="16" r="1" />
        <circle cx="15" cy="13" r="1" />
      </>
    ),
    cost: (
      <>
        <ellipse cx="10" cy="5" rx="7" ry="3" />
        <path d="M3 5v13c0 4 14 4 14 0V5m-14 6c3 3 10 3 14 0" />
        <path d="M19 12h3v9h-5v-6" />
      </>
    ),
    resource: (
      <>
        <ellipse cx="10" cy="5" rx="7" ry="3" />
        <path d="M3 5v13c0 3 8 4 11 2M17 5v6" />
        <circle cx="18" cy="17" r="4" />
      </>
    ),
    investment: (
      <>
        <ellipse cx="12" cy="5" rx="8" ry="3" />
        <path d="M4 5v13c0 4 16 4 16 0V5M4 10c4 4 12 4 16 0M4 15c4 4 12 4 16 0" />
      </>
    ),
    evidence: (
      <>
        <rect x="3" y="4" width="18" height="17" rx="2" />
        <path d="m6 16 4-5 4 3 4-6m-3 0h3v3" />
      </>
    ),
    chevron: <path d="m8 4 8 8-8 8" />,
    search: (
      <>
        <circle cx="10" cy="10" r="6" />
        <path d="m15 15 6 6" />
      </>
    ),
    warning: (
      <>
        <path d="M12 3 2 21h20Z" />
        <path d="M12 9v5m0 3v1" />
      </>
    ),
    info: (
      <>
        <circle cx="12" cy="12" r="10" />
        <path d="M12 11v6m0-10v1" />
      </>
    ),
  }
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}
const navigation = [
  ['home', '결정 현황'],
  ['case', '업무·안건'],
  ['analysis', '분석 센터'],
  ['cost', '대안·비용'],
  ['resource', '자원·계약'],
  ['investment', '투자·승인'],
  ['evidence', '실행·성과'],
] as const

export function EnterpriseShell({
  dto,
  children,
  activeArea = 'investment',
  tabs,
  statusLabel = '편집 중',
  action,
  navHrefs,
  context,
  readOnlyComparison,
  headerTools,
  organizationLabel,
}: {
  readonly organizationLabel?: string
  readonly headerTools?: ReactNode
  readonly readOnlyComparison?: {
    readonly currency: string
    readonly costBasis: 'cash' | 'period_cost' | 'multiple' | 'commercial'
  } | null
  readonly context?: EnterpriseShellWorkspaceContext
  readonly dto: EnterpriseScreenContextDto
  readonly children: ReactNode
  readonly activeArea?: EnterpriseNavigationArea
  readonly tabs?: readonly {
    readonly label: string
    readonly href: string
    readonly current?: boolean
  }[]
  readonly statusLabel?: string
  readonly action?: {
    readonly label: string
    readonly href?: string
    readonly onClick?: () => void
    readonly disabled?: boolean
  }
  readonly navHrefs?: Partial<Readonly<Record<EnterpriseNavigationArea, string>>>
}) {
  const presentationNavigation = usePresentationNavigation()
  const NavigationLink = presentationNavigation ? 'a' : Link
  const [published, setPublished] = useState<PublishedContext | null>(null)
  const publisher = useMemo(
    () => ({
      publish: setPublished,
      clear: (token: string) => setPublished((value) => (value?.token === token ? null : value)),
    }),
    [],
  )
  const current = published?.context ?? context
  const menuOpener = useRef<HTMLButtonElement>(null)
  const closeMenu = () => {
    setMobileOpen(false)
    menuOpener.current?.focus()
  }
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const activeTabs =
    tabs ??
    (dto.dataMode === 'customer'
      ? []
      : [
          { label: '제약 조건 검토', href: '#main-content', current: true },
          { label: '대안 구성', href: '#enterprise-candidate-title' },
          { label: '상세 근거', href: '#enterprise-evidence-title' },
          { label: '검토 이력', href: '/enterprise/demo/portfolios/q4-review/review' },
        ])
  return (
    <ShellContext.Provider value={publisher}>
      <div
        className={`${styles.shell} ${collapsed ? styles.collapsed : ''}`}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && mobileOpen) {
            event.preventDefault()
            closeMenu()
          }
        }}
      >
        <AppShell
          showHeaderTools={false}
          nav={
            <nav className={styles.rail} aria-label="전사 의사결정 메뉴">
              <button
                ref={menuOpener}
                className={styles.mobileMenu}
                type="button"
                aria-expanded={mobileOpen}
                aria-controls="enterprise-navigation"
                aria-label="전사 메뉴"
                onClick={() => setMobileOpen(!mobileOpen)}
              >
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path d="M3 5h18M3 12h18M3 19h18" />
                </svg>
              </button>
              <span className={styles.mobileTitle} aria-label="ACP Token Supply Chain Optimizer">
                <strong>ACP</strong>
                <span className={styles.mobileBrandName}>Token Supply Chain Optimizer</span>
              </span>
              <div className={styles.brand} aria-label="ACP Token Supply Chain Optimizer">
                <strong className={styles.brandMark}>ACP</strong>
                <span>
                  Token Supply Chain
                  <br />
                  Optimizer
                </span>
              </div>
              <div
                id="enterprise-navigation"
                className={`${styles.navigation} ${mobileOpen ? styles.mobileOpen : ''}`}
              >
                {navigation.map(([icon, label]) => {
                  const href =
                    (presentationNavigation
                      ? icon === 'case' || icon === 'cost'
                        ? presentationNavigation.caseHref
                        : presentationNavigation.homeHref +
                          (icon === 'resource'
                            ? '&family=D'
                            : icon === 'investment'
                              ? '&family=F'
                              : icon === 'evidence'
                                ? '&family=G'
                                : icon === 'analysis'
                                  ? '&family=A'
                                  : '')
                      : undefined) ??
                    navHrefs?.[icon] ??
                    (dto.dataMode === 'demo' && readOnlyComparison === undefined
                      ? DEMO_NAVIGATION_PATHS[icon]
                      : undefined)
                  return href ? (
                    <NavigationLink
                      key={icon}
                      className={icon === activeArea ? styles.active : undefined}
                      href={enterpriseContextHref(href, current)}
                      onClick={() => {
                        if (mobileOpen) closeMenu()
                      }}
                      aria-current={icon === activeArea ? 'page' : undefined}
                    >
                      <EnterpriseIcon name={icon} />
                      <span>{label}</span>
                    </NavigationLink>
                  ) : (
                    <button
                      key={icon}
                      type="button"
                      disabled
                      title="이 고객 공간에 연결된 화면이 없습니다."
                    >
                      <EnterpriseIcon name={icon} />
                      <span>{label}</span>
                    </button>
                  )
                })}
              </div>
              {dto.dataMode === 'demo' && !presentationNavigation && (
                <a
                  className={styles.productLink}
                  href="https://acp-cost-intelligence.vercel.app/"
                  target="_blank"
                  rel="noreferrer"
                >
                  ACP Cost Intelligence
                  <small>사용·비용 관측 제품의 시연 화면</small>
                </a>
              )}
              <button
                className={styles.collapse}
                type="button"
                onClick={() => setCollapsed(!collapsed)}
                aria-expanded={!collapsed}
                aria-label={collapsed ? '메뉴 펼치기' : '메뉴 접기'}
              >
                <EnterpriseIcon name="chevron" />
                <span>{collapsed ? '메뉴 펼치기' : '메뉴 접기'}</span>
              </button>
            </nav>
          }
          bar={
            <>
              <header className={styles.header}>
                <div className={styles.headingRow}>
                  <div className={styles.titleBlock}>
                    <div className={styles.titleLine}>
                      <h1>{dto.title}</h1>
                    </div>
                    <p>
                      <span aria-label="조직 문맥">
                        {organizationLabel ?? (dto.dataMode === 'demo' ? '검토 공간' : '현재 조직')}
                      </span>{' '}
                      · {dto.periodLabel}
                    </p>
                    {activeArea === 'case' && statusLabel === '결정 검토' && (
                      <p className={styles.decisionStage}>
                        업무·안건의 개별 결정 검토입니다. 전사 투자·승인은 별도 메뉴에서 확인합니다.
                      </p>
                    )}
                    <details
                      className={styles.contextDetails}
                      data-confirm={
                        activeArea === 'analysis'
                          ? 'public-reference'
                          : dto.dataMode === 'demo'
                            ? 'reference-input'
                            : 'source-records'
                      }
                    >
                      <summary>자료 근거</summary>
                      <p>
                        {activeArea === 'analysis'
                          ? '공개 가격·벤치마크와 참고 비교 가정을 사용합니다. 원천별 기준일·단위·적용 범위는 각 분석의 근거에서 확인합니다.'
                          : dto.dataMode === 'demo'
                            ? '예시 입력이며 실제 고객 계약·승인·지급·실현 성과를 뜻하지 않습니다.'
                            : '자료마다 원천과 확인 범위를 확인합니다. 고정 평가·선택·승인·지급은 각각 별도 근거입니다.'}
                      </p>
                      {current && (
                        <dl className={styles.workspaceContext} aria-label="현재 검토 문맥">
                          <div>
                            <dt>조직</dt>
                            <dd>{current.scope.organizationId}</dd>
                          </div>
                          <div>
                            <dt>업무</dt>
                            <dd>
                              {current.service.name} · {current.service.entityId}
                            </dd>
                          </div>
                          <div>
                            <dt>기간</dt>
                            <dd>
                              {current.period.start} ~ {current.period.end} ·{' '}
                              {current.period.timeZone}
                            </dd>
                          </div>
                          <div>
                            <dt>기준 대안</dt>
                            <dd>
                              {current.baseline.baselineAlternativeRevisionId ??
                                '미선택 · 비교 보류'}
                            </dd>
                          </div>
                        </dl>
                      )}
                    </details>
                  </div>
                  {headerTools ?? (
                    <AcpHeaderTools
                      mode="enterprise"
                      screen={
                        activeArea === 'analysis'
                          ? 'ANALYSIS'
                          : readOnlyComparison?.costBasis === 'commercial'
                            ? 'X02'
                            : activeArea === 'home'
                              ? 'D01'
                              : activeArea === 'investment'
                                ? 'X01'
                                : activeArea === 'evidence'
                                  ? 'D04'
                                  : 'D02'
                      }
                      scopeKey={
                        current
                          ? `${current.scope.organizationId}:${current.scope.dataMode}`
                          : `${dto.dataMode}:${dto.scopeKey ?? dto.title}`
                      }
                      notifications={{
                        scopeKey: current
                          ? `${current.scope.organizationId}:${current.scope.dataMode}`
                          : `${dto.dataMode}:${dto.scopeKey ?? dto.title}`,
                        status: 'unavailable',
                        message:
                          '이 화면에는 연결된 작업 알림 목록이 없습니다. 저장형 결정 현황에서 확인합니다.',
                      }}
                    />
                  )}
                </div>
                {activeArea !== 'analysis' && (
                  <div className={styles.headerActions}>
                    {readOnlyComparison !== undefined ? (
                      <div className={styles.context} aria-label="고정 비교 기준">
                        {readOnlyComparison ? (
                          <>
                            <span>
                              {readOnlyComparison.costBasis === 'commercial'
                                ? '상품 가정 · 매출 인식 기준 별도'
                                : readOnlyComparison.costBasis === 'multiple'
                                  ? '비용 기준별 비교 · 합산하지 않음'
                                  : readOnlyComparison.costBasis === 'cash'
                                    ? '현금 지출'
                                    : '기간 원가'}
                            </span>
                            <strong>{readOnlyComparison.currency}</strong>
                          </>
                        ) : (
                          <span>비교 기준 확인 중</span>
                        )}
                      </div>
                    ) : (
                      <div className={styles.context}>
                        <label>
                          금액 기준
                          <select
                            aria-label="금액 기준"
                            value={current?.boundary.recognitionBasis ?? 'unknown'}
                            disabled={!published?.basis || published.basis.busy}
                            aria-describedby="enterprise-basis-state"
                            onChange={(event) => {
                              event.currentTarget.focus()
                              published?.basis?.onRequest(
                                event.target
                                  .value as EnterpriseShellWorkspaceContext['boundary']['recognitionBasis'],
                              )
                            }}
                          >
                            {!current && <option value="unknown">기준 미확인</option>}
                            <option value="nominal_cash">현금 기준</option>
                            <option value="period_cost">기간 비용 기준</option>
                          </select>
                          <small id="enterprise-basis-state">
                            {published?.basis
                              ? '새 경계 저장·재계산 후 적용'
                              : '비용 화면에서 경계 개정 후 전환'}
                          </small>
                        </label>
                        <label>
                          표시 통화
                          <select
                            aria-label="표시 통화"
                            value={current?.boundary.reportingCurrency ?? 'unknown'}
                            disabled
                          >
                            <option value={current?.boundary.reportingCurrency ?? 'unknown'}>
                              {current?.boundary.reportingCurrency ?? '통화 미확인'}
                            </option>
                          </select>
                        </label>
                      </div>
                    )}
                    <span className={styles.editing}>
                      <EnterpriseIcon name="info" />
                      {statusLabel}
                    </span>
                    {readOnlyComparison !== undefined &&
                    action === undefined ? null : action?.href ? (
                      <NavigationLink href={action.href} className={styles.freeze}>
                        {action.label}
                      </NavigationLink>
                    ) : (
                      <button
                        className={styles.freeze}
                        type="button"
                        disabled={action === undefined || action.disabled}
                        onClick={action?.onClick}
                        aria-describedby="enterprise-connection-state"
                      >
                        {action?.label ?? '검토안 고정'}
                      </button>
                    )}
                    <small className={styles.connection} id="enterprise-connection-state">
                      {dto.actions.freeze.reason}
                    </small>
                  </div>
                )}
              </header>
              {activeTabs.length > 0 && (
                <nav className={styles.tabs} aria-label={`${dto.title} 메뉴`}>
                  {activeTabs.map((tab) => (
                    <NavigationLink
                      key={tab.label}
                      href={tab.href}
                      aria-current={tab.current ? 'page' : undefined}
                    >
                      {tab.label}
                    </NavigationLink>
                  ))}
                </nav>
              )}
            </>
          }
        >
          {children}
        </AppShell>
      </div>
    </ShellContext.Provider>
  )
}
