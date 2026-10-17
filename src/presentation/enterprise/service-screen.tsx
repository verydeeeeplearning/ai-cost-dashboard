'use client'

import { useId, useState } from 'react'
import type { ServiceScreenDto } from '@/application/enterprise/dtos/demo-screens'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenLink,
  ScreenTable,
  ScreenAction,
  formatScreenAmount as amount,
} from './screen-primitives'
import { PlatformTabs } from '@/presentation/components/platform/platform-tabs'
import styles from './screens.module.css'

export function ServiceScreen({
  dto,
  onOpenCase,
  onMapping,
  onReviseDefinition,
}: {
  readonly dto: ServiceScreenDto
  readonly onOpenCase?: (caseId: string) => void
  readonly onMapping?: (serviceId: string) => void
  readonly onReviseDefinition?: (serviceId: string) => void
}) {
  const tabPanelId = useId()
  const tabLabels = ['개요', '업무 단계', '연결 안건', '자원·계약']
  const [tab, setTab] = useState('개요')
  const [mappingOpen, setMappingOpen] = useState(false)
  const firstCase = dto.linkedCases[0]
  const demo = dto.context.dataMode === 'demo'
  const directLabel = dto.directSourceLabel ?? '현재 업무'
  return (
    <div className={styles.stack}>
      <PlatformTabs
        label="업무 상세"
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
          <ScreenPanel title={tab === '개요' ? '업무 개요' : tab}>
            <div className={styles.actions}>
              {firstCase && onOpenCase ? (
                <ScreenAction onClick={() => onOpenCase(firstCase.id)}>안건 열기</ScreenAction>
              ) : firstCase ? (
                <ScreenLink href={firstCase.href} primary>
                  안건 열기
                </ScreenLink>
              ) : (
                <span>연결 안건 없음</span>
              )}
              <ScreenAction
                onClick={() => {
                  setMappingOpen(!mappingOpen)
                  onMapping?.(dto.id)
                }}
              >
                업무 매핑 확인
              </ScreenAction>
            </div>
            {tab === '개요' ? (
              <>
                <h3>{dto.purpose}</h3>
                <p>{dto.description ?? '업무 설명 미입수'}</p>
                <div className={styles.statRow}>
                  <div>
                    <span>업무 책임자</span>
                    <strong>{dto.ownerRole}</strong>
                  </div>
                  <div>
                    <span>정의 상태</span>
                    <strong>{dto.definitionStatus}</strong>
                  </div>
                  <div>
                    <span>현재 운영 현황</span>
                    <strong>{dto.observedStatus}</strong>
                  </div>
                </div>
                <h3>업무 정의</h3>
                <dl className={styles.definition}>
                  <div>
                    <dt>업무 목표</dt>
                    <dd>{dto.purpose}</dd>
                  </div>
                  <div>
                    <dt>주요 내용</dt>
                    <dd>{dto.majorContents?.join(' · ') || '주요 내용 미입수'}</dd>
                  </div>
                  <div>
                    <dt>산출물</dt>
                    <dd>{dto.deliverables?.join(' · ') || '산출물 미입수'}</dd>
                  </div>
                  <div>
                    <dt>검증 범위</dt>
                    <dd>{dto.verificationScope ?? '검증 범위 미입수'}</dd>
                  </div>
                </dl>
                <div className={styles.actions}>
                  <ScreenAction
                    onClick={() => onReviseDefinition?.(dto.id)}
                    unavailable={!onReviseDefinition}
                    unavailableReason={'업무 정의 수정 기능이 연결되지 않았습니다.'}
                  >
                    업무·결과 정의 개정
                  </ScreenAction>
                </div>
              </>
            ) : tab === '업무 단계' ? (
              <>
                <p>
                  {demo
                    ? '문서 찾기 → 근거 확인 → 답변 검토의 정의가 필요합니다.'
                    : '업무 단계 자료 미입수'}
                </p>
                {demo && dto.links?.operations && (
                  <ScreenNotice title="별도 월간 문의 초안 사례">
                    <ScreenLink href={dto.links.operations}>문의 초안 업무 운영 열기</ScreenLink> 이
                    사례는 B의 분기 계획에 합산하지 않습니다.
                  </ScreenNotice>
                )}
              </>
            ) : tab === '자원·계약' ? (
              <div className={styles.actions}>
                {dto.links?.resource && (
                  <ScreenLink href={dto.links.resource}>공유 자원 상세</ScreenLink>
                )}
                {dto.links?.contract && (
                  <ScreenLink href={dto.links.contract}>계약·현금 계획</ScreenLink>
                )}
                {!dto.links?.resource && !dto.links?.contract && <p>자원·계약 연결 미입수</p>}
              </div>
            ) : null}
            <h3>연결된 의사결정 안건</h3>
            <ScreenTable
              label="업무에 연결된 안건"
              headings={['구분', '안건명', '상태', '주요 내용']}
            >
              {dto.linkedCases.map((item) => (
                <tr key={item.id}>
                  <td>{item.code ?? '업무 안건'}</td>
                  <th scope="row">
                    {onOpenCase ? (
                      <button
                        className={styles.link}
                        type="button"
                        onClick={() => onOpenCase(item.id)}
                      >
                        {item.name}
                      </button>
                    ) : (
                      <ScreenLink href={item.href}>{item.name}</ScreenLink>
                    )}
                  </th>
                  <td>{item.state}</td>
                  <td>{item.description ?? '안건 설명 미입수'}</td>
                </tr>
              ))}
            </ScreenTable>
            {mappingOpen && (
              <ScreenNotice title="연결 범위 확인 필요">
                업무 ID와 프로젝트 업무 ID를 담당자가 확인해야 합니다. 이름이나 템플릿이 같아도 자동
                매핑하지 않습니다.
              </ScreenNotice>
            )}
          </ScreenPanel>
          <ScreenPanel title="범위 및 자원 계획">
            <dl className={styles.definition}>
              <div>
                <dt>예상 직접 추가 현금 비용 ({directLabel})</dt>
                <dd>
                  <strong>
                    {dto.directCash ? `${amount(dto.directCash.amount)}원` : '미확인'}
                  </strong>
                </dd>
              </div>
              <div>
                <dt>예상 엔지니어 투입 시간 ({directLabel})</dt>
                <dd>
                  <strong>{dto.humanHours === null ? '미확인' : `${dto.humanHours}시간`}</strong>
                </dd>
              </div>
            </dl>
            <ScreenNotice title={`${directLabel} 직접 원천의 범위`}>
              {demo
                ? '아래 의존 업무 S는 별도 원천이며 B의 비용과 시간에 포함되지 않습니다. 실제 집행 비용으로 확인된 계획은 아닙니다.'
                : '확인되지 않은 원가·공수는 미확인으로 표시합니다. 공유 원천의 포함 관계를 담당자가 확인해야 합니다.'}
            </ScreenNotice>
            <h3>
              {dto.sharedSourceName
                ? `의존 업무 · ${dto.sharedSourceName} 필요`
                : '공유 원천 연결 미확인'}
            </h3>
            <dl className={styles.definition}>
              <div>
                <dt>공유 원천 예상 비용</dt>
                <dd>{dto.sharedCash ? `${amount(dto.sharedCash.amount)}원` : '미확인'}</dd>
              </div>
              <div>
                <dt>공유 원천 예상 시간</dt>
                <dd>{dto.sharedHumanHours === null ? '미확인' : `${dto.sharedHumanHours}시간`}</dd>
              </div>
            </dl>
            <div className={styles.actions}>
              {dto.links?.resource && (
                <ScreenLink href={dto.links.resource}>공통 기반 상세</ScreenLink>
              )}
            </div>
            <h3>업무 매핑 상태</h3>
            <ScreenNotice title={dto.mappingStatus}>
              활용 문서 범위·접근 권한·소유 부서와 운영 책임을 확인해 주세요.
            </ScreenNotice>
          </ScreenPanel>
        </div>
      </div>
    </div>
  )
}
