'use client'

import { useState } from 'react'
import type { OverviewScreenDto } from '@/application/enterprise/dtos/demo-screens'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenLink,
  ScreenTable,
  formatScreenAmount as amount,
} from './screen-primitives'
import styles from './screens.module.css'

export interface OverviewFilters {
  readonly query: string
  readonly status: string
  readonly role: string
}
export function OverviewScreen({
  dto,
  onFilterChange,
  onOpenItem,
  onMemoChange,
}: {
  readonly dto: OverviewScreenDto
  readonly onFilterChange?: (filter: OverviewFilters) => void
  readonly onOpenItem?: (id: string) => void
  readonly onMemoChange?: (id: string, value: string) => void
}) {
  const [filter, setFilter] = useState<OverviewFilters>({ query: '', status: 'all', role: 'all' })
  const [selectedId, setSelectedId] = useState(dto.selectedId)
  const [memo, setMemo] = useState('')
  const demo = dto.context.dataMode === 'demo'
  const portfolio = dto.portfolio
  function change(next: Partial<OverviewFilters>) {
    const value = { ...filter, ...next }
    setFilter(value)
    onFilterChange?.(value)
  }
  if (dto.state !== 'ready')
    return (
      <ScreenPanel
        title={
          dto.state === 'loading'
            ? '검토 항목을 불러오는 중입니다'
            : dto.state === 'forbidden'
              ? '조회 권한이 필요합니다'
              : dto.state === 'error'
                ? '검토 항목을 불러오지 못했습니다'
                : '검토할 투자 묶음이 없습니다'
        }
      >
        <p>
          {dto.state === 'forbidden'
            ? '허용된 대상과 권한을 담당자에게 확인해 주세요.'
            : '기간·한도·후보를 준비하거나 합성 예시를 명시적으로 선택해 주세요.'}
        </p>
      </ScreenPanel>
    )
  const items = dto.items.filter(
    (item) =>
      item.name.includes(filter.query) &&
      (filter.status === 'all' || item.kind === filter.status) &&
      (filter.role === 'all' || item.role === filter.role),
  )
  const selected = dto.items.find((item) => item.id === selectedId)
  return (
    <div className={`${styles.twoColumns} ${styles.overviewColumns}`}>
      <ScreenPanel title="검토가 필요한 투자 안건">
        <p>선택한 기간과 역할에 따라 검토가 필요한 투자 안건을 확인하고, 세부 내용을 검토하세요.</p>
        <div className={styles.filters}>
          <label>
            검토 상태
            <select
              value={filter.status}
              onChange={(event) => change({ status: event.target.value })}
            >
              <option value="all">전체</option>
              <option value="portfolio">투자 묶음</option>
              <option value="quality">품질 확인</option>
              <option value="resource">공통 기반</option>
              <option value="service">업무</option>
              <option value="decision">의사결정 안건</option>
            </select>
          </label>
          <label>
            담당 역할
            <select value={filter.role} onChange={(event) => change({ role: event.target.value })}>
              <option value="all">전체</option>
              {[...new Set(dto.items.map((item) => item.role))].map((role) => (
                <option key={role}>{role}</option>
              ))}
            </select>
          </label>
          <label>
            안건명으로 검색
            <input
              value={filter.query}
              onChange={(event) => change({ query: event.target.value })}
              placeholder="안건명으로 검색"
            />
          </label>
        </div>
        <ScreenTable
          label="검토가 필요한 투자 안건"
          headings={[
            '선택',
            '안건명 (구성)',
            '구분',
            '현재 대안',
            '예산 한도',
            '엔지니어 시간',
            '검토 상태',
            '기한',
            '다음 액션',
          ]}
        >
          {items.map((item) => (
            <tr key={item.id} className={selectedId === item.id ? styles.selected : undefined}>
              <td>
                <input
                  type="radio"
                  name="enterprise-overview-item"
                  aria-label={`${item.name} 상세 선택`}
                  checked={selectedId === item.id}
                  onChange={() => setSelectedId(item.id)}
                />
              </td>
              <th scope="row">
                {item.name}
                {demo && item.kind === 'portfolio' && <small>실증 후보 3건 · 공통 기반 1건</small>}
              </th>
              <td>
                <span className={styles.pill}>
                  {item.kind === 'portfolio'
                    ? '투자 묶음'
                    : item.kind === 'quality'
                      ? '실증 후보'
                      : item.kind === 'resource'
                        ? '공통 기반'
                        : item.kind === 'service'
                          ? '업무'
                          : '의사결정 안건'}
                </span>
              </td>
              <td className={styles.number}>
                {item.cash ? `${amount(item.cash.amount)}원` : '미확인'}
              </td>
              <td className={styles.number}>
                {item.kind === 'portfolio' && portfolio
                  ? `${amount(portfolio.budgetLimit.amount)}원`
                  : item.kind === 'quality' || item.kind === 'resource'
                    ? '해당 없음'
                    : '미확인'}
              </td>
              <td className={styles.number}>
                {item.humanHours ? `${item.humanHours}시간` : '미확인'}
              </td>
              <td>
                <span className={styles.pill}>
                  {demo && item.kind === 'portfolio' && portfolio
                    ? `예산 ${amount(portfolio.current.budgetDifference.amount)}원 초과`
                    : item.status}
                </span>
              </td>
              <td className={styles.deadline}>{item.deadline ?? '미정'}</td>
              <td className={styles.rowAction}>
                {onOpenItem ? (
                  <button
                    type="button"
                    className={styles.button}
                    onClick={() => onOpenItem(item.id)}
                  >
                    {item.kind === 'portfolio' ? '투자 검토 열기' : '상세 보기'}
                  </button>
                ) : (
                  <ScreenLink href={item.href} primary={item.kind === 'portfolio'}>
                    {item.kind === 'portfolio' ? '투자 검토 열기' : '상세 보기'}
                  </ScreenLink>
                )}
              </td>
            </tr>
          ))}
        </ScreenTable>
        {items.length === 0 && <p className={styles.empty}>조건에 맞는 검토 항목이 없습니다.</p>}
        <p>
          <strong>검토 항목 {items.length}건</strong>
        </p>
      </ScreenPanel>
      <ScreenPanel title={demo ? '선택한 투자 묶음 상세' : '선택한 검토 대상 상세'}>
        {selected ? (
          <>
            <h3>{selected.name}</h3>
            <span className={styles.pill}>{selected.status}</span>
            {selected.kind === 'portfolio' && portfolio ? (
              <dl className={styles.definition}>
                <div>
                  <dt>구성</dt>
                  <dd>실증 후보 3건, 공통 기반 1건</dd>
                </div>
                <div>
                  <dt>현재 대안 (B+C+S)</dt>
                  <dd>{amount(portfolio.current.cash.amount)}원</dd>
                </div>
                <div>
                  <dt>예산 한도</dt>
                  <dd>{amount(portfolio.budgetLimit.amount)}원</dd>
                </div>
                <div>
                  <dt>초과 금액</dt>
                  <dd className={styles.over}>
                    {amount(portfolio.current.budgetDifference.amount)}원
                  </dd>
                </div>
                <div>
                  <dt>엔지니어 시간</dt>
                  <dd>
                    {portfolio.current.humanHours}시간 (한도 {portfolio.humanHoursLimit}
                    시간)
                  </dd>
                </div>
                <div>
                  <dt>담당 역할</dt>
                  <dd>{selected.role}</dd>
                </div>
              </dl>
            ) : (
              <p>
                {selected.kind === 'quality' || selected.kind === 'resource'
                  ? '투자 금액은 해당 없음입니다. 자료를 확인하기 위한 별도 후속 항목입니다.'
                  : '아직 연결된 투자 조합 없음 · 원가·공수 자료 미입수'}
              </p>
            )}
            <label className={styles.form}>
              검토 메모
              <textarea
                maxLength={500}
                value={memo}
                placeholder="검토 중인 내용을 입력하세요."
                onChange={(event) => {
                  setMemo(event.target.value)
                  onMemoChange?.(selected.id, event.target.value)
                }}
              />
            </label>
            <p>{memo.length} / 500 · 메모는 현재 화면의 초안입니다.</p>
            <ScreenNotice title={demo ? '품질 자료 확인 필요' : '자료 연결 미입수'}>
              {demo
                ? '고객 실행·성과를 확인한 자료가 아닙니다. 모든 수치는 합성 시연 자료입니다.'
                : '해당 업무·안건의 원가, 완료 기준과 측정 자료를 연결해야 합니다.'}
            </ScreenNotice>
            <div className={styles.actions}>
              {onOpenItem ? (
                <button
                  className={styles.primary}
                  type="button"
                  onClick={() => onOpenItem(selected.id)}
                >
                  {selected.kind === 'portfolio' ? '투자 검토 열기' : '상세 보기'}
                </button>
              ) : (
                <ScreenLink href={selected.href} primary>
                  {selected.kind === 'portfolio' ? '투자 검토 열기' : '상세 보기'}
                </ScreenLink>
              )}
              <button type="button" disabled className={styles.button}>
                초안으로 저장 · 서버 미연결
              </button>
            </div>
          </>
        ) : (
          <p>목록에서 검토 항목을 선택해 주세요.</p>
        )}
      </ScreenPanel>
    </div>
  )
}
