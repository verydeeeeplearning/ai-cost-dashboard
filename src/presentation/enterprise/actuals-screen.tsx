'use client'

import { useState } from 'react'
import type { CashPlanScreenDto } from '@/application/enterprise/dtos/demo-screens'
import { DEMO_SCREEN_PATHS as paths } from '@/application/enterprise/dtos/screen-context'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenTable,
  ScreenTabs,
  ScreenLink,
  ScreenAction,
  formatScreenAmount as amount,
} from './screen-primitives'
import styles from './screens.module.css'

export function ActualsScreen({ dto }: { readonly dto: CashPlanScreenDto }) {
  const [tab, setTab] = useState('청구'),
    [planOpen, setPlanOpen] = useState(false)
  if (dto.context.dataMode !== 'demo')
    return (
      <ScreenNotice title="고객 실적 자료 연결 필요">
        원래 계획과 같은 기간·업무·측정 종류의 자료를 연결해 주세요.
      </ScreenNotice>
    )
  return (
    <div className={styles.stack}>
      <ScreenTabs
        labels={['청구', '공수', '품질', '가치', '후속 확인']}
        current={tab}
        onChange={setTab}
      />
      <div className={styles.equalColumns}>
        <ScreenPanel title={`주요 실적 지표 (${tab})`}>
          <ScreenTable
            label="B 계획과 실제 자료 준비"
            headings={['구분', '계획 (B 대안)', '실제 (관측)', '차이', '상태']}
          >
            <tr>
              <th scope="row">비용 (청구 금액)</th>
              <td className={styles.number}>{amount(dto.directCash.amount)}원</td>
              <td>미입수</td>
              <td>미산정</td>
              <td>자료 미입수</td>
            </tr>
            <tr>
              <th scope="row">엔지니어 공수</th>
              <td>{dto.humanHours}시간</td>
              <td>미입수</td>
              <td>미산정</td>
              <td>자료 미입수</td>
            </tr>
          </ScreenTable>
          {tab === '품질' && (
            <ScreenNotice title="품질 정의 필요">
              완료·공동 품질·SLO의 같은 모집단 자료가 필요합니다.
            </ScreenNotice>
          )}
          {tab === '가치' && (
            <ScreenNotice title="가치 미확인">
              실행·성과가 확인되지 않아 실현 ROI나 5,000,000원 절감을 표시하지 않습니다.
            </ScreenNotice>
          )}
        </ScreenPanel>
        <ScreenPanel title="실적 측정 계획">
          <dl className={styles.definition}>
            <div>
              <dt>측정 항목</dt>
              <dd>청구 금액, 엔지니어 공수, 품질 지표, 가치 지표</dd>
            </div>
            <div>
              <dt>품질 기준</dt>
              <dd>품질 정의 필요</dd>
            </div>
            <div>
              <dt>자료 담당 역할</dt>
              <dd>재무 담당, 업무 담당</dd>
            </div>
            <div>
              <dt>첫 확인일</dt>
              <dd>미정</dd>
            </div>
          </dl>
          <ScreenAction onClick={() => setPlanOpen(!planOpen)}>측정 계획 작성</ScreenAction>
        </ScreenPanel>
      </div>
      <ScreenPanel title="등록된 실적 자료">
        <div className={styles.empty}>
          <strong>아직 등록된 실적 자료가 없습니다.</strong>
          <p>실제 청구·공수·품질 자료와 원래 계획을 같은 범위에서 비교해야 합니다.</p>
          <div className={styles.actions}>
            <ScreenAction unavailable>자료 등록 · 서버 미연결</ScreenAction>
            <ScreenAction onClick={() => setPlanOpen(!planOpen)}>측정 계획 작성</ScreenAction>
          </div>
          <p>등록·수집 성공이 실행 완료나 성과 확인을 대신하지 않습니다.</p>
        </div>
        {planOpen && (
          <div className={styles.form}>
            <label>
              첫 확인일 초안
              <input type="date" />
            </label>
            <label>
              자료 담당 역할 초안
              <input placeholder="담당 역할을 입력하세요" />
            </label>
            <ScreenNotice title="측정 계획은 화면 초안입니다">
              자료 등록·검증·확정·정정·평가를 구분하며 서버에 저장되지 않았습니다.
            </ScreenNotice>
          </div>
        )}
      </ScreenPanel>
      <div className={styles.twoColumns}>
        <ScreenPanel title="후속 검토 조건">
          <ScreenTable
            label="후속 검토의 판단 자료"
            headings={['검토 항목', '기준', '현재 상태', '판단']}
          >
            <tr>
              <th scope="row">기한 도래</th>
              <td>같은 기간 종료 후</td>
              <td>확인일 미정</td>
              <td>판단 자료 필요</td>
            </tr>
            <tr>
              <th scope="row">품질 기준</th>
              <td>정의·측정 완료</td>
              <td>품질 정의 필요</td>
              <td>판단 자료 필요</td>
            </tr>
            <tr>
              <th scope="row">자료 정정</th>
              <td>입력 검증·정정 완료</td>
              <td>자료 미입수</td>
              <td>판단 자료 필요</td>
            </tr>
          </ScreenTable>
        </ScreenPanel>
        <ScreenPanel title="후속 조치">
          <ScreenNotice title="새 평가 만들기는 기존의 고정 결과를 덮어쓰지 않습니다.">
            A+C+S의 선택·실행 실적과 B의 자료 준비를 혼동하지 않습니다.
          </ScreenNotice>
          <div className={styles.actions}>
            <ScreenAction unavailable>새 평가 만들기 · 서버 미연결</ScreenAction>
            <ScreenLink href={paths.review}>이전 고정 검토 보기</ScreenLink>
            <ScreenLink href={paths.decision}>관련 안건 보기</ScreenLink>
          </div>
        </ScreenPanel>
      </div>
    </div>
  )
}
