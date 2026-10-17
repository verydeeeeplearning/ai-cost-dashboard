'use client'

import { useState } from 'react'
import type { ComparisonScreenDto } from '@/application/enterprise/dtos/demo-screens'
import { DEMO_SCREEN_PATHS as paths } from '@/application/enterprise/dtos/screen-context'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenLink,
  ScreenAction,
  ScreenTable,
  formatScreenAmount as amount,
} from './screen-primitives'
import styles from './screens.module.css'

export function ComparisonScreen({ dto }: { readonly dto: ComparisonScreenDto }) {
  const [preview, setPreview] = useState(false)
  if (dto.context.dataMode !== 'demo')
    return (
      <ScreenNotice title="고객 비교 자료 연결 필요">
        고정한 고객 안건·대안과 계산 근거를 연결해 주세요.
      </ScreenNotice>
    )
  return (
    <div className={styles.stack}>
      <div className={styles.equalColumns}>
        <ScreenPanel title="보류 · 기존 방식 유지">
          <p>신규 실증을 진행하지 않고 현재 방식으로 계속합니다.</p>
          <dl className={styles.definition}>
            <div>
              <dt>적용 범위</dt>
              <dd>현행 업무 방식 유지</dd>
            </div>
            <div>
              <dt>초기 추가 현금</dt>
              <dd>
                <strong>{amount(dto.baselineCash.amount)}원</strong>
                <p>신규 실증 관련 추가 지출 없음 · 업무 전체 비용이 아닙니다.</p>
              </dd>
            </div>
            <div>
              <dt>엔지니어 시간</dt>
              <dd>미확인</dd>
            </div>
            <div>
              <dt>품질 기준</dt>
              <dd>미확인</dd>
            </div>
            <div>
              <dt>공통 기반</dt>
              <dd>신규 구축 없음</dd>
            </div>
            <div>
              <dt>확인할 자료</dt>
              <dd>기존 업무 원가 산정 근거, 현재 품질 지표, 자원 투입 현황</dd>
            </div>
          </dl>
        </ScreenPanel>
        <ScreenPanel title="B 실증 + 공통 기반 S">
          <p>사내 문서 검색 실증과 공통 평가 기반을 함께 검토합니다.</p>
          <dl className={styles.definition}>
            <div>
              <dt>적용 범위</dt>
              <dd>사내 문서 기반 질의응답 실증 + 공통 기반 구축</dd>
            </div>
            <div>
              <dt>초기 추가 현금</dt>
              <dd>
                <strong>{amount(dto.pilotCash.amount)}원</strong>
                <p>
                  B {amount(dto.directCash.amount)}원 + S {amount(dto.sharedCash.amount)}원
                </p>
              </dd>
            </div>
            <div>
              <dt>엔지니어 시간</dt>
              <dd>
                <strong>{dto.pilotHumanHours}시간</strong>
              </dd>
            </div>
            <div>
              <dt>품질 기준</dt>
              <dd>미확인</dd>
            </div>
            <div>
              <dt>공통 기반</dt>
              <dd>S 공통 평가 기반 포함</dd>
            </div>
            <div>
              <dt>확인할 자료</dt>
              <dd>B 실증 범위·산출물, S 구성과 비용 근거, 투입 계획과 일정</dd>
            </div>
          </dl>
        </ScreenPanel>
      </div>
      <ScreenNotice
        title="기존 업무 원가와 품질이 확인되지 않아 전체 경제성 결론은 보류합니다."
        warning
      >
        신규 실증의 추가 현금과 투입 자원만 비교할 수 있습니다. 현금 절감이나 전체 TCA 우위를 판단한
        결과가 아닙니다.
      </ScreenNotice>
      <ScreenPanel title="비교 조건 요약">
        <ScreenTable
          label="실증 대안 비교 조건"
          headings={['구분', '초기 추가 현금', '엔지니어 시간', '품질 기준', '공통 기반']}
        >
          <tr>
            <th scope="row">보류</th>
            <td>{amount(dto.baselineCash.amount)}원</td>
            <td>미확인</td>
            <td>미확인</td>
            <td>없음</td>
          </tr>
          <tr className={styles.selected}>
            <th scope="row">B 실증 + 공통 기반 S</th>
            <td>{amount(dto.pilotCash.amount)}원</td>
            <td>{dto.pilotHumanHours}시간</td>
            <td>미확인</td>
            <td>S 포함</td>
          </tr>
        </ScreenTable>
        <div className={styles.actions}>
          <ScreenLink href={paths.portfolio}>투자 조합으로 돌아가기</ScreenLink>
          <ScreenLink href={paths.economics}>비용·결과 근거</ScreenLink>
          <ScreenAction onClick={() => setPreview(true)}>비교안 미리보기</ScreenAction>
        </div>
        {preview && (
          <ScreenNotice title="현재 편집값의 비교 미리보기">
            같은 합성 원천을 재계산했습니다. 원래 투자 조합·고정 결과·승인은 바뀌지 않았습니다.
          </ScreenNotice>
        )}
      </ScreenPanel>
    </div>
  )
}
