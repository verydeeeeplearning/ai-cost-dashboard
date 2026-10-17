'use client'

import { useId, useState } from 'react'
import type {
  DemoProductConditions,
  DemoWorkspaceFeedback,
} from '@/application/enterprise/dtos/demo-workspace'
import { WorkspaceFeedback } from './workspace-feedback'
import type { ProductScreenDto } from '@/application/enterprise/dtos/demo-screens'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenTable,
  ScreenAction,
  formatScreenAmount as amount,
} from './screen-primitives'
import { PlatformTabs } from '@/presentation/components/platform/platform-tabs'
import styles from './screens.module.css'

export interface ProductFields {
  readonly price: string
  readonly quantity: string
  readonly totalCost: string
}
export function ProductScreen({
  dto,
  onCompare,
  error,
  store,
}: {
  readonly dto: ProductScreenDto
  readonly onCompare: (values: ProductFields) => void
  readonly error?: string
  readonly store?: DemoWorkspaceFeedback
}) {
  const tabPanelId = useId()
  const tabLabels = ['요금·한도', '원가·지원', '품질 조건']
  const [values, setValues] = useState<ProductFields>({
      price: dto.price,
      quantity: dto.quantity,
      totalCost: dto.totalCost.amount,
    }),
    [tab, setTab] = useState('요금·한도'),
    [conditions, setConditions] = useState({
      included: '0',
      limit: '30000',
      support: '미확인',
      refund: '미확인',
      quality: '미확인',
    })
  if (dto.context.dataMode !== 'demo')
    return (
      <ScreenNotice title="고객 상품 자료 연결 필요">
        실제 제공 단위·수요·가격 근거를 연결해 주세요.
      </ScreenNotice>
    )
  const saved = store?.state?.documents.filter((item) => item.command.kind === 'product').at(-1)
  const unit =
    dto.unitCost.status === 'calculated' ? `${amount(dto.unitCost.value.amount)}원` : '미산정'
  return (
    <div className={styles.stack}>
      {store && <WorkspaceFeedback store={store} />}
      <ScreenNotice title="초기 실증 투자와 별도의 상품 경제성 예시입니다">
        상품 제공 조건은 별도 서비스 기간의 가정입니다. B 계약과 자동 결합하지 않습니다.
      </ScreenNotice>
      <ScreenPanel title="상품 제공 조건 (예시 입력)">
        <div className={styles.threeColumns}>
          <div className={styles.form}>
            <label>
              고객군
              <input value="예시 고객군" readOnly />
            </label>
            <label>
              제공 단위
              <input value="유효 완료 1건" readOnly />
            </label>
            {[
              ['price', '가상 가격 (원/건)'],
              ['quantity', '예상 유효 완료 (건)'],
              ['totalCost', '전체 서비스 비용 (원)'],
            ].map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  inputMode="decimal"
                  value={values[key as keyof ProductFields]}
                  onChange={(event) => setValues({ ...values, [key!]: event.target.value })}
                />
              </label>
            ))}
            {(
              [
                ['included', '포함량 (건)'],
                ['limit', '사용 한도 (건)'],
                ['support', '지원 조건'],
                ['refund', '환불 조건'],
                ['quality', '품질 조건'],
              ] as const
            ).map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  value={conditions[key]}
                  maxLength={1000}
                  onChange={(event) => setConditions({ ...conditions, [key]: event.target.value })}
                />
              </label>
            ))}
            <ScreenAction
              unavailable={!store?.state || store.loading || store.saving}
              unavailableReason={
                store?.saving
                  ? '브라우저 자료를 저장하고 있습니다.'
                  : store?.loading
                    ? '브라우저 저장 자료를 조회하고 있습니다.'
                    : '브라우저 저장 자료를 먼저 조회하세요.'
              }
              onClick={() =>
                void store?.save({
                  kind: 'product',
                  data: { ...values, ...conditions } as DemoProductConditions,
                })
              }
            >
              상품 조건 저장
            </ScreenAction>
            {saved?.command.kind === 'product' && (
              <>
                <p>저장된 상품 조건 · {saved.savedAt} · 실제 고객 과금 아님</p>
                <ScreenAction
                  onClick={() => {
                    if (saved.command.kind !== 'product') return
                    const data = saved.command.data
                    setValues({
                      price: data.price,
                      quantity: data.quantity,
                      totalCost: data.totalCost,
                    })
                    setConditions({
                      included: data.included,
                      limit: data.limit,
                      support: data.support,
                      refund: data.refund,
                      quality: data.quality,
                    })
                    onCompare(data)
                  }}
                >
                  저장 조건 불러오기
                </ScreenAction>
              </>
            )}
            <ScreenAction onClick={() => onCompare(values)}>제공 조건 비교</ScreenAction>
            {error && (
              <p className={styles.error} role="alert">
                {error} 이전 미리보기를 유지합니다.
              </p>
            )}
          </div>
          <section aria-label="예상 비용 및 수익">
            <h3>예상 비용 및 수익</h3>
            <dl className={styles.definition}>
              <div>
                <dt>전체 서비스 비용</dt>
                <dd>
                  <strong>{amount(dto.totalCost.amount)}원</strong>
                </dd>
              </div>
              <div>
                <dt>결과당 비용</dt>
                <dd>
                  <strong>{unit}</strong>
                </dd>
              </div>
              <div>
                <dt>예상 수익</dt>
                <dd>
                  <strong>{amount(dto.revenue.amount)}원</strong>
                </dd>
              </div>
              <div>
                <dt>범위 내 차액</dt>
                <dd>
                  <strong>{amount(dto.difference.amount)}원</strong>
                </dd>
              </div>
            </dl>
          </section>
          <ScreenNotice title="수요·가격 가정 · 실매출 없음" warning>
            예상 수익과 범위 내 차액은 영업이익·실현 ROI가 아닙니다. 공개 경쟁 가격을 지불 의향으로
            사용하지 않습니다.
          </ScreenNotice>
        </div>
      </ScreenPanel>
      <ScreenPanel title="요금 및 사용 한도 예시">
        <PlatformTabs
          label="상품 제공 조건"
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
          {tab === '요금·한도' ? (
            <ScreenTable label="상품 비용·수익 계산" headings={['항목', '기준 값', '단위', '설명']}>
              <tr>
                <th scope="row">가상 가격</th>
                <td className={styles.number}>{amount(dto.price)}</td>
                <td>원/건</td>
                <td>사용자가 입력한 가격 · 공식 가격 아님</td>
              </tr>
              <tr>
                <th scope="row">예상 유효 완료</th>
                <td className={styles.number}>{amount(dto.quantity)}</td>
                <td>건</td>
                <td>같은 서비스 기간의 완료 수량</td>
              </tr>
              <tr>
                <th scope="row">전체 서비스 비용</th>
                <td className={styles.number}>{amount(dto.totalCost.amount)}</td>
                <td>원</td>
                <td>현재 범위의 비용 원천</td>
              </tr>
              <tr>
                <th scope="row">결과당 비용</th>
                <td className={styles.number}>{unit}</td>
                <td>원/건</td>
                <td>분모 0이면 미산정</td>
              </tr>
              <tr>
                <th scope="row">예상 수익</th>
                <td className={styles.number}>{amount(dto.revenue.amount)}</td>
                <td>원</td>
                <td>가상 가격 × 예상 유효 완료</td>
              </tr>
              <tr className={styles.total}>
                <th scope="row">범위 내 차액</th>
                <td className={styles.number}>{amount(dto.difference.amount)}</td>
                <td>원</td>
                <td>예상 수익 − 전체 서비스 비용</td>
              </tr>
            </ScreenTable>
          ) : tab === '원가·지원' ? (
            <ScreenNotice title="지원·환불 조건 미확인">
              추가 고객의 증분 부담과 환불·지원 범위를 확인해야 합니다. B의 원가나 계약을 이 상품의
              근거로 연결하지 않습니다.
            </ScreenNotice>
          ) : (
            <ScreenNotice title="상품 품질 조건 미확인">
              청구 단위와 업무 성공 단위의 대응·완료·품질 조건을 확인해 주세요.
            </ScreenNotice>
          )}
        </div>
      </ScreenPanel>
    </div>
  )
}
