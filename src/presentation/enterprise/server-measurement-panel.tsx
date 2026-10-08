'use client'
import { useEffect, useState } from 'react'
import type { MeasurementKind } from '@/application/enterprise/dtos/ui-editing'
import type {
  MeasurementImportViewDto,
  MeasurementDatasetViewDto,
  ObservationViewDto,
} from '@/application/enterprise/dtos/observations'
import { ScreenAction, ScreenPanel, ScreenNotice, ScreenTable } from './screen-primitives'
import styles from './screens.module.css'
import { ScreenDialog } from './screen-dialog'
export interface ServerMeasurementActions {
  readonly invalidateImport: () => void
  readonly preview: (text: string, cohortId: string, kind: MeasurementKind) => Promise<void>
  readonly selectKind?: (kind: MeasurementKind) => void
  readonly validate: () => Promise<void>
  readonly confirm: () => Promise<void>
  readonly reject: () => Promise<void>
  readonly read: () => Promise<void>
  readonly economic: (investment: string) => Promise<void>
}
export function ServerMeasurementPanel({
  initialText,
  initialKind = 'outcome',
  examples,
  initialCohortId,
  imported,
  dataset,
  economic,
  busy,
  actions,
}: {
  readonly initialKind?: MeasurementKind
  readonly examples?: Readonly<Record<MeasurementKind, string>>
  readonly initialCohortId: string
  readonly initialText: string
  readonly imported: MeasurementImportViewDto | null
  readonly dataset: MeasurementDatasetViewDto | null
  readonly economic: ObservationViewDto | null
  readonly busy: boolean
  readonly actions: ServerMeasurementActions
}) {
  const [kind, setKind] = useState<MeasurementKind>(initialKind),
    [text, setText] = useState(initialText),
    [cohortId, setCohortId] = useState(initialCohortId),
    [filename, setFilename] = useState('합성 실적 기본 파일'),
    [confirm, setConfirm] = useState(false),
    [investment, setInvestment] = useState('10000000'),
    [fileError, setFileError] = useState(''),
    [fileLoading, setFileLoading] = useState(false)
  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (active) setCohortId(initialCohortId)
    })
    return () => {
      active = false
    }
  }, [initialCohortId])
  return (
    <ScreenPanel title="서버 실적 확인·정정">
      <ScreenNotice title="합성 실적 · 서버 고정 개정">
        미리보기·검증·확정은 각각 저장 단계입니다. 정정은 새 import와 같은 dataset의 현재
        개정·generation으로 저장합니다.
      </ScreenNotice>
      <label className={styles.form}>
        실적 종류
        <select
          value={kind}
          disabled={busy}
          onChange={(event) => {
            const next = event.target.value as MeasurementKind
            setKind(next)
            setText(examples?.[next] ?? '')
            setFilename('합성 ' + next + ' 예시')
            setConfirm(false)
            actions.selectKind?.(next)
            actions.invalidateImport()
          }}
        >
          <option value="outcome">결과 완료</option>
          <option value="quality">품질 · 공동 판정</option>
          <option value="labor">공수 · 원단위 시간</option>
          <option value="billing" disabled>
            청구 · typed import 계약 연결 필요
          </option>
        </select>
      </label>
      <ScreenAction
        unavailable={busy || !examples}
        onClick={() => {
          setText(examples?.[kind] ?? '')
          setFilename('합성 ' + kind + ' 예시')
          actions.invalidateImport()
        }}
      >
        같은 종류의 합성 실적 예시 불러오기
      </ScreenAction>
      <label className={styles.form}>
        실적 JSON 입력
        <textarea
          value={text}
          rows={8}
          onChange={(event) => {
            setText(event.target.value)
            actions.invalidateImport()
          }}
        />
      </label>
      <label className={styles.form}>
        실적 코호트 ID
        <input
          value={cohortId}
          disabled={busy || !!dataset}
          onChange={(e) => {
            setCohortId(e.target.value)
            actions.invalidateImport()
          }}
        />
      </label>
      <p>같은 업무·정의·기간·코호트의 확정 실적은 기존 dataset을 조회한 뒤 정정합니다.</p>
      <label className={styles.form}>
        합성 실적 파일
        <input
          type="file"
          disabled={busy || fileLoading}
          accept=".json,application/json"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (!f) return
            actions.invalidateImport()
            setFileError('')
            setFileLoading(true)
            if (f.size > 5 * 1024 * 1024) {
              setFileError('5 MB 이하의 실적 파일을 선택해 주세요.')
              setFileLoading(false)
              return
            }
            void f
              .text()
              .then((t) => {
                setText(t)
                setFilename(f.name)
                setFileLoading(false)
              })
              .catch(() => {
                setFileError('파일을 읽지 못했습니다.')
                setFileLoading(false)
              })
          }}
        />
      </label>
      <p>선택 파일: {filename} · 합성 JSON 실적 원천 · CSV parser 연결은 별도 검증 범위</p>
      {fileError && <p role="alert">{fileError}</p>}
      <div className={styles.actions}>
        <ScreenAction
          unavailableReason="입력·이전 단계와 현재 처리 상태를 확인해 주세요."
          unavailable={busy || fileLoading || !!fileError || !cohortId.trim()}
          onClick={() => void actions.preview(text, cohortId.trim(), kind).catch(() => {})}
        >
          서버 실적 미리보기 저장
        </ScreenAction>
        <ScreenAction
          unavailableReason="입력·이전 단계와 현재 처리 상태를 확인해 주세요."
          unavailable={busy || !imported || imported.import.state !== 'preview'}
          onClick={() => void actions.validate().catch(() => {})}
        >
          서버 실적 검증
        </ScreenAction>
        <ScreenAction
          unavailableReason="입력·이전 단계와 현재 처리 상태를 확인해 주세요."
          unavailable={busy || imported?.import.state !== 'validated'}
          onClick={() => setConfirm(true)}
        >
          {dataset ? '서버 실적 정정 확인' : '서버 실적 확정 확인'}
        </ScreenAction>
        <ScreenAction
          unavailableReason="입력·이전 단계와 현재 처리 상태를 확인해 주세요."
          unavailable={
            busy ||
            !imported ||
            imported.import.state === 'confirmed' ||
            imported.import.state === 'rejected'
          }
          onClick={() => void actions.reject().catch(() => {})}
        >
          서버 import 반려
        </ScreenAction>
      </div>
      {imported && (
        <section aria-label="서버 실적 import">
          <p>
            서버 import {imported.import.id} · {imported.import.state} · generation{' '}
            {imported.import.generation} · 결과 확정 {imported.outcomeConfirmed ? '예' : '아니오'}
          </p>
          <p>
            원천 해시 {imported.import.sourceHash} · parser {imported.import.parserVersion}
          </p>
          <p>
            검증 오류 {imported.import.errors.length}건 · validation hash{' '}
            {imported.import.validationHash ?? '아직 없음'}
          </p>
        </section>
      )}
      <ScreenDialog
        open={confirm}
        title={dataset ? '같은 dataset에 새 실적 개정 저장' : '서버 실적 확정 저장'}
        onCancel={() => setConfirm(false)}
      >
        <p>서버가 현재 권리와 고정 개정·generation을 다시 확인합니다.</p>
        <ScreenAction onClick={() => setConfirm(false)}>실적 확정 취소</ScreenAction>
        <ScreenAction
          unavailableReason="입력·이전 단계와 현재 처리 상태를 확인해 주세요."
          unavailable={busy}
          onClick={() => {
            setConfirm(false)
            void actions.confirm().catch(() => {})
          }}
        >
          실적 확정 저장
        </ScreenAction>
      </ScreenDialog>
      {dataset && (
        <section aria-label="서버 확정 실적">
          <p>
            자료 종류 {dataset.revision.measurementKind} · 고정 dataset {dataset.revision.entityId}{' '}
            · 개정 {dataset.revision.id} · revision {dataset.revision.revisionNo} · generation{' '}
            {dataset.generation} · 합성 {String(dataset.syntheticDependency)}
          </p>
          <ScreenTable label="서버 확정 실적 행" headings={['원천 행', '종류', '결과 ID']}>
            {dataset.revision.records.map((row, i) => (
              <tr key={i}>
                <th scope="row">{row.sourceRecordKey}</th>
                <td>{row.kind}</td>
                <td>{row.kind === 'outcome' ? row.outcomeId : '해당 없음'}</td>
              </tr>
            ))}
          </ScreenTable>
          <ScreenAction
            unavailableReason="입력·이전 단계와 현재 처리 상태를 확인해 주세요."
            unavailable={busy}
            onClick={() => void actions.read().catch(() => {})}
          >
            현재 권한으로 실적 다시 조회
          </ScreenAction>
          <label className={styles.form}>
            ROI 투자 가정 (KRW)
            <input
              value={investment}
              inputMode="decimal"
              onChange={(e) => setInvestment(e.target.value)}
            />
          </label>
          <ScreenAction
            unavailableReason="입력·이전 단계와 현재 처리 상태를 확인해 주세요."
            unavailable={busy || dataset.revision.measurementKind === 'labor'}
            onClick={() => void actions.economic(investment).catch(() => {})}
          >
            서버 경제성 고정 평가
          </ScreenAction>
        </section>
      )}
      {economic?.revision.recordKind === 'economic_evaluation' && (
        <section aria-label="서버 고정 경제성">
          <p>
            Economic1 실행 {economic.revision.id} · 결과 해시{' '}
            {economic.revision.document.resultHash}
          </p>
          <p>
            총비용 {economic.revision.document.cost.amount ?? '미산정'} · 고유 유효 결과{' '}
            {economic.revision.document.outcome.value ?? '미확인'}
          </p>
          <p>
            순편익 {economic.revision.document.value.netBenefit ?? '미산정'} · 편익 근거{' '}
            {economic.revision.document.value.basis ?? '미확인'}
          </p>
          <p>
            ROI {economic.revision.document.roi.ratio ?? '미산정'} · basis{' '}
            {economic.revision.document.roi.basis ?? '미확인'} · 투자 가정 기준 · 합성 입력
          </p>
        </section>
      )}
    </ScreenPanel>
  )
}
