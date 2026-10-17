'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import type {
  PresentationHubBootstrap,
  PresentationHubDetail,
} from '@/application/enterprise/dtos/presentation-hub'
import type { PresentationCaseListItem } from '@/application/enterprise/dtos/presentation-cases'
import type { ResultDocument3 } from '@/application/tca/documents'
import type {
  PortfolioServerEvaluation,
  TcaLedgerDetailDto,
} from '@/application/enterprise/dtos/ui-editing'
import { TcaResultDetail } from '@/presentation/enterprise/tca-result-detail'
import { PortfolioResultDetail } from '@/presentation/enterprise/portfolio-result-detail'
import { formatTcaCost } from '@/presentation/enterprise/tca-result-detail'
import { formatScreenAmount } from '@/presentation/enterprise/screen-primitives'
import {
  presentationEntries,
  presentationLabel,
  presentationScalar,
  presentationBusinessValue,
} from '@/presentation/enterprise/presentation-values'
import styles from './hub.module.css'
import { PresentationCaseEditor, presentationEditorHref } from './case-editor'
function compact(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const r = value as Record<string, unknown>
  return (
    (typeof r.amount === 'string' &&
      typeof r.currency === 'string' &&
      Object.keys(r).every((k) => ['amount', 'currency'].includes(k))) ||
    (['calculated', 'unknown', 'not_applicable'].includes(String(r.status)) &&
      (typeof r.reasonCode === 'string' ||
        (!!r.value && typeof r.value === 'object' && 'currency' in r.value) ||
        (!!r.knownPartial && typeof r.knownPartial === 'object' && 'currency' in r.knownPartial)) &&
      Object.keys(r).every((k) =>
        ['status', 'value', 'knownPartial', 'missingFields', 'reasonCode'].includes(k),
      ))
  )
}
function printSnapshot(value: unknown) {
  return JSON.stringify(value, (key, item: unknown) =>
    key === 'freshness' && item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).filter(([name]) => name !== 'generatedAt'))
      : item,
  )
}

function Values({ value, depth = 0 }: { readonly value: unknown; readonly depth?: number }) {
  const [page, setPage] = useState(1)
  if (value === null || typeof value !== 'object') return <span>{presentationScalar(value)}</span>
  if (compact(value)) {
    const r = value as Record<string, unknown>
    if (typeof r.amount === 'string')
      return (
        <span>
          {formatScreenAmount(r.amount)} {String(r.currency)}
        </span>
      )
    return <span>{formatTcaCost(value as ResultDocument3['result']['total'])}</span>
  }
  if (Array.isArray(value))
    return (
      <div>
        {value.length === 0 ? (
          <p>해당 내역이 없습니다.</p>
        ) : (
          <>
            <p>{value.length.toLocaleString('ko-KR')}개 내역</p>
            {value.slice((page - 1) * 20, page * 20).map((v, i) => (
              <div className={styles.row} key={(page - 1) * 20 + i}>
                <b>{(page - 1) * 20 + i + 1}</b>
                <Values value={v} depth={depth + 1} />
              </div>
            ))}
            {value.length > 20 && (
              <nav aria-label="내역 페이지">
                <button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                  이전 내역
                </button>
                <span>
                  {page} / {Math.ceil(value.length / 20)}
                </span>
                <button disabled={page * 20 >= value.length} onClick={() => setPage((p) => p + 1)}>
                  다음 내역
                </button>
              </nav>
            )}
          </>
        )}
      </div>
    )
  return (
    <dl className={styles.values}>
      {presentationEntries(value).map(([k, v]) => (
        <div key={k}>
          <dt>{presentationLabel(k)}</dt>
          <dd>
            {v && typeof v === 'object' && !compact(v) && depth > 1 ? (
              <details>
                <summary>{Array.isArray(v) ? `${v.length}개 내역` : '상세 보기'}</summary>
                <Values value={v} depth={depth + 1} />
              </details>
            ) : (
              <Values value={v} depth={depth + 1} />
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}
function Section({ section }: { readonly section: PresentationHubDetail['sections'][number] }) {
  const v = section.value as {
    document?: ResultDocument3 | PortfolioServerEvaluation['document']
    summary?: unknown
    revision?: unknown
    ledger?: TcaLedgerDetailDto
  }
  const business = presentationBusinessValue(section.value)
  return (
    <section className={styles.section} aria-label={section.title}>
      <h2>{section.title}</h2>
      {section.status === 403 ? (
        <p role="status">
          원문의 이용 권한이 철회되었습니다. 이 자료의 금액은 조회하거나 내보낼 수 없습니다.
        </p>
      ) : section.view === 'tca' && v.document ? (
        <TcaResultDetail
          document={v.document as ResultDocument3}
          ledger={v.ledger}
          discloseInputOrigin={false}
        />
      ) : section.view === 'portfolio' && v.document ? (
        <PortfolioResultDetail
          document={v.document as PortfolioServerEvaluation['document']}
          discloseInputOrigin={false}
        />
      ) : v.summary && v.revision ? (
        <>
          <Values value={v.summary} />
          <details>
            <summary>입력과 기준 확인</summary>
            <Values
              value={Object.fromEntries(
                Object.entries(business as object).filter(([key]) => key !== 'summary'),
              )}
            />
          </details>
        </>
      ) : (
        <Values value={business} />
      )}
    </section>
  )
}
function PresentationHubContent({ bootstrap }: { readonly bootstrap: PresentationHubBootstrap }) {
  const search = useSearchParams(),
    selected = search.get('presentationCase'),
    namespace = new URLSearchParams({
      organizationId: bootstrap.organizationId,
      dataMode: 'demo',
      presentationSession: bootstrap.sessionId,
      dataset: bootstrap.datasetVersion,
    }).toString()
  const api = '/api/enterprise/presentation?' + namespace,
    home = '/enterprise/presentation?' + namespace
  const [items, setItems] = useState<readonly PresentationCaseListItem[]>([]),
    [detail, setDetail] = useState<PresentationHubDetail | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true)
  const [family, setFamily] = useState(search.get('family') ?? ''),
    [department, setDepartment] = useState(''),
    [query, setQuery] = useState(''),
    [state, setState] = useState(''),
    [page, setPage] = useState(1),
    [outputError, setOutputError] = useState(''),
    [exporting, setExporting] = useState(false),
    [printing, setPrinting] = useState(false)
  const printController = useRef<AbortController | null>(null)
  useEffect(() => () => printController.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    const path = api + (selected ? '&case=' + encodeURIComponent(selected) : '')
    void fetch(path, { signal: controller.signal, cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw new Error(`조회하지 못했습니다 (${r.status}).`)
        const v = (await r.json()) as PresentationHubDetail & { items: PresentationCaseListItem[] }
        if (!controller.signal.aborted) {
          if (selected) setDetail(v)
          else setItems(v.items)
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : '조회하지 못했습니다.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [api, selected])
  const filtered = useMemo(
    () =>
      items.filter(
        (r) =>
          (!family || r.family === family) &&
          (!department || r.departmentKey === department) &&
          (!state || r.state === state) &&
          [r.key, r.title, r.serviceName, r.departmentName, r.conditionSummary]
            .join(' ')
            .toLocaleLowerCase('ko-KR')
            .includes(query.toLocaleLowerCase('ko-KR')),
      ),
    [items, family, department, state, query],
  )
  const change = (setter: (s: string) => void) => (v: string) => {
    setter(v)
    setPage(1)
  }
  async function download() {
    setExporting(true)
    setOutputError('')
    try {
      const response = await fetch(
        api +
          (selected
            ? '&case=' + encodeURIComponent(selected)
            : '&' + new URLSearchParams({ family, department, state, query })) +
          '&format=csv&action=export-csv',
        {
          method: 'POST',
          headers: {
            Authorization: 'Bearer synthetic-session',
            'Idempotency-Key': crypto.randomUUID(),
          },
          cache: 'no-store',
        },
      )
      if (!response.ok) throw new Error(exportFailure(response.status, 'CSV'))
      const blob = await response.blob(),
        url = URL.createObjectURL(blob),
        a = document.createElement('a')
      a.href = url
      a.download = (selected ?? 'cases') + '.csv'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      setOutputError(e instanceof Error ? e.message : 'CSV를 만들지 못했습니다.')
    } finally {
      setExporting(false)
    }
  }
  async function printCurrent() {
    printController.current?.abort()
    const controller = new AbortController()
    printController.current = controller
    setPrinting(true)
    setOutputError('')
    try {
      const report = await fetch(
        api +
          (selected
            ? '&case=' + encodeURIComponent(selected)
            : '&' + new URLSearchParams({ family, department, state, query })) +
          '&format=csv&action=export-csv',
        {
          method: 'POST',
          headers: {
            Authorization: 'Bearer synthetic-session',
            'Idempotency-Key': crypto.randomUUID(),
          },
          cache: 'no-store',
          signal: controller.signal,
        },
      )
      if (!report.ok) throw new Error(exportFailure(report.status, '인쇄'))
      await report.arrayBuffer()
      controller.signal.throwIfAborted()
      const response = await fetch(
        api + (selected ? '&case=' + encodeURIComponent(selected) : ''),
        {
          cache: 'no-store',
          signal: controller.signal,
        },
      )
      if (!response.ok)
        throw new Error(`인쇄 자료를 다시 확인하지 못했습니다 (${response.status}).`)
      const current = (await response.json()) as PresentationHubDetail & {
        items: PresentationCaseListItem[]
      }
      controller.signal.throwIfAborted()
      if (
        printSnapshot(selected ? current : current.items) !==
        printSnapshot(selected ? detail : items)
      ) {
        if (selected) setDetail(current)
        else setItems(current.items)
        throw new Error('자료가 갱신되었습니다. 바뀐 내용을 확인한 뒤 다시 인쇄해 주세요.')
      }
      window.print()
    } catch (e) {
      if (!controller.signal.aborted)
        setOutputError(
          e instanceof Error && !(e instanceof TypeError)
            ? e.message
            : '인쇄 자료를 확인하지 못했습니다. 다시 시도해 주세요.',
        )
    } finally {
      if (!controller.signal.aborted) setPrinting(false)
    }
  }
  return (
    <main className={styles.main}>
      <header>
        <a href={home}>{bootstrap.organizationName}</a>
        <span>AI 도입·운영 검토</span>
      </header>
      <div className={styles.heading}>
        <div>
          <p>업무별 분석</p>
          <h1>{detail ? `${detail.item.key} · ${detail.item.title}` : 'AI 운영 사례'}</h1>
          <p>
            {detail
              ? `${detail.item.departmentName} · ${detail.item.serviceName}`
              : '서비스·원가·품질·계약 조건을 함께 살펴보세요.'}
          </p>
        </div>
        <button
          onClick={() => void download()}
          disabled={loading || !!error || exporting || printing}
        >
          {exporting
            ? 'CSV 생성 중…'
            : search.get('edit') === '1'
              ? '기준 사례 CSV'
              : 'CSV 다운로드'}
        </button>
        {search.get('edit') === '1' ? (
          detail &&
          !loading &&
          !error && (
            <a
              className={styles.printLink}
              href={detail.item.href}
              target="_blank"
              rel="noreferrer"
              title="고정한 기준 사례를 새 탭에서 열어 인쇄합니다."
            >
              기준 사례 인쇄 화면
            </a>
          )
        ) : (
          <button
            onClick={() => void printCurrent()}
            disabled={loading || !!error || exporting || printing}
            aria-busy={printing}
          >
            {printing ? '인쇄 준비 중…' : '인쇄'}
          </button>
        )}
      </div>
      {outputError && <p role="alert">{outputError}</p>}
      {selected && (
        <nav aria-label="사례 이동">
          <a href={home}>전체 사례</a>
          {detail?.workspaceHref && <a href={detail.workspaceHref}>대안 비교·검토 기록</a>}
          {detail && presentationEditorHref(detail) && (
            <a href={presentationEditorHref(detail)!}>업무 조건 변경</a>
          )}
          <a
            href={
              home +
              '&presentationCase=' +
              encodeURIComponent(
                'CS-' +
                  selected.slice(3, 4) +
                  String((Number(selected.slice(-2)) % 6) + 1).padStart(2, '0'),
              )
            }
          >
            같은 유형의 다음 사례
          </a>
        </nav>
      )}
      {!selected && (
        <>
          <nav className={styles.families} aria-label="유형별 메뉴">
            <button
              disabled={printing}
              aria-pressed={!family}
              onClick={() => change(setFamily)('')}
            >
              전체 60
            </button>
            {bootstrap.families.map((f) => (
              <button
                key={f.key}
                disabled={printing}
                aria-pressed={family === f.key}
                onClick={() => change(setFamily)(f.key)}
              >
                {f.key} · {f.name}
              </button>
            ))}
          </nav>
          <div className={styles.filters}>
            <label>
              사례 검색
              <input
                type="search"
                disabled={printing}
                value={query}
                onChange={(e) => change(setQuery)(e.target.value)}
                placeholder="사례 번호·서비스·조건"
              />
            </label>
            <label>
              부서
              <select
                disabled={printing}
                value={department}
                onChange={(e) => change(setDepartment)(e.target.value)}
              >
                <option value="">모든 부서</option>
                {bootstrap.departments.map((d) => (
                  <option key={d.key} value={d.key}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              진행 상태
              <select
                disabled={printing}
                value={state}
                onChange={(e) => change(setState)(e.target.value)}
              >
                <option value="">모든 상태</option>
                {[...new Set(items.map((i) => i.state))].map((s) => (
                  <option key={s} value={s}>
                    {presentationLabel(s)}
                  </option>
                ))}
              </select>
            </label>
            <button
              disabled={printing}
              onClick={() => {
                setFamily('')
                setDepartment('')
                setState('')
                setQuery('')
                setPage(1)
              }}
            >
              필터 초기화
            </button>
          </div>
        </>
      )}
      {loading ? (
        <p role="status">고정 자료를 확인하고 있습니다…</p>
      ) : error ? (
        <p role="alert">
          {error} <button onClick={() => location.reload()}>다시 조회</button>
        </p>
      ) : detail ? (
        <>
          <p className={styles.summary}>{detail.item.conditionSummary}</p>
          {search.get('edit') === '1' && (
            <PresentationCaseEditor
              key={detail.item.key}
              detail={detail}
              bootstrap={bootstrap}
              home={home}
            />
          )}
          {search.get('edit') === '1' ? (
            <details>
              <summary>기준 입력·고정 평가·현재 업무 기록</summary>
              {detail.sections.map((s) => (
                <Section key={detail.item.key + ':' + s.key} section={s} />
              ))}
            </details>
          ) : (
            detail.sections.map((s) => <Section key={detail.item.key + ':' + s.key} section={s} />)
          )}
        </>
      ) : (
        <>
          <p role="status">
            총 {filtered.length}개 사례 · {page} / {Math.max(1, Math.ceil(filtered.length / 20))}{' '}
            페이지
          </p>
          <div className={styles.grid}>
            {filtered.slice((page - 1) * 20, page * 20).map((r) => (
              <a className={styles.card} key={r.key} href={home + '&presentationCase=' + r.key}>
                <span>
                  {r.key} · {presentationLabel(r.state)}
                </span>
                <h2>{r.title}</h2>
                <p>
                  {r.serviceName} · {r.departmentName}
                </p>
                <p>{r.conditionSummary}</p>
                <small>
                  검토 기간 {r.period.start.slice(0, 10)} ~ {r.period.end.slice(0, 10)}
                </small>
              </a>
            ))}
          </div>
          {filtered.length === 0 && (
            <p>조건에 맞는 사례가 없습니다. 검색어나 필터를 바꿔 주세요.</p>
          )}
          <nav aria-label="사례 페이지">
            <button disabled={printing || page === 1} onClick={() => setPage((p) => p - 1)}>
              이전
            </button>
            <button
              disabled={printing || page * 20 >= filtered.length}
              onClick={() => setPage((p) => p + 1)}
            >
              다음
            </button>
          </nav>
        </>
      )}
    </main>
  )
}

function exportFailure(status: number, output: string) {
  if (status === 503) return '원천 자료 연결이 일시적으로 끊겼습니다. 잠시 뒤 다시 시도해 주세요.'
  if (status >= 500) return `${output} 자료를 준비하지 못했습니다. 잠시 뒤 다시 시도해 주세요.`
  return `현재 이용 권한으로 ${output} 자료를 만들 수 없습니다 (${status}).`
}

export function PresentationHubClient({
  bootstrap,
}: {
  readonly bootstrap: PresentationHubBootstrap
}) {
  const query = useSearchParams()
  return (
    <PresentationHubContent
      key={bootstrap.sessionId + ':' + (query.get('presentationCase') ?? 'list')}
      bootstrap={bootstrap}
    />
  )
}
