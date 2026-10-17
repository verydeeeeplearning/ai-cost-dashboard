'use client'

import { useId, useState } from 'react'
import type { ModelPerformanceV3ViewDto } from '@/application/dtos/model-performance-view'
import styles from './metr-time-horizon-reference.module.css'

export function MetrTimeHorizonReference({
  reference,
  onSuiteChange,
  loading = false,
}: {
  readonly reference: ModelPerformanceV3ViewDto
  readonly onSuiteChange?: (suite: 'TH1.0' | 'TH1.1') => void
  readonly loading?: boolean
}) {
  const labelId = useId()
  const [success, setSuccess] = useState('0.5')
  const [model, setModel] = useState(reference.models[0]?.key ?? '')
  const [scaffold, setScaffold] = useState<string | null>(null)
  const metricId = success === '0.8' ? 'p80_horizon_length' : 'p50_horizon_length'
  const rows = reference.models.flatMap((row) => {
    const measurement = row.measurements.find((value) => value.metric === metricId)
    return measurement
      ? [{ row, measurement, scaffoldKey: JSON.stringify(measurement.conditions.scaffolds) }]
      : []
  })
  const groups = [
    ...new Map(
      rows.map((value) => [value.scaffoldKey, value.measurement.conditions.scaffolds]),
    ).entries(),
  ]
  const selectedGroup = groups.some(([key]) => key === scaffold) ? scaffold : groups[0]?.[0]
  const matching = rows.filter((value) => value.scaffoldKey === selectedGroup)
  const selected = matching.find((value) => value.row.key === model) ?? matching[0]
  const measurement = selected?.measurement
  const suite = measurement?.conditions.suiteVersion ?? 'TH1.1'
  const documentSuite = measurement?.conditions.inferenceConditions.documentSuiteVersion ?? suite
  const method =
    measurement?.conditions.inferenceConditions.methodology ?? 'https://arxiv.org/abs/2503.14499v4'
  const value = measurement?.value ?? null
  const beyond = value !== null && Number(value) > 960
  return (
    <section aria-labelledby={labelId} className={styles.reference} aria-busy={loading}>
      <h2 id={labelId}>METR 외부 과제 참고</h2>
      <p>과제 길이는 전문가가 성공적으로 끝내는 데 필요한 시간입니다. 단위는 분(min)입니다.</p>
      <p>평가 기관: {reference.source.name}</p>
      <p>
        {reference.source.kind === 'synthetic_fixture'
          ? '합성 시연 자료입니다.'
          : '고정 공개 참고 자료입니다.'}
      </p>
      <p>API 지연·agent 실행 시간·고객 성공률로 사용할 수 없습니다.</p>
      <label>
        결과 문서{' '}
        <select
          aria-label="결과 문서"
          value={documentSuite}
          disabled={!onSuiteChange || loading}
          onChange={(event) => {
            if (event.target.value === 'TH1.0' || event.target.value === 'TH1.1')
              onSuiteChange?.(event.target.value)
          }}
        >
          <option value="TH1.0">TH1.0</option>
          <option value="TH1.1">TH1.1</option>
        </select>
      </label>
      <label>
        성공 수준{' '}
        <select
          aria-label="성공 수준"
          value={success}
          onChange={(event) => setSuccess(event.target.value)}
        >
          <option value="0.5">50% 성공</option>
          <option value="0.8">80% 성공</option>
        </select>
      </label>
      <label>
        실행 scaffold{' '}
        <select
          aria-label="실행 scaffold"
          value={selectedGroup ?? ''}
          onChange={(event) => setScaffold(event.target.value)}
        >
          {groups.map(([key, values]) => (
            <option key={key} value={key}>
              {values.map((item) => item ?? '미확인 scaffold').join(' · ')}
            </option>
          ))}
        </select>
      </label>
      <p>출처에 묶인 scaffold 구성을 선택합니다. 개별 도구의 별도 성능을 계산하지 않습니다.</p>
      <label>
        모델{' '}
        <select
          aria-label="METR 모델"
          value={selected?.row.key ?? ''}
          onChange={(event) => setModel(event.target.value)}
        >
          {matching.map((item) => (
            <option key={item.row.key} value={item.row.key}>
              {item.row.sourceModel}
            </option>
          ))}
        </select>
      </label>
      <p>행 평가 suite: {suite} · 같은 행 suite·scaffold 조건에서만 직접 비교할 수 있습니다.</p>
      {documentSuite !== suite ? (
        <p role="status">
          문서 {documentSuite}에 평가 {suite} 관측행이 포함되어 있습니다. 문서 버전으로 평가를 다시
          라벨하지 않습니다. 문서 task version은 행의 task version 확인을 대신하지 않습니다.
        </p>
      ) : null}
      {loading ? <p role="status">고정 외부 참고를 읽는 중입니다.</p> : null}
      <p>전문가 과제 길이: {value === null ? '미확인' : `${value} 분`}</p>
      <p>
        지평 CI:{' '}
        {measurement?.low == null || measurement.high === null
          ? '미제공'
          : `${measurement.low}–${measurement.high} 분`}{' '}
        ·{' '}
        {measurement?.confidence?.level == null
          ? 'CI 수준 미확인'
          : `신뢰 수준 ${measurement.confidence.level}`}
      </p>
      <p>
        평가일 {measurement?.evaluatedAt ?? '미확인'} · 모델 발매일{' '}
        {selected?.row.releaseDate ?? '미확인'} · 조회일 {reference.source.retrievedAt}
      </p>
      <p>
        {measurement?.derivation === 'unknown' || !measurement
          ? '측정·외삽 구분 미확인'
          : measurement.derivation === 'extrapolated'
            ? '외삽'
            : '외부 자료의 적합 추정'}
      </p>
      {beyond ? (
        <p role="status">
          16시간 초과는 현재 과제군에서 측정 신뢰성이 제한됩니다. 원값을 보존하며 외삽 여부를 임의
          확정하지 않습니다.
        </p>
      ) : null}
      <p>
        {measurement?.conditions.inferenceConditions.pageUpdateStatus === 'ended'
          ? `${reference.source.lastActiveUpdate ?? '미확인'} · 페이지의 적극적인 갱신 종료입니다.`
          : `갱신 상태 미확인 · 마지막 갱신 ${reference.source.lastActiveUpdate ?? '미확인'}`}{' '}
        최신 모델 전체 평가를 뜻하지 않습니다.
      </p>
      <p>
        {reference.source.referenceRights === 'unconfirmed' ? '이용 권리 미확인' : '공개 참고 권리'}{' '}
        · 숫자 조회가 기업 적용이나 보고서 이용 허가는 아닙니다.
      </p>
      <p>{reference.source.citation}</p>
      <a href={method} target="_blank" rel="noreferrer noopener">
        방법론
      </a>{' '}
      <a href={reference.source.url} target="_blank" rel="noreferrer noopener">
        공식 고정 결과 출처
      </a>
      <p>
        원문 hash: {reference.source.rawHash ?? '미확인'} · 내용 hash:{' '}
        {reference.source.snapshotHash}
      </p>
    </section>
  )
}
