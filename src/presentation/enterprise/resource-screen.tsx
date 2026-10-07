'use client'

import { useState } from 'react'
import type { ServiceScreenDto } from '@/application/enterprise/dtos/demo-screens'
import { DEMO_SCREEN_PATHS as paths } from '@/application/enterprise/dtos/screen-context'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenTable,
  ScreenLink,
  ScreenAction,
  formatScreenAmount as amount,
} from './screen-primitives'
import styles from './screens.module.css'

export function ResourceScreen({ dto }: { readonly dto: ServiceScreenDto }) {
  const [impact, setImpact] = useState(false)
  if (dto.context.dataMode !== 'demo')
    return (
      <ScreenNotice title="고객 공유 자원 자료 연결 필요">
        같은 기간의 원천 비용·단위·사용 모집단을 연결해 주세요.
      </ScreenNotice>
    )
  return (
    <div className={styles.stack}>
      <div className={styles.twoColumns}>
        <div className={styles.stack}>
          <ScreenPanel title="공통 평가 기반 S 개요">
            <p>B 사내 문서 검색, C 개발 업무 지원에서 함께 사용할 신규 기반입니다.</p>
            <div className={styles.statRow}>
              <div>
                <span>초기 추가 현금</span>
                <strong>{dto.sharedCash ? `${amount(dto.sharedCash.amount)}원` : '미확인'}</strong>
              </div>
              <div>
                <span>엔지니어</span>
                <strong>
                  {dto.sharedHumanHours === null ? '미확인' : `${dto.sharedHumanHours}시간`}
                </strong>
              </div>
              <div>
                <span>구축 방식</span>
                <strong>한 번만 구축</strong>
              </div>
            </div>
          </ScreenPanel>
          <ScreenPanel title="의존 관계 (사용 → 공통)">
            <div className={styles.branches}>
              <div>
                <strong>B</strong> 사내 문서 검색 · S 필요
              </div>
              <div>
                <strong>C</strong> 개발 업무 지원 · S 필요
              </div>
            </div>
            <ScreenNotice title="S 공통 평가 기반">
              현재 운영 중인 자원이 아닙니다. B·C가 신규 기반을 함께 사용할 계획입니다.
            </ScreenNotice>
          </ScreenPanel>
          <ScreenPanel title="공통 평가 기반 S 사용 현황">
            <ScreenTable
              label="공통 기반 소비 업무"
              headings={['구분', '과제명', '예상 사용량', '배부 기준', '예상 배부액', '상태']}
            >
              <tr>
                <th scope="row">B</th>
                <td>사내 문서 검색</td>
                <td>미입수</td>
                <td>미정</td>
                <td>미산정</td>
                <td>연계 예정</td>
              </tr>
              <tr>
                <th scope="row">C</th>
                <td>개발 업무 지원</td>
                <td>미입수</td>
                <td>미정</td>
                <td>미산정</td>
                <td>연계 예정</td>
              </tr>
            </ScreenTable>
          </ScreenPanel>
        </div>
        <ScreenPanel title="원천 비용 및 배부 현황">
          <dl className={styles.definition}>
            <div>
              <dt>원천 비용 (초기 추가)</dt>
              <dd>
                <strong>{dto.sharedCash ? `${amount(dto.sharedCash.amount)}원` : '미확인'}</strong>
              </dd>
            </div>
            <div>
              <dt>배부 상태</dt>
              <dd>배부 미정</dd>
            </div>
            <div>
              <dt>배부 기준</dt>
              <dd>미정</dd>
            </div>
            <div>
              <dt>예상 배부액 합계</dt>
              <dd>미산정</dd>
            </div>
          </dl>
          <ScreenNotice title="사용량·운영 용량 확인 필요" warning>
            수요·예약·실사용 자료가 미입수입니다. 기술 SLO를 보장하지 않습니다.
          </ScreenNotice>
          <ScreenNotice title="배부 변경은 전사 지출 감소가 아닙니다">
            비용 책임과 실제 용량 이동을 구분합니다. 임의의 50:50 배부를 만들지 않습니다.
          </ScreenNotice>
        </ScreenPanel>
      </div>
      <ScreenPanel title="대안별 영향 비교">
        <ScreenTable
          label="공통 기반 변경 영향"
          headings={['대안', '설명', '원천 비용', '엔지니어 시간', '주요 영향']}
        >
          <tr>
            <th scope="row">공통 구축 검토안</th>
            <td>B·C가 함께 사용할 신규 기반 구축</td>
            <td>{dto.sharedCash ? `${amount(dto.sharedCash.amount)}원` : '미확인'}</td>
            <td>{dto.sharedHumanHours}시간</td>
            <td>사용량·배부 기준 확인 필요</td>
          </tr>
          <tr>
            <th scope="row">일부 전용</th>
            <td>특정 과제의 별도 원천으로 분리 검토</td>
            <td>미산정</td>
            <td>미산정</td>
            <td>추가 비용·단위 확인 필요</td>
          </tr>
          <tr>
            <th scope="row">종료 영향</th>
            <td>공통 기능 중단을 검토하는 가정</td>
            <td>미산정</td>
            <td>미산정</td>
            <td>대체 방안·남는 부담 확인 필요</td>
          </tr>
        </ScreenTable>
        <div className={styles.actions}>
          <ScreenLink href={paths.economics}>B 비용 명세 · 다른 원천</ScreenLink>
          <ScreenLink href={paths.contract}>B 계약 조건 · 다른 범위</ScreenLink>
          <ScreenLink href={paths.portfolio}>투자 조합</ScreenLink>
          <ScreenAction onClick={() => setImpact(true)}>영향 비교</ScreenAction>
        </div>
        {impact && (
          <ScreenNotice title="변경 영향의 판단 자료가 필요합니다">
            미사용 용량이나 회피 가능한 지출을 확인하지 않았습니다. 선택·구매·재배치를 자동 실행하지
            않습니다.
          </ScreenNotice>
        )}
      </ScreenPanel>
    </div>
  )
}
