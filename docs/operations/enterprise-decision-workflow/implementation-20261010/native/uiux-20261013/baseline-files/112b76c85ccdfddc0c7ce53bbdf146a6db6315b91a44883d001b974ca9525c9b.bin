'use client'

import { useId, useState, type ReactNode } from 'react'
import type { OperationsScreenDto } from '@/application/enterprise/dtos/demo-screens'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenTable,
  ScreenAction,
  ScreenLink,
  formatScreenAmount as amount,
} from './screen-primitives'
import { DEMO_SCREEN_PATHS as paths } from '@/application/enterprise/dtos/screen-context'
import { PlatformTabs } from '@/presentation/components/platform/platform-tabs'
import styles from './screens.module.css'

export interface OperationsFields {
  readonly inquiries: string
  readonly retryPercent: string
  readonly acceptancePercent: string
  readonly operationsHours: string
}
export function OperationsScreen({
  dto,
  onPreview,
  error,
  demandPanel,
  redeploymentPanel,
}: {
  readonly dto: OperationsScreenDto
  readonly onPreview: (values: OperationsFields) => void
  readonly demandPanel?: ReactNode
  readonly redeploymentPanel?: ReactNode
  readonly error?: string
}) {
  const tabPanelId = useId()
  const tabLabels = ['업무 단계', '수요 정책', '재투입 계획']
  const [values, setValues] = useState<OperationsFields>({
      inquiries: dto.inquiries,
      retryPercent: dto.retryPercent,
      acceptancePercent: dto.acceptancePercent,
      operationsHours: dto.operationsHours,
    }),
    [tab, setTab] = useState('업무 단계')
  if (dto.context.dataMode !== 'demo')
    return (
      <ScreenNotice title="고객 운영 자료 연결 필요">
        실제 업무·기간·역할의 단계와 분기 자료를 연결해 주세요.
      </ScreenNotice>
    )
  return (
    <div className={styles.stack}>
      <ScreenNotice title="초기 투자와 별도의 월간 운영 예시입니다.">
        현금 절감이 아닙니다. 품질 동일성은 가정입니다. 이 월간 시간은 4분기 투자에 포함하지
        않습니다.
      </ScreenNotice>
      <ScreenPanel title="입력 조건">
        <div className={`${styles.form} ${styles.threeColumns}`}>
          {[
            ['inquiries', '고유 문의 건수'],
            ['retryPercent', '재시도 비율 (%)'],
            ['acceptancePercent', '초안 채택률 (%)'],
            ['operationsHours', '추가 운영 시간 (시간)'],
          ].map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                inputMode="decimal"
                value={values[key as keyof OperationsFields]}
                onChange={(event) => setValues({ ...values, [key!]: event.target.value })}
              />
            </label>
          ))}
          <label>
            예상 API 호출 수<input readOnly value={`${amount(dto.calls)}회`} />
          </label>
        </div>
        <div className={styles.actions}>
          <ScreenAction onClick={() => onPreview(values)}>변경안 미리보기</ScreenAction>
        </div>
        {error && (
          <p role="alert" className={styles.error}>
            {error} 기존 미리보기는 유지합니다.
          </p>
        )}
      </ScreenPanel>
      <div className={styles.equalColumns}>
        <ScreenPanel title="업무 단계별 소요 시간">
          <ScreenTable
            label="문의 초안 단계별 사람 시간"
            headings={['단계', '설명', '소요 시간 (분/건)']}
          >
            {[
              ['기존 직접 처리', '현재 방식으로 직접 처리', '8'],
              ['AI 초안 검토', '생성된 초안을 검토', '3'],
              ['채택 후 수정', '채택한 초안을 수정해 완료', '3'],
              ['미채택 직접 처리', '미채택 건을 직접 처리', '8'],
            ].map((row) => (
              <tr key={row[0]}>
                <th scope="row">{row[0]}</th>
                <td>{row[1]}</td>
                <td className={styles.number}>{row[2]}</td>
              </tr>
            ))}
          </ScreenTable>
        </ScreenPanel>
        <ScreenPanel title="예상 결과 (월간)">
          <div className={styles.statRow}>
            <div>
              <span>기존 방식</span>
              <strong>{amount(dto.baselineHours)}시간</strong>
            </div>
            <div>
              <span>변경안 (AI 활용)</span>
              <strong>{amount(dto.alternativeHours)}시간</strong>
            </div>
            <div>
              <span>{dto.netDirection === 'increased' ? '시간 증가' : '순시간 확보'}</span>
              <strong>{amount(dto.netHours)}시간</strong>
            </div>
          </div>
          <ScreenNotice title="현금 절감이 아닙니다. 품질 동일성은 가정입니다." warning>
            사람 시간 차이가 급여·채용·예산을 자동으로 줄이지 않습니다.
          </ScreenNotice>
          <ScreenNotice title="민감도 분석 (예시)">
            채택률 60%이면 월간 작업 시간이 {amount(dto.adverseHours)}시간 증가합니다.
          </ScreenNotice>
        </ScreenPanel>
      </div>
      <ScreenPanel title="월간 운영 흐름">
        <PlatformTabs
          label="업무 운영"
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
          {tab === '업무 단계' ? (
            <>
              <div className={styles.workflow}>
                <div>
                  문의 접수<strong>{amount(dto.inquiries)}건</strong>
                </div>
                <div>
                  AI 초안 생성<strong>{amount(dto.calls)}회</strong>
                  <span>재시도 {dto.retryPercent}% 포함</span>
                </div>
                <div>
                  초안 검토<strong>3분/건</strong>
                </div>
              </div>
              <div className={styles.branches}>
                <div>
                  채택 {dto.acceptancePercent}% · {amount(dto.acceptedItems)}건
                  <strong>수정 3분/건</strong>
                </div>
                <div>
                  미채택 · {amount(dto.fallbackItems)}건<strong>직접 처리 8분/건</strong>
                </div>
              </div>
              <p>채택 후 수정과 미채택 직접 처리는 상호배타 분기입니다.</p>
            </>
          ) : tab === '수요 정책' ? (
            (demandPanel ?? (
              <ScreenNotice title="수요 한도·초과 처리 정책 미확인">
                별도 정책 미리보기 연결이 필요합니다.
              </ScreenNotice>
            ))
          ) : (
            (redeploymentPanel ?? (
              <ScreenNotice title="재투입 계획 · 실행 미확인">
                출발·대상·역할·기간의 저장 연결이 필요합니다.
              </ScreenNotice>
            ))
          )}
          <div className={styles.actions}>
            <ScreenLink href={paths.service}>업무 상세로 돌아가기</ScreenLink>
            <ScreenLink href={paths.actuals}>B 분기 자료 · 다른 범위 확인</ScreenLink>
          </div>
        </div>
      </ScreenPanel>
    </div>
  )
}
