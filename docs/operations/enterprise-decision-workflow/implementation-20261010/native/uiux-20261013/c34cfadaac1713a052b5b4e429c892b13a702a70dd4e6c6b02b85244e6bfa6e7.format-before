'use client'

import { useId, useState } from 'react'
import type { CashPlanScreenDto } from '@/application/enterprise/dtos/demo-screens'
import { DEMO_SCREEN_PATHS as paths } from '@/application/enterprise/dtos/screen-context'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenTable,
  ScreenLink,
  ScreenAction,
  formatScreenAmount as amount,
} from './screen-primitives'
import { PlatformTabs } from '@/presentation/components/platform/platform-tabs'
import styles from './screens.module.css'

export function ContractScreen({ dto }: { readonly dto: CashPlanScreenDto }) {
  const tabPanelId = useId()
  const tabLabels = ['현금 계획', '계약 조건', '전환 시점 분석']
  const [tab, setTab] = useState('현금 계획'),
    [transition, setTransition] = useState(''),
    [compared, setCompared] = useState(false)
  if (dto.context.dataMode !== 'demo')
    return (
      <ScreenNotice title="고객 계약 자료 연결 필요">
        계약 개정·지급 근거·효력 기간을 연결해 주세요.
      </ScreenNotice>
    )
  return (
    <div className={styles.stack}>
      <PlatformTabs
        label="계약 검토"
        items={tabLabels.map((label, index) => ({ id: String(index), label }))}
        selected={String(tabLabels.indexOf(tab))}
        onSelect={(index) => setTab(tabLabels[Number(index)]!)}
        panelId={tabPanelId}
      />
      <div
        id={tabPanelId}
        role="tabpanel"
        aria-labelledby={`${tabPanelId}-${tabLabels.indexOf(tab)}`}
        className={styles.stack}
      >
        <div className={styles.twoColumns}>
          <div className={styles.stack}>
            <ScreenNotice title="계약 가정 · 체결 전" warning>
              실제 체결 계약이나 지급이 아닌 가상 계획입니다.
            </ScreenNotice>
            <ScreenPanel title="Q4 현금 지급 타임라인 (B)">
              <p>2026년 10~12월 · S 공동 구축 비용 제외</p>
              {tab === '현금 계획' && (
                <div className={styles.timeline}>
                  {dto.schedule.map((row) => (
                    <div key={row.month}>
                      <strong>{row.month}</strong>
                      <strong>{amount(row.cash.amount)}원</strong>
                      <div>{row.detail}</div>
                    </div>
                  ))}
                </div>
              )}
              <ScreenTable
                label="B 월별 지급 계획 상세"
                headings={['월', '비용 항목', '계획 지급액', '비고']}
              >
                {dto.schedule.map((row) => (
                  <tr key={row.month}>
                    <th scope="row">{row.month}</th>
                    <td>{row.detail}</td>
                    <td className={styles.number}>{amount(row.cash.amount)}원</td>
                    <td>가정 · 미지급</td>
                  </tr>
                ))}
                <tr className={styles.total}>
                  <th scope="row">Q4 계획 지급 합계</th>
                  <td>S 제외</td>
                  <td className={styles.number}>{amount(dto.directCash.amount)}원</td>
                  <td>실제 지급 아님</td>
                </tr>
              </ScreenTable>
              <h3>기간 원가</h3>
              <ScreenNotice title="기간 원가 미산정 · 정책 확인 필요">
                미사용 약정, 잔여 의무와 향후 지급을 동일한 금액으로 취급하지 않습니다.
              </ScreenNotice>
            </ScreenPanel>
          </div>
          <div className={styles.stack}>
            <ScreenPanel title="계약 조건 (B)">
              <dl className={styles.definition}>
                <div>
                  <dt>계약 기간</dt>
                  <dd>2026-10-01 ~ 2027-01-01</dd>
                </div>
                <div>
                  <dt>해지 조건</dt>
                  <dd>미확인</dd>
                </div>
                <div>
                  <dt>갱신 조건</dt>
                  <dd>미확인</dd>
                </div>
                <div>
                  <dt>잔여 의무</dt>
                  <dd>확정 불가</dd>
                </div>
              </dl>
            </ScreenPanel>
            <ScreenPanel title="전환 시점">
              <label className={styles.form}>
                전환 시점
                <select
                  value={transition}
                  onChange={(event) => {
                    setTransition(event.target.value)
                    setCompared(false)
                  }}
                >
                  <option value="">선택하세요</option>
                  {dto.schedule.map((row) => (
                    <option key={row.month}>{row.month}</option>
                  ))}
                </select>
              </label>
              <div className={styles.actions}>
                <ScreenAction
                  onClick={() => setCompared(true)}
                  unavailable={!transition}
                  unavailableReason="전환 시점을 선택하세요."
                >
                  전환 시점 비교
                </ScreenAction>
              </div>
              {compared && (
                <ScreenNotice title="전환 현금 차이 미확인">
                  {transition} 전환의 해지·갱신 조건과 중복 운영 기간이 없어 잔여 의무와 절감액을
                  확정할 수 없습니다.
                </ScreenNotice>
              )}
            </ScreenPanel>
          </div>
        </div>
        <ScreenPanel title="후속 확인 과제">
          <ScreenTable
            label="계약 확인 과제"
            headings={['과제명', '설명', '담당', '목표일', '상태']}
          >
            <tr>
              <th scope="row">해지 조건 확인</th>
              <td>중도 해지 위약금·정산 기준 확인</td>
              <td>미정</td>
              <td>미정</td>
              <td>미시작</td>
            </tr>
            <tr>
              <th scope="row">중복 운영 기간 확인</th>
              <td>서비스 전환 기간과 비용 영향 검토</td>
              <td>미정</td>
              <td>미정</td>
              <td>미시작</td>
            </tr>
          </ScreenTable>
          <div className={styles.actions}>
            <ScreenLink href={paths.economics}>비용 명세</ScreenLink>
            <ScreenLink href={paths.portfolio}>투자 조합으로 돌아가기</ScreenLink>
          </div>
        </ScreenPanel>
      </div>
    </div>
  )
}
