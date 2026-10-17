'use client'

import { useEffect, useId, useRef, useState } from 'react'
import {
  ACP_THEME_EVENT,
  applyAcpTheme,
  resolveAcpTheme,
  THEME_STORAGE_KEY,
  type AcpTheme,
} from './acp-theme'
import styles from './acp-header-tools.module.css'

export interface AcpNotification {
  id: string
  title: string
  reason: string
  occurredAt?: string
  dueAt?: string
  href?: string
  actionLabel?: string
}
export type AcpNotificationState =
  | { scopeKey: string; status: 'ready'; message?: string; items: readonly AcpNotification[] }
  | {
      scopeKey: string
      status: 'loading' | 'error' | 'restricted' | 'unavailable'
      message?: string
    }
export interface AcpHeaderToolsProps {
  mode: 'enterprise' | 'main'
  screen: 'D01' | 'D02' | 'D03' | 'D04' | 'X01' | 'X02' | 'ANALYSIS' | 'main'
  scopeKey: string
  notifications?: AcpNotificationState
  onOpenNotifications?: () => void
  onRetryNotifications?: () => void
  guideHref?: string
}
const guides = {
  D01: '우선 확인할 안건과 제한 사유를 확인합니다. 안건별 비용을 조직 전체 비용으로 합산하지 않습니다.',
  D02: '같은 기간·통화·비용 범위에서 대안을 비교합니다. 미확인 비용과 고정 모델의 조건부 계산을 관측된 사실과 구분합니다.',
  D03: '고정 평가, 현재 선택, 승인 한도와 프로젝트 예산을 각각 확인합니다. 선택이나 예산 연결은 실제 지급이 아닙니다.',
  D04: '적용 계획과 관측 근거, 현재 제한을 확인합니다. 검토한 가치와 실제 실현 성과를 구분합니다.',
  X01: '공유 비용을 중복 계산하지 않고 현금·공수·품질 제약을 확인합니다. 조합 선택은 개별 승인과 구분합니다.',
  X02: '가격·수요·지원 비용의 가정과 고정 매출 근거를 확인합니다. 서비스 기간 매출과 받은 현금의 인식 정책을 구분합니다.',
  ANALYSIS:
    '공개 모델·GPU·가격 자료를 비교합니다. 출처·기준일·벤치마크 적용 범위와 참고 가정을 확인합니다.',
  main: '모델·하드웨어·업무 조건을 비교하고 계산 기준과 단위를 확인합니다. 저장한 결과는 해당 조건의 고정 기록입니다.',
}
const guideTitles = {
  D01: '결정 현황',
  D02: '안건 검토',
  D03: '결정·승인',
  D04: '실행·성과',
  X01: '투자 조합',
  X02: '상품 경제성',
  ANALYSIS: '공개 자료 분석',
  main: 'Main 비용 계산',
}
const guideSteps = {
  D01: [
    '조직과 조회 범위를 확인합니다.',
    '우선 확인할 안건의 이유와 기한을 읽습니다.',
    '관련 안건을 열어 고정 평가와 제한 조건을 확인합니다.',
  ],
  D02: [
    '안건과 비교할 평가를 선택하고 기간·통화·비용 범위를 확인합니다.',
    '대안별 비용과 품질·용량 조건을 비교하고 근거 상세를 엽니다.',
    '고정 평가의 결정·승인 화면으로 이동해 현재 선택 상태를 확인합니다.',
  ],
  D03: [
    '고정 평가와 현재 선택이 같은 평가인지 확인합니다.',
    '선택·보류·기각의 이유와 가능한 처리 조건을 확인합니다.',
    '권한이 허용하는 투자 승인·예산 배정에서 한도와 프로젝트 기준을 확인한 뒤 해당 명령을 실행합니다.',
  ],
  D04: [
    '현재 선택과 적용 계획의 범위를 확인합니다.',
    '고정 비교 자료를 선택해 계획·관측과 현재 제한을 확인합니다.',
    '고정 가치 귀속과 후속 검토를 확인하고 허용된 비교 CSV를 내려받습니다.',
  ],
  X01: [
    '같은 범위의 개별 대안과 조합 후보를 확인합니다.',
    '공유 비용과 현금·공수·품질 제약의 충족 여부를 비교합니다.',
    '조합의 고정 평가를 검토하고 결정·승인에서 현재 선택과 개별 승인 상태를 확인합니다.',
  ],
  X02: [
    '고정 상품 계획과 가격·수요·지원 비용의 조건을 확인합니다.',
    '매출 인식 정책을 선택하고 같은 범위의 매출 근거를 확인합니다.',
    '매출 자료를 선택·고정하거나 갱신한 뒤 수익과 제한 사유를 확인합니다.',
  ],
  ANALYSIS: [
    '모델·GPU·가격 탭에서 비교할 자료를 선택합니다.',
    '출처와 기준일을 열어 가격 단위·지역·벤치마크 조건을 확인합니다.',
    '참고 가정과 확인하지 못한 범위를 읽고 같은 기준의 자료를 비교합니다.',
  ],
  main: [
    '모델·하드웨어와 업무 조건을 선택합니다.',
    '계산 결과의 단위와 포함 비용·가정을 비교합니다.',
    '필요한 결과를 저장하고 저장 당시 조건을 다시 확인합니다.',
  ],
}
function internalHref(value?: string) {
  return value?.startsWith('/') && !value.startsWith('//') && !/[\\\u0000-\u0020]/.test(value)
    ? value
    : undefined
}
function ToolIcon({ kind }: { kind: 'bell' | 'book' | 'start' | 'theme' }) {
  const path = {
    bell: 'M6 8a6 6 0 0 1 12 0v6l2 3H4l2-3V8m4 12h4',
    book: 'M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3V4m9 2v15',
    start: 'M5 4h14v16H5V4m4 5h6m-6 4h6m-6 4h3',
    theme: 'M20 15a8 8 0 0 1-11-11 8 8 0 1 0 11 11',
  }[kind]
  return (
    <svg
      aria-hidden="true"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  )
}

export function AcpHeaderTools(props: AcpHeaderToolsProps) {
  const [panel, setPanel] = useState<{
    kind: 'notifications' | 'start' | 'guide'
    scope: string
  } | null>(null)
  const [help, setHelp] = useState(false)
  const [theme, setTheme] = useState<AcpTheme>('light')
  const [themeError, setThemeError] = useState(false)
  const origin = useRef<HTMLButtonElement | null>(null)
  const heading = useRef<HTMLHeadingElement | null>(null)
  const id = useId()
  const [previousScope, setPreviousScope] = useState(props.scopeKey)
  if (previousScope !== props.scopeKey) {
    setPreviousScope(props.scopeKey)
    setPanel(null)
    setHelp(false)
  }
  const active = panel?.scope === props.scopeKey ? panel.kind : null
  useEffect(() => {
    const sync = () => {
      const current = document.documentElement.dataset.theme
      if (current === 'light' || current === 'dark') setTheme(current)
    }
    if (!document.documentElement.dataset.theme) {
      let saved: string | null = null
      try {
        saved = localStorage.getItem(THEME_STORAGE_KEY)
      } catch {}
      document.documentElement.dataset.theme = resolveAcpTheme(
        saved,
        window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false,
      )
    }
    const media = window.matchMedia?.('(prefers-color-scheme: dark)')
    const systemChange = () => {
      try {
        const saved = localStorage.getItem(THEME_STORAGE_KEY)
        if (saved === 'light' || saved === 'dark') return
      } catch {
        return
      }
      document.documentElement.dataset.theme = resolveAcpTheme(null, media?.matches ?? false)
      sync()
    }
    sync()
    window.addEventListener(ACP_THEME_EVENT, sync)
    media?.addEventListener('change', systemChange)
    return () => {
      window.removeEventListener(ACP_THEME_EVENT, sync)
      media?.removeEventListener('change', systemChange)
    }
  }, [])
  useEffect(() => {
    if (active) heading.current?.focus()
  }, [active])
  const close = () => {
    setPanel(null)
    setHelp(false)
    origin.current?.focus()
  }
  const open = (kind: 'notifications' | 'start' | 'guide', trigger: HTMLButtonElement) => {
    if (active === kind) {
      close()
      return
    }
    origin.current = trigger
    setHelp(false)
    setPanel({ kind, scope: props.scopeKey })
    if (kind === 'notifications') props.onOpenNotifications?.()
  }
  const data = props.notifications?.scopeKey === props.scopeKey ? props.notifications : undefined
  const title =
    active === 'notifications' ? '알림' : active === 'start' ? '시작 안내' : '사용 가이드'
  return (
    <div
      className={styles.tools}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          close()
        }
      }}
    >
      <button
        type="button"
        aria-expanded={active === 'notifications'}
        aria-controls={id}
        onClick={(event) => open('notifications', event.currentTarget)}
      >
        <ToolIcon kind="bell" />
        알림
      </button>
      <div className={styles.desktopHelp}>
        <button
          type="button"
          aria-expanded={active === 'start'}
          aria-controls={id}
          onClick={(event) => open('start', event.currentTarget)}
        >
          <ToolIcon kind="start" />
          시작 안내
        </button>
        <button
          type="button"
          aria-expanded={active === 'guide'}
          aria-controls={id}
          onClick={(event) => open('guide', event.currentTarget)}
        >
          <ToolIcon kind="book" />
          사용 가이드
        </button>
      </div>
      <div className={styles.mobileHelp}>
        <button
          type="button"
          aria-expanded={help}
          onClick={(event) => {
            origin.current = event.currentTarget
            setHelp(!help)
          }}
        >
          도움말
        </button>
        {help && (
          <div className={styles.helpMenu}>
            <button type="button" onClick={() => origin.current && open('start', origin.current)}>
              시작 안내
            </button>
            <button type="button" onClick={() => origin.current && open('guide', origin.current)}>
              사용 가이드
            </button>
          </div>
        )}
      </div>
      <button
        type="button"
        aria-describedby={`${id}-theme`}
        onClick={() => {
          const next = theme === 'light' ? 'dark' : 'light'
          try {
            if (!applyAcpTheme(next, document.documentElement, localStorage)) {
              setThemeError(true)
              return
            }
          } catch {
            setThemeError(true)
            return
          }
          setTheme(next)
          setThemeError(false)
          window.dispatchEvent(new Event(ACP_THEME_EVENT))
        }}
      >
        <ToolIcon kind="theme" />
        {theme === 'light' ? '다크 모드' : '라이트 모드'}
      </button>
      <span id={`${id}-theme`} className={styles.visuallyHidden}>
        현재 {theme === 'light' ? '라이트' : '다크'} 모드
      </span>
      {themeError && (
        <span role="status">테마 선택을 저장할 수 없어 현재 모드를 유지했습니다.</span>
      )}
      {active && (
        <aside id={id} className={styles.panel} aria-labelledby={`${id}-title`}>
          <div className={styles.panelHeading}>
            <h2 ref={heading} tabIndex={-1} id={`${id}-title`}>
              {title}
            </h2>
            <button type="button" onClick={close} aria-label={`${title} 닫기`}>
              닫기
            </button>
          </div>
          {active === 'notifications' && (
            <>
              {!data && (
                <p>
                  {props.mode === 'main'
                    ? '이 화면에는 연결된 알림 목록이 없습니다. Enterprise에서 현재 조직의 확인할 작업을 조회합니다.'
                    : '현재 조직의 알림 자료를 기다리고 있습니다.'}
                </p>
              )}
              {data?.status === 'loading' && <p role="status">알림을 조회하고 있습니다.</p>}
              {data?.status === 'error' && (
                <>
                  <p role="alert">{data.message ?? '알림을 조회하지 못했습니다.'}</p>
                  {props.onRetryNotifications && (
                    <button type="button" onClick={props.onRetryNotifications}>
                      다시 조회
                    </button>
                  )}
                </>
              )}
              {(data?.status === 'restricted' || data?.status === 'unavailable') && (
                <p>
                  {data.message ??
                    (data.status === 'restricted'
                      ? '현재 알림 자료에 접근할 수 없습니다.'
                      : '이 화면에는 연결된 알림 목록이 없습니다.')}
                </p>
              )}
              {data?.status === 'ready' && data.message && <p>{data.message}</p>}
              {data?.status === 'ready' &&
                (data.items.length ? (
                  <ul>
                    {data.items.map((item) => (
                      <li key={item.id}>
                        <strong>{item.title}</strong>
                        <p>{item.reason}</p>
                        {item.occurredAt && <p>확인 시각: {item.occurredAt}</p>}
                        {item.dueAt && <p>기한: {item.dueAt}</p>}
                        {internalHref(item.href) && (
                          <a href={internalHref(item.href)}>
                            {item.actionLabel ?? '관련 작업 확인'}
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>현재 조회 범위에서 확인할 알림이 없습니다.</p>
                ))}
              <p className={styles.note}>
                알림 조회는 승인이나 실행 완료를 뜻하지 않습니다. 읽음 집계는 제공하지 않습니다.
                시각은 원문 ISO 표기이며 Z는 UTC, +09:00은 한국 표준시입니다. 표시 방식은 기한의
                효력을 바꾸지 않습니다.
              </p>
            </>
          )}
          {active === 'start' && (
            <>
              <ol>
                {(props.screen === 'ANALYSIS'
                  ? guideSteps.ANALYSIS
                  : [
                      '현재 조직과 읽기·처리 권한을 확인합니다.',
                      'ACP 자료 연결 상태와 업무 매핑을 확인합니다.',
                      '기간·통화·공개 참조와 적용 정책을 확인합니다.',
                      '품질 조건과 승인 조건을 확인합니다.',
                      '안건을 검토하고 고정 평가를 확인합니다.',
                    ]
                ).map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <p>
                안내를 읽어도 조직 설정이나 준비 상태는 바뀌지 않습니다. 자료의 출처와 확인 범위는
                자료 근거에서 확인합니다.
              </p>
              {props.mode === 'main' && (
                <p>Main에서는 기존 모델·하드웨어·업무 계산과 저장 흐름을 사용합니다.</p>
              )}
            </>
          )}
          {active === 'guide' && (
            <>
              <p>{guides[props.screen]}</p>
              <ol>
                {guideSteps[props.screen].map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              {internalHref(props.guideHref) ? (
                <a href={internalHref(props.guideHref)}>전체 사용 가이드</a>
              ) : (
                <details>
                  <summary>전체 사용 가이드</summary>
                  <dl>
                    {Object.entries(guides).map(([key, text]) => (
                      <div key={key}>
                        <dt>{guideTitles[key as keyof typeof guideTitles]}</dt>
                        <dd>{text}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              )}
            </>
          )}
        </aside>
      )}
    </div>
  )
}
