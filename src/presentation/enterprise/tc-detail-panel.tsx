'use client'
import { useId, useState } from 'react'
import type { EnterpriseCostValueDto } from '@/application/enterprise/dtos/context'
import type {
  DemoTcFields,
  DemoTcPreview,
  DemoTechnicalEvidence,
} from '@/application/enterprise/dtos/demo-tc-detail'
import type { DemoWorkspaceFeedback } from '@/application/enterprise/dtos/demo-workspace'
import {
  ScreenPanel,
  ScreenNotice,
  ScreenTable,
  ScreenAction,
  formatScreenAmount as amount,
} from './screen-primitives'
import { ScreenDialog } from './screen-dialog'
import { WorkspaceFeedback } from './workspace-feedback'
import { PlatformTabs } from '@/presentation/components/platform/platform-tabs'
import styles from './screens.module.css'
function cost(c: EnterpriseCostValueDto): string {
  return c.status === 'calculated'
    ? `${amount(c.value.amount)}원`
    : c.status === 'unknown'
      ? `미산정${c.knownPartial ? ` · 부분합 ${amount(c.knownPartial.amount)}원` : ''}`
      : '적용 제외 · 다른 행에 포함 또는 범위 밖'
}
export function TcDetailPanel({
  store,
  initial,
  onPreview,
  technical,
  loadError,
  onReload,
}: {
  readonly store: DemoWorkspaceFeedback
  readonly initial: DemoTcFields
  readonly onPreview: (f: DemoTcFields) => DemoTcPreview
  readonly technical: DemoTechnicalEvidence | null
  readonly loadError: string
  readonly onReload: () => void
}) {
  const tabPanelId = useId()
  const tabLabels = ['TC 비용 원장', '공급 조건', '공개 기술 운영점', 'Goodput·업무 결과']
  const doc = store.state?.documents.filter((d) => d.command.kind === 'tc-review').at(-1),
    saved = doc?.command.kind === 'tc-review' ? doc.command.data : null
  const [fields, setFields] = useState(saved?.preview.fields ?? initial),
    [preview, setPreview] = useState(() => saved?.preview ?? onPreview(initial)),
    [provider, setProvider] = useState<'DEMO-A' | 'DEMO-B'>(saved?.providerId ?? 'DEMO-A'),
    [tab, setTab] = useState('TC 비용 원장'),
    [error, setError] = useState(''),
    [detail, setDetail] = useState<DemoTcPreview['rows'][number] | null>(null),
    [curveId, setCurveId] = useState('')
  const current = JSON.stringify(fields) === JSON.stringify(preview.fields),
    curve = technical?.curves.find((c) => c.id === curveId) ?? technical?.curves[0]
  const update = (change: Partial<DemoTcFields>) => {
    setFields({ ...fields, ...change })
    setError('')
  }
  const calculate = () => {
    try {
      setPreview(onPreview(fields))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'TC 입력 오류')
    }
  }
  return (
    <ScreenPanel title="TC 비용·공급·기술·Goodput 상세">
      <ScreenNotice title="DEMO-TC-DETAIL-r1 · 2026년 10월 · 별도 합성 원장">
        B 직접 현금 및 PF-Q4와 합산하지 않습니다. 공급 후보는 가상 조건이고 공개 기술 측정은 실제
        고정 스냅숏입니다. 공개 측정이 고객 품질·지원·SLA를 증명하지 않습니다.
      </ScreenNotice>
      <WorkspaceFeedback store={store} />
      <PlatformTabs
        label="TC 상세"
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
        {tab === 'TC 비용 원장' && (
          <>
            <div className={`${styles.form} ${styles.threeColumns}`}>
              <label>
                TC 비용 기준
                <select
                  value={fields.basis}
                  onChange={(e) => update({ basis: e.target.value as DemoTcFields['basis'] })}
                >
                  <option value="period_cost">월 기간 원가</option>
                  <option value="nominal_cash">첫 달 현금</option>
                </select>
              </label>
              <label>
                TC 월 인력비 가정 (원)
                <input
                  inputMode="decimal"
                  value={fields.labor}
                  onChange={(e) => update({ labor: e.target.value })}
                  placeholder="미확인"
                />
              </label>
              <label>
                TC 교육·전환 월 원가 가정 (원)
                <input
                  inputMode="decimal"
                  value={fields.training}
                  onChange={(e) => update({ training: e.target.value })}
                  placeholder="미확인"
                />
              </label>
            </div>
            <ScreenAction onClick={calculate}>TC 원장 미리보기</ScreenAction>
            <p>
              현재 표시:{' '}
              {preview.fields.basis === 'period_cost'
                ? '2026년 10월 기간 원가'
                : '2026년 10월 첫 달 지급'}{' '}
              · {cost(preview.total)} · 합성 가정
            </p>
            <ScreenTable
              label="별도 TC 비용 원장"
              headings={['항목', '금액·상태 (KRW)', '합산', '인식·근거']}
            >
              {preview.rows.map((r) => (
                <tr key={r.key}>
                  <th scope="row">{r.name}</th>
                  <td>{cost(r.cost)}</td>
                  <td>{r.included ? '합산 행' : '상위 행 포함 · 추가 합산 없음'}</td>
                  <td>
                    <button type="button" className={styles.link} onClick={() => setDetail(r)}>
                      합성 행 상세 · {r.name}
                    </button>
                  </td>
                </tr>
              ))}
            </ScreenTable>
            <ScreenNotice title="원금·지급·월 인식을 구분합니다">
              개발 24,000,000원은 12개월 월 2,000,000원입니다. 교육 월 원가 500,000원을 입력하면 첫
              달 지급 6,000,000원으로 가정합니다. 시설·전력 포함 설명 행을 GPU 비용에 다시 합산하지
              않습니다.
            </ScreenNotice>
          </>
        )}
        {tab === '공급 조건' && (
          <>
            <ScreenNotice title="DEMO-PROVIDER-CONDITIONS-r1 · 가상 후보 A/B">
              공개 벤치마크를 해당 후보의 실제 성능으로 복사하지 않습니다. 검토 대상 지정은 실제
              구매·계약 결정이 아닙니다.
            </ScreenNotice>
            <ScreenTable
              label="합성 공급 조건 비교"
              headings={['조건', '가상 후보 A', '가상 후보 B']}
            >
              {[
                ['GPU 임대 월 비용', '24,000,000원 · 가정', '20,000,000원 · 가정'],
                ['네트워크', '단가 포함 · 가정', '별도 요금 · 미확인'],
                ['지원 범위', '업무 시간 지원 · 가정', '미확인'],
                ['운영 공수', '미확인', '미확인'],
                ['지역', '서울 · 합성 조건', '도쿄 · 합성 조건'],
                ['최소 임대 단위', '1 GPU · 가정', '8 GPU · 가정'],
                ['공개 기술 적용', '고객 구성 미검증', '고객 구성 미검증'],
              ].map((r) => (
                <tr key={r[0]}>
                  <th scope="row">{r[0]}</th>
                  <td>{r[1]}</td>
                  <td>{r[2]}</td>
                </tr>
              ))}
            </ScreenTable>
            <label className={styles.form}>
              합성 공급 검토 대상
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as 'DEMO-A' | 'DEMO-B')}
              >
                <option value="DEMO-A">가상 후보 A</option>
                <option value="DEMO-B">가상 후보 B</option>
              </select>
            </label>
            <p>
              조건 차이: 지역·네트워크·지원·임대 단위. 같은 조건의 최저가나 자동 추천을 제공하지
              않습니다. 후보 지정은 위 TC 원장을 자동 대체하지 않습니다.
            </p>
          </>
        )}
        {tab === '공개 기술 운영점' && (
          <>
            {loadError ? (
              <div role="alert">
                <p>{loadError} · 다른 자료로 대체하지 않습니다.</p>
                <ScreenAction onClick={onReload}>고정 기술 자료 다시 조회</ScreenAction>
              </div>
            ) : !technical ? (
              <ScreenNotice title="공개 고정 자료 조회 중" />
            ) : (
              <>
                <ScreenNotice title={`${technical.sourceName} · 공개 측정 참고`}>
                  스냅숏 {technical.snapshotId} · 조회일 {technical.retrievedAt} · 최신 자료로
                  표시하지 않습니다. 고객 운영 환경의 처리량·품질은 미검증입니다.
                </ScreenNotice>
                <p>내용 해시 {technical.contentHash}</p>
                <a
                  className={styles.link}
                  href={technical.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  고정 자료 출처 요청 URL
                </a>
                <label className={styles.form}>
                  공개 측정 조건
                  <select value={curve?.id ?? ''} onChange={(e) => setCurveId(e.target.value)}>
                    {technical.curves.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.model} · {c.hardware} · {c.precision} · {c.inputLength ?? 'agent'}/
                        {c.outputLength ?? 'agent'} · {c.date}
                      </option>
                    ))}
                  </select>
                </label>
                {curve && (
                  <>
                    <dl className={styles.definition}>
                      {[
                        ['모델·하드웨어', `${curve.model} · ${curve.hardware}`],
                        ['프레임워크·정밀도', `${curve.framework} · ${curve.precision}`],
                        [
                          '입출력·벤치마크',
                          `${curve.inputLength ?? '미해당'}/${curve.outputLength ?? '미해당'} · ${curve.benchmarkType}`,
                        ],
                        [
                          '구성·측정일',
                          `${curve.specDecoding} · 분리 구성 ${curve.disaggregated ? '예' : '아니오'} · ${curve.date}`,
                        ],
                        ['이미지', curve.image ?? '미입수'],
                        ['곡선 ID', curve.id],
                      ].map(([k, v]) => (
                        <div key={k}>
                          <dt>{k}</dt>
                          <dd>{v}</dd>
                        </div>
                      ))}
                    </dl>
                    <ScreenTable
                      label="공개 기술 측정점"
                      headings={[
                        '사용자당 응답 속도 (tokens/s/user)',
                        '물리 GPU당 처리량 (입출력 합산 tokens/s)',
                        '동시 요청',
                        '측정 실행 근거',
                      ]}
                    >
                      {curve.points.map((p, i) => (
                        <tr key={i}>
                          <th scope="row">{p.response}</th>
                          <td>{p.throughput}</td>
                          <td>{p.concurrency}</td>
                          <td>
                            {p.runUrl ? (
                              <a
                                className={styles.link}
                                href={p.runUrl}
                                target="_blank"
                                rel="noreferrer"
                              >
                                실행 원문 {i + 1}
                              </a>
                            ) : (
                              '고정 실행 URL 미입수'
                            )}
                          </td>
                        </tr>
                      ))}
                    </ScreenTable>
                    <p>
                      원시 측정 조건이며 별도 월간 가동률·장애·품질 계수를 적용하지 않았습니다.
                      토크나이저·입출력 길이·구성 차이는 자동 대응하지 않습니다.
                    </p>
                  </>
                )}
              </>
            )}
          </>
        )}
        {tab === 'Goodput·업무 결과' && (
          <>
            <ScreenNotice title="품질·SLO 동시 통과율의 합성 가정">
              같은 고유 문의 결과 ID의 교집합을 가정합니다. 품질률×SLO율이나 공개 기술 처리량을 업무
              성공률로 쓰지 않습니다.
            </ScreenNotice>
            <div className={`${styles.form} ${styles.threeColumns}`}>
              <label>
                TC 고유 요청 수
                <input
                  inputMode="numeric"
                  value={fields.requests}
                  onChange={(e) => update({ requests: e.target.value })}
                />
              </label>
              <label>
                품질·SLO 동시 통과율 (%)
                <input
                  inputMode="decimal"
                  value={fields.jointPercent}
                  onChange={(e) => update({ jointPercent: e.target.value })}
                />
              </label>
              <label>
                TC 추가 재시도율 (%)
                <input
                  inputMode="decimal"
                  value={fields.retryPercent}
                  onChange={(e) => update({ retryPercent: e.target.value })}
                />
              </label>
            </div>
            <div className={styles.actions}>
              <ScreenAction onClick={calculate}>업무 결과 미리보기</ScreenAction>
              <ScreenAction
                onClick={() => {
                  setFields(initial)
                  setPreview(onPreview(initial))
                  setError('')
                }}
              >
                TC 가정 초기값 복원 · 저장 기록 유지
              </ScreenAction>
            </div>
            <dl className={styles.definition}>
              <div>
                <dt>총 호출 (가정)</dt>
                <dd>{amount(preview.calls)}회</dd>
              </div>
              <div>
                <dt>고유 동시 통과 결과</dt>
                <dd>{amount(preview.uniqueResults)}건 · 합성 가정</dd>
              </div>
              <div>
                <dt>분자 비용</dt>
                <dd>{cost(preview.total)}</dd>
              </div>
              <div>
                <dt>가정 기반 결과당 비용</dt>
                <dd>{cost(preview.unitCost)} / 고유 동시 통과 건</dd>
              </div>
            </dl>
            <p>
              재시도는 별도 고유 결과로 늘리지 않습니다. 이 원장에는 재시도 비용을 포함한 것으로
              가정하며 호출 수 편집이 비용 행을 자동 변경하지 않습니다. 실제 계측 Goodput·고객
              관측·실현 성과가 아닙니다.
            </p>
          </>
        )}
        {error && (
          <p role="alert" className={styles.error}>
            {error} 기존 결과와 입력을 유지합니다.
          </p>
        )}
        {!current && <p role="status">현재 편집값이 바뀌었습니다. 미리보기 후 저장해 주세요.</p>}
        <div className={styles.actions}>
          <ScreenAction
            unavailable={!current || store.loading || store.saving || !store.state}
            unavailableReason="현재 편집값으로 미리보기를 갱신해 주세요."
            onClick={() =>
              void store.save({
                kind: 'tc-review',
                data: { preview, providerId: provider, snapshotId: 'inferencex-2026-09-29' },
              })
            }
          >
            TC 시연 검토 저장 · 브라우저
          </ScreenAction>
          <ScreenAction
            unavailable
            unavailableReason="서버 고정 실행·권한별 CSV 계약 확인 후 연결합니다."
          >
            TC 권한별 CSV · 서버 미연결
          </ScreenAction>
        </div>
        {saved && (
          <p>
            저장된 TC 시연 검토 · {saved.providerId} ·{' '}
            {saved.preview.fields.basis === 'period_cost' ? '기간 원가' : '첫 달 현금'} ·{' '}
            {cost(saved.preview.total)} · 기록 {doc?.id}
          </p>
        )}
        <ScreenDialog open={!!detail} title="TC 합성 비용 행 상세" onCancel={() => setDetail(null)}>
          {detail && (
            <>
              <h3>{detail.name}</h3>
              <p>
                {cost(detail.cost)} · {detail.recognition} · 합성 가정
              </p>
              <p>
                원천 키 {detail.key} ·{' '}
                {detail.included
                  ? '별도 비용 사건 한 번 합산'
                  : 'GPU 단가의 포함 설명 행 · 추가 합산 제외'}
              </p>
              <p>
                DEMO-TC-DETAIL-r1 · 원장 projection만 합산하며 구형 엔진 합계는 더하지 않습니다.
              </p>
              <ScreenAction onClick={() => setDetail(null)}>행 상세 닫기</ScreenAction>
            </>
          )}
        </ScreenDialog>
      </div>
    </ScreenPanel>
  )
}
