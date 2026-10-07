'use client'

import { useState, type CSSProperties, type KeyboardEvent } from 'react'
import type {
  DemoPortfolioCode,
  PortfolioScreenDto,
  PortfolioScreenSummaryDto,
} from '@/application/enterprise/dtos/portfolio-screen'
import { EnterpriseIcon } from './enterprise-shell'
import styles from './portfolio-screen.module.css'

function amount(value: string) {
  const [integer, fraction] = value.split('.')
  return `${integer!.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${fraction ? `.${fraction}` : ''}`
}
interface PortfolioScreenProps {
  readonly dto: PortfolioScreenDto
  readonly onToggle: (code: DemoPortfolioCode) => void
  readonly onSelectAll: (selected: boolean) => void
  readonly onLoadComparison: () => void
  readonly query?: string
  readonly onQueryChange?: (query: string) => void
  readonly onSaveReview?: () => void
  readonly canSaveReview?: boolean
  readonly saving?: boolean
}
function SelectionSummary({
  summary,
  comparison,
  onLoad,
}: {
  readonly summary: PortfolioScreenSummaryDto
  readonly comparison?: boolean
  readonly onLoad?: () => void
}) {
  const title = `${comparison ? '비교 대안' : '현재 선택안'} (${summary.codes.join(' + ') || '선택 없음'})`
  return (
    <section className={styles.selectionSummary} aria-label={title}>
      <h3>{title}</h3>
      <div className={styles.quality}>
        <EnterpriseIcon name="warning" />
        {summary.qualityStatus === 'unknown' ? '품질 자료 확인 필요' : '품질 제약 확인'} · 승인 전
      </div>
      <dl>
        <div>
          <dt>총 예상 비용</dt>
          <dd
            className={summary.budgetStatus === 'violated' ? styles.over : undefined}
            data-confirm="synthetic"
          >
            {amount(summary.cash.amount)}원
          </dd>
        </div>
        <div>
          <dt>총 엔지니어 시간</dt>
          <dd data-confirm="synthetic">{summary.humanHours}시간</dd>
        </div>
        <div>
          <dt>선택 과제 수</dt>
          <dd>
            {summary.codes.length}개{summary.codes.includes('S') ? ' (공통 1개 포함)' : ''}
          </dd>
        </div>
      </dl>
      {comparison && (
        <button
          type="button"
          data-testid="enterprise-load-reference"
          className={styles.load}
          onClick={onLoad}
        >
          대안으로 불러오기
        </button>
      )}
    </section>
  )
}

export function PortfolioScreen({
  dto,
  onToggle,
  onSelectAll,
  onLoadComparison,
  query: controlledQuery,
  onQueryChange,
  onSaveReview,
  canSaveReview = false,
  saving = false,
}: PortfolioScreenProps) {
  const [localQuery, setLocalQuery] = useState('')
  const query = controlledQuery ?? localQuery
  const setQuery = onQueryChange ?? setLocalQuery
  const [constraint, setConstraint] = useState('budget')
  const [evidenceCode, setEvidenceCode] = useState<DemoPortfolioCode>('B')
  const [evidenceTab, setEvidenceTab] = useState<'cost' | 'quality'>('cost')
  const rows = dto.rows.filter((row) => `${row.name} ${row.description}`.includes(query.trim()))
  const selected = dto.rows.filter((row) => row.selected)
  const over = dto.current.budgetExceeded
  const budgetPercent = dto.current.budgetUsagePercent
  const hoursPercent = dto.current.humanUsagePercent
  const selectedEvidence = dto.rows.find((row) => row.code === evidenceCode)!
  const evidence = dto.evidence.filter(
    (item) => item.code === evidenceCode && (evidenceTab === 'cost' || item.state === 'missing'),
  )
  const qualityEvidenceCount = dto.evidence.filter(
    (item) => item.code === evidenceCode && item.state === 'missing',
  ).length
  function changeEvidenceTab(event: KeyboardEvent<HTMLButtonElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next =
      event.key === 'Home'
        ? 'cost'
        : event.key === 'End'
          ? 'quality'
          : evidenceTab === 'cost'
            ? 'quality'
            : 'cost'
    setEvidenceTab(next)
    document.getElementById(`enterprise-evidence-${next}`)?.focus()
  }
  return (
    <>
      <div className={styles.workspace}>
        <aside className={styles.constraints} aria-label="투자 조합 제약 조건">
          <h2>검토할 제약 조건 선택</h2>
          <fieldset className={styles.constraintOptions}>
            <legend className={styles.srOnly}>강조할 제약 조건</legend>
            {[
              ['budget', '예산 한도', '초기 실증 예산 범위 내 배분 여부'],
              ['people', '엔지니어 투입 시간', '가용 인력 시간 내 배분 여부'],
              ['required', '필수 포함 항목', '공통 기반 등 필수 항목 포함 여부'],
              ['quality', '품질·자료 준비 상태', '검증에 필요한 근거 자료 확보 여부'],
            ].map(([id, label, detail]) => (
              <label key={id}>
                <input
                  type="radio"
                  name="enterprise-constraint"
                  checked={constraint === id}
                  onChange={() => setConstraint(id!)}
                  value={id}
                />
                <span>
                  <strong>{label}</strong>
                  <small>{detail}</small>
                </span>
              </label>
            ))}
          </fieldset>
          <section className={styles.constraintSummary} aria-label="선택한 조합 현황">
            <h3>선택한 조합 현황</h3>
            <div className={styles.budgetLabel}>
              <strong>예산 사용 현황</strong>
              <span>
                {amount(dto.budgetLimit.amount)}원<small>(예산 한도)</small>
              </span>
            </div>
            <div
              className={styles.bar}
              role="img"
              aria-label={`예산 ${budgetPercent}% 사용`}
              style={
                {
                  '--used': `${dto.current.budgetBarFillPercent}%`,
                  '--limit': `${dto.current.budgetBarLimitPercent}%`,
                } as CSSProperties
              }
            >
              <span className={styles.budgetFill} />
              <i />
            </div>
            <p className={`${styles.budgetWarning} ${over ? styles.over : ''}`}>
              {over
                ? `예산 ${amount(dto.current.budgetDifference.amount)}원 초과`
                : '예산 한도 내 선택안'}
            </p>
            <p className={styles.values} data-confirm="synthetic">
              {amount(dto.current.cash.amount)}원 / {amount(dto.budgetLimit.amount)}원 (
              {budgetPercent}%)
            </p>
            <div className={styles.peopleSummary}>
              <strong>엔지니어 투입 시간</strong>
              <div
                className={styles.bar}
                role="img"
                aria-label={`엔지니어 시간 ${hoursPercent}% 사용`}
                style={
                  {
                    '--used': `${dto.current.humanBarFillPercent}%`,
                    '--limit': '100%',
                  } as CSSProperties
                }
              >
                <span className={styles.peopleFill} />
              </div>
              <p className={styles.values} data-confirm="synthetic">
                {dto.current.humanHours}시간 / {dto.humanHoursLimit}시간 ({hoursPercent}%)
              </p>
            </div>
            <div className={styles.sharedNote}>
              <EnterpriseIcon name="info" />
              <div>
                <strong>
                  공통 기반{' '}
                  {dto.current.sharedSourceCount > 0
                    ? `${dto.current.sharedSourceCount}개 포함`
                    : '미포함'}
                </strong>
                <p>
                  {dto.current.sharedSourceCount > 0
                    ? '사내 문서 검색, 개발 업무 지원에 필수인 공통 평가 기반이 포함되어 있으며, 비용은 1회만 계산됩니다.'
                    : '공통 평가 기반의 비용 원천이 포함되지 않았습니다. 선택 과제의 의존 관계를 확인해 주세요.'}
                </p>
              </div>
            </div>
            {dto.current.missingDependencyCodes.length > 0 && (
              <p className={styles.dependencyWarning} role="alert">
                필수 공통 기반 {dto.current.missingDependencyCodes.join(', ')}가 선택되지
                않았습니다.
              </p>
            )}
          </section>
        </aside>
        <section className={styles.candidatePanel} aria-labelledby="enterprise-candidate-title">
          <div className={styles.candidateHeader}>
            <div>
              <h2 id="enterprise-candidate-title">후보 과제 및 현재 선택안</h2>
              <p>선택한 제약 조건에 영향을 받는 과제들이 강조되어 표시됩니다.</p>
            </div>
            <div className={styles.tableTools}>
              <label className={styles.search}>
                <span className={styles.srOnly}>과제명, 설명으로 검색</span>
                <input
                  data-testid="enterprise-candidate-search"
                  placeholder="과제명, 설명으로 검색"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                <EnterpriseIcon name="search" />
              </label>
              <button
                type="button"
                disabled
                className={styles.columns}
                title="이 시연은 모든 항목을 표시합니다."
              >
                표시 항목
                <EnterpriseIcon name="chevron" />
              </button>
            </div>
          </div>
          <div
            className={styles.tableScroll}
            role="region"
            aria-label="투자 후보 표 가로 스크롤"
            tabIndex={0}
          >
            <table className={styles.table} aria-label="투자 후보 과제">
              <colgroup>
                {[
                  'select',
                  'code',
                  'name',
                  'description',
                  'cash',
                  'hours',
                  'evidence',
                  'status',
                ].map((key) => (
                  <col key={key} className={styles[`column${key}`]} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">
                    <input
                      type="checkbox"
                      aria-label="후보 전체 선택"
                      checked={selected.length === dto.rows.length}
                      onChange={(event) => onSelectAll(event.target.checked)}
                    />
                  </th>
                  <th scope="col">구분</th>
                  <th scope="col">과제명</th>
                  <th scope="col">설명</th>
                  <th scope="col" className={styles.number}>
                    예상 비용 (원)
                  </th>
                  <th scope="col" className={styles.number}>
                    엔지니어 시간
                    <br />
                    (시간)
                  </th>
                  <th scope="col">주요 근거 자료</th>
                  <th scope="col">선택 사유 / 상태</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.code}
                    className={`${row.selected ? styles.selectedRow : ''} ${row.code === 'S' ? styles.sharedRow : ''}`}
                  >
                    <td>
                      <label className={styles.checkboxTarget}>
                        <input
                          type="checkbox"
                          aria-label={`${row.code} ${row.name} 선택`}
                          checked={row.selected}
                          onChange={() => onToggle(row.code)}
                        />
                      </label>
                    </td>
                    <td className={styles.code}>{row.code}</td>
                    <th scope="row">{row.name}</th>
                    <td className={styles.description}>{row.description}</td>
                    <td className={styles.number} data-confirm="synthetic">
                      <span className={styles.mobileFieldLabel}>예상 비용 (원) </span>
                      {amount(row.cash.amount)}
                    </td>
                    <td className={styles.number} data-confirm="synthetic">
                      <span className={styles.mobileFieldLabel}>엔지니어 시간 </span>
                      {row.humanHours}
                    </td>
                    <td>
                      <button
                        className={styles.evidenceLink}
                        type="button"
                        onClick={() => {
                          setEvidenceCode(row.code)
                          setEvidenceTab('cost')
                        }}
                      >
                        원가·계약 근거 ({row.evidenceCount}건)
                      </button>
                    </td>
                    <td className={styles.selectionState}>
                      {row.selected ? (
                        <span className={styles.selectedPill}>선택됨</span>
                      ) : (
                        <span>미선택</span>
                      )}
                      <small>
                        {row.code === 'S'
                          ? 'B, C에 필수 (1회만 계산)'
                          : row.dependencyCodes.length > 0
                            ? '공통 기반 필요'
                            : '-'}
                      </small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && (
              <p className={styles.empty}>검색 결과가 없습니다. 검색어를 바꾸거나 지워주세요.</p>
            )}
          </div>
          <div className={styles.selectionActions}>
            <button
              type="button"
              className={styles.save}
              disabled={!onSaveReview || !canSaveReview || saving}
              onClick={onSaveReview}
              title={
                onSaveReview ? '이 브라우저의 합성 시연에만 저장합니다.' : dto.actions.save.reason
              }
            >
              {onSaveReview
                ? '+ 선택한 항목으로 시연 검토안 저장'
                : '+ 선택한 항목으로 새 대안 저장'}
            </button>
            <span>
              {selected.length}개 항목 선택됨 (
              {selected.map((row) => row.code).join(', ') || '없음'})
            </span>
            <button
              type="button"
              className={styles.clear}
              onClick={() => onSelectAll(false)}
              disabled={selected.length === 0}
            >
              선택 해제
            </button>
          </div>
          <div className={styles.comparison} aria-live="polite">
            <SelectionSummary summary={dto.current} />
            <SelectionSummary summary={dto.comparison} comparison onLoad={onLoadComparison} />
            <aside className={styles.budgetCallout}>
              <h3>
                <EnterpriseIcon name="warning" />
                {over ? '예산 한도 초과' : '예산 한도 확인'}
              </h3>
              {!selectedEvidence.selected && (
                <p className={styles.evidenceEmpty}>선택 조합에서 제외된 후보의 합성 근거입니다.</p>
              )}
              <p>
                현재 선택안은 예산을{' '}
                <strong>
                  {over
                    ? `${amount(dto.current.budgetDifference.amount)}원 초과`
                    : '초과하지 않습니다'}
                </strong>
                {over ? '합니다.' : '.'}
              </p>
              <p>
                {over
                  ? '선택 항목을 조정하거나, 예산 한도 상향이 필요한지 검토해 주세요.'
                  : '품질 자료와 필수 기반을 함께 확인해 주세요.'}
              </p>
            </aside>
          </div>
        </section>
        <section className={styles.evidencePanel} aria-labelledby="enterprise-evidence-title">
          <div className={styles.evidenceHeader}>
            <h2 id="enterprise-evidence-title">선택된 과제의 근거 자료 미리보기</h2>
            <div>
              <button type="button" disabled>
                자료 전체보기 <span aria-hidden="true">↗</span>
              </button>
              <button
                type="button"
                disabled
                className={styles.request}
                title="서버 요청 기능이 연결되지 않았습니다."
              >
                자료 부족 항목 보완 요청
              </button>
            </div>
          </div>
          <div className={styles.evidenceBody}>
            <nav className={styles.evidenceNavigation} aria-label="근거 과제">
              {selected.map((row) => (
                <button
                  key={row.code}
                  type="button"
                  onClick={() => setEvidenceCode(row.code)}
                  aria-current={row.code === evidenceCode ? 'true' : undefined}
                >
                  <span>{row.code}</span>
                  {row.name}
                </button>
              ))}
              {selected.length === 0 && <p>선택한 과제가 없습니다.</p>}
            </nav>
            <div className={styles.evidenceDetail}>
              <h3>
                <span>{evidenceCode}</span>
                {selectedEvidence.name}
              </h3>
              <div className={styles.evidenceTabs} role="tablist" aria-label="합성 근거 자료 종류">
                <button
                  id="enterprise-evidence-cost"
                  type="button"
                  role="tab"
                  aria-controls="enterprise-evidence-content"
                  aria-selected={evidenceTab === 'cost'}
                  tabIndex={evidenceTab === 'cost' ? 0 : -1}
                  onKeyDown={changeEvidenceTab}
                  onClick={() => setEvidenceTab('cost')}
                >
                  원가·계약 근거 ({selectedEvidence.evidenceCount})
                </button>
                <button
                  id="enterprise-evidence-quality"
                  type="button"
                  role="tab"
                  aria-controls="enterprise-evidence-content"
                  aria-selected={evidenceTab === 'quality'}
                  tabIndex={evidenceTab === 'quality' ? 0 : -1}
                  onKeyDown={changeEvidenceTab}
                  onClick={() => setEvidenceTab('quality')}
                >
                  품질 자료 ({qualityEvidenceCount})
                </button>
              </div>
              <div
                id="enterprise-evidence-content"
                role="tabpanel"
                aria-labelledby={`enterprise-evidence-${evidenceTab}`}
                className={styles.evidenceTableScroll}
              >
                <table
                  className={styles.evidenceTable}
                  aria-label={`${selectedEvidence.name} 합성 근거 자료`}
                >
                  <thead>
                    <tr>
                      <th scope="col">자료명</th>
                      <th scope="col">유형</th>
                      <th scope="col">작성일</th>
                      <th scope="col">주요 내용</th>
                      <th scope="col">상태</th>
                    </tr>
                  </thead>
                  <tbody>
                    {evidence.map((item) => (
                      <tr key={item.name} data-confirm="synthetic">
                        <td>{item.name}</td>
                        <td>{item.type}</td>
                        <td>{item.date}</td>
                        <td>{item.detail}</td>
                        <td
                          className={item.state === 'missing' ? styles.missing : styles.confirmed}
                        >
                          <i />
                          {item.state === 'missing' ? '자료 부족' : '확인됨'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {evidence.length === 0 && (
                  <p className={styles.evidenceEmpty}>
                    이 합성 과제에는 미리보기 자료가 연결되지 않았습니다.
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
      <p className={styles.continuation}>
        <EnterpriseIcon name="chevron" />더 많은 정보 보기 (대안 비교, 검토 이력 등)
      </p>
    </>
  )
}
