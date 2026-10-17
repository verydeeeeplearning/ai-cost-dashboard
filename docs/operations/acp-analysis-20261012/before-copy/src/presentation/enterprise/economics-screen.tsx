'use client'

import { useId, useState } from 'react'
import type { CashPlanScreenDto } from '@/application/enterprise/dtos/demo-screens'
import { DEMO_SCREEN_PATHS as paths } from '@/application/enterprise/dtos/screen-context'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenLink,
  ScreenTable,
  formatScreenAmount as amount,
} from './screen-primitives'
import { PlatformTabs } from '@/presentation/components/platform/platform-tabs'
import styles from './screens.module.css'

export function EconomicsScreen({ dto }: { readonly dto: CashPlanScreenDto }) {
  const tabPanelId = useId()
  const tabLabels = ['현금', '기간 원가']
  const [basis, setBasis] = useState('현금'),
    [evidence, setEvidence] = useState(false)
  if (dto.context.dataMode !== 'demo')
    return (
      <ScreenNotice title="고객 비용 자료 연결 필요">
        같은 업무·기간의 원천 행과 비용 경계가 필요합니다.
      </ScreenNotice>
    )
  return (
    <div className={styles.stack}>
      <PlatformTabs
        label="비용 기준"
        items={tabLabels.map((label, index) => ({ id: String(index), label }))}
        selected={String(tabLabels.indexOf(basis))}
        onSelect={(index) => setBasis(tabLabels[Number(index)]!)}
        panelId={tabPanelId}
      />
      <div
        id={tabPanelId}
        role="tabpanel"
        aria-labelledby={`${tabPanelId}-${tabLabels.indexOf(basis)}`}
        className={styles.stack}
      >
        <ScreenNotice title="직접 현금과 전체 TCA를 구분합니다">
          인력 원가·기간 원가·공유 배부·완료 분모가 미확인입니다.
        </ScreenNotice>
        <div className={styles.twoColumns}>
          <ScreenPanel title={basis === '현금' ? '직접 현금 비용 내역' : '기간 원가 · 미산정'}>
            {basis === '현금' ? (
              <>
                <ScreenTable
                  label="B 직접 현금 비용 내역"
                  headings={['구분', '세부 항목', '금액 (KRW)', '근거 / 출처']}
                >
                  {dto.lines.map((line) => (
                    <tr key={line.name}>
                      <th scope="row">{line.name}</th>
                      <td>{line.detail}</td>
                      <td className={styles.number}>{amount(line.cash.amount)}원</td>
                      <td>
                        <button
                          type="button"
                          className={styles.link}
                          onClick={() => setEvidence(true)}
                        >
                          원가·계약 근거 (합성)
                        </button>
                      </td>
                    </tr>
                  ))}
                  <tr className={styles.total}>
                    <th scope="row">직접 현금 합계</th>
                    <td>알려진 부분합</td>
                    <td className={styles.number}>{amount(dto.directCash.amount)}원</td>
                    <td>합성 계획</td>
                  </tr>
                  <tr>
                    <th scope="row">공유 기반 S</th>
                    <td>별도 원천 · 배부 미정</td>
                    <td className={styles.number}>{amount(dto.sharedCash.amount)}원</td>
                    <td>직접 현금 합계 제외</td>
                  </tr>
                </ScreenTable>
                <ScreenNotice title="S는 별도 원천입니다">
                  직접 현금 계획에 포함하지 않습니다. 임의의 배부액을 만들지 않습니다.
                </ScreenNotice>
              </>
            ) : (
              <ScreenNotice title="기간 원가 미산정">
                인식 정책·수량·단가와 배부 기준을 확인해야 합니다. 현금 5,000,000원을 기간 원가로
                옮기지 않습니다.
              </ScreenNotice>
            )}
            {evidence && (
              <ScreenNotice title="합성 원가 근거 미리보기">
                초기 설정 2,000,000원과 분기 서비스 3,000,000원은 설계에 명시한 가상 계획입니다.
                고객 견적서·체결 계약이 아닙니다.
                <button className={styles.link} type="button" onClick={() => setEvidence(false)}>
                  근거 닫기
                </button>
              </ScreenNotice>
            )}
          </ScreenPanel>
          <ScreenPanel title="가상 지급 일정">
            <ScreenTable
              label="B 월별 가상 지급"
              headings={['지급 예정월', '항목', '금액 (KRW)', '비고']}
            >
              {dto.schedule.map((row) => (
                <tr key={row.month}>
                  <th scope="row">{row.month}</th>
                  <td>{row.detail}</td>
                  <td className={styles.number}>{amount(row.cash.amount)}원</td>
                  <td>합성 가정</td>
                </tr>
              ))}
            </ScreenTable>
            <ScreenNotice title="실제 지급이 아닌 계획입니다">
              S 공유 구축 비용과 미확인 비용은 이 일정에 포함되지 않습니다.
            </ScreenNotice>
            <div className={styles.actions}>
              <ScreenLink href={paths.contract}>계약·현금 상세</ScreenLink>
            </div>
          </ScreenPanel>
        </div>
        <ScreenPanel title="아직 계산할 수 없는 항목">
          <div className={styles.threeColumns}>
            <div>
              <h3>인력 원가 · 미확인</h3>
              <p>
                엔지니어 {dto.humanHours}시간은 수량입니다. 단가가 없어 인력비를 산정하지 않습니다.
              </p>
            </div>
            <div>
              <h3>전체 TCA · 미확인</h3>
              <p>
                알려진 부분합{' '}
                {dto.totalCost.status === 'unknown' && dto.totalCost.knownPartial
                  ? `${amount(dto.totalCost.knownPartial.amount)}원`
                  : '미산정'}{' '}
                · 인력·기간 원가와 배부 근거를 확인해야 합니다.
              </p>
            </div>
            <div>
              <h3>결과당 비용 · 미산정</h3>
              <p>완료·품질 기준과 결과 분모가 미확인입니다. 실제 0원으로 표시하지 않습니다.</p>
            </div>
          </div>
          <div className={styles.actions}>
            <ScreenLink href={paths.decision}>안건 비교로 돌아가기</ScreenLink>
            <ScreenLink href={paths.portfolio}>투자 조합으로 돌아가기</ScreenLink>
          </div>
        </ScreenPanel>
      </div>
    </div>
  )
}
