'use client'
import { useRef, useState, type ReactNode } from 'react'
import type { TcaLedgerDetailDto } from '@/application/enterprise/dtos/ui-editing'
import type { MeasurementPreviewFields } from '@/application/enterprise/use-cases/observations'
import {
  editorNonNegative,
  MAX_DECIMAL_TEXT_LENGTH,
} from '@/application/enterprise/ui-number-input'
import { TcaResultDetail, formatTcaCost } from './tca-result-detail'
import type { ResultDocument3, ScenarioInput7 } from '@/application/tca/documents'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type { ExportedFile } from '@/application/ports/result-exporter'
import { ScreenAction, ScreenPanel, ScreenNotice } from './screen-primitives'
import styles from './screens.module.css'
import { ScreenDialog } from './screen-dialog'
import { usePresentationNavigation } from './presentation-navigation-context'
export interface ServerTcaActions {
  readonly preview: (scenario: ScenarioInput7) => Promise<void>
  readonly invalidatePreview: () => void
  readonly freeze: (scenario: ScenarioInput7, document: ResultDocument3) => Promise<void>
  readonly read: (runId: string) => Promise<void>
  readonly exportCsv: (projection: 'full' | 'restricted') => Promise<void>
}
export type ServerTcaFileReference = Pick<TcaEvaluationView, 'runId' | 'fingerprint'> & {
  readonly projection: 'full' | 'restricted'
}
export function ServerTcaPanel({
  initial,
  outcomeContext,
  view,
  file,
  fileReference,
  busy,
  actions,
  preview,
  ledger,
  fixedLedger,
  exportBlockedReason,
  fixedResult,
}: {
  readonly exportBlockedReason?: string
  readonly fixedResult?: ReactNode
  readonly ledger?: TcaLedgerDetailDto | null
  readonly fixedLedger?: TcaLedgerDetailDto | null
  readonly initial: ScenarioInput7
  readonly outcomeContext?: Pick<
    MeasurementPreviewFields,
    'definitionRevisionId' | 'period' | 'populationId' | 'unit'
  >
  readonly view: TcaEvaluationView | null
  readonly file: ExportedFile | null
  readonly fileReference?: ServerTcaFileReference | null
  readonly busy: boolean
  readonly preview: ResultDocument3 | null
  readonly actions: ServerTcaActions
}) {
  const presentation = usePresentationNavigation()
  const [label, setLabel] = useState(initial.workloadSetId),
    [confirm, setConfirm] = useState(false),
    [runId, setRunId] = useState(''),
    [outcomeAmount, setOutcomeAmount] = useState(
      initial.tca.outcome.status === 'calculated' ? initial.tca.outcome.quantity.value : '',
    ),
    [cohortComplete, setCohortComplete] = useState(true)
  const [outcomeRestored, setOutcomeRestored] = useState(false)
  const lastValidOutcome = useRef(outcomeAmount)
  const validOutcome = (text: string) =>
    !text.trim() || (text.length <= MAX_DECIMAL_TEXT_LENGTH && editorNonNegative(text))
  const outcomeValid = validOutcome(outcomeAmount)
  const scenario: ScenarioInput7 = {
      ...initial,
      workloadSetId: label,
      tca: {
        ...initial.tca,
        ...(outcomeContext && outcomeAmount.trim() && outcomeValid
          ? {
              outcomeDefinitionRevisionId: outcomeContext.definitionRevisionId,
              outcome: {
                status: 'calculated',
                definitionRevisionId: outcomeContext.definitionRevisionId,
                quantity: {
                  value: outcomeAmount,
                  unit: outcomeContext.unit,
                  period: outcomeContext.period,
                  populationId: outcomeContext.populationId,
                },
                cohortComplete,
                measurementKind: 'joint_quality_slo',
                confidence: 'assumed',
              },
            }
          : { outcome: { status: 'unknown', reasonCode: 'OUTCOME_NOT_MEASURED' } }),
      },
    },
    current = preview?.scenario.workloadSetId === label
  const cost = formatTcaCost
  const currentFile =
    file &&
    view &&
    !busy &&
    !exportBlockedReason &&
    (fileReference
      ? fileReference.runId === view.runId &&
        fileReference.fingerprint === view.fingerprint &&
        (fileReference.projection === 'restricted' || view.access === 'available')
      : fixedResult === undefined && view.access === 'available')
  return (
    <ScreenPanel title="서버 고정 TC 검토">
      <ScreenNotice title="서버 저장과 확인 범위">
        고정 원장과 근거 개정을 서버에서 확인합니다. 고객 청구·실제 절감액으로 해석하지 않습니다.
      </ScreenNotice>
      <label className={styles.form}>
        TC 검토 이름
        <input
          value={label}
          disabled={busy}
          onChange={(e) => {
            setLabel(e.target.value)
            actions.invalidatePreview()
          }}
        />
      </label>
      <label className={styles.form}>
        예상 유효 결과
        <input
          inputMode="decimal"
          value={outcomeAmount}
          aria-invalid={!outcomeValid || outcomeRestored}
          aria-describedby={!outcomeValid || outcomeRestored ? 'tca-outcome-error' : undefined}
          disabled={busy || !outcomeContext}
          onChange={(event) => {
            if (validOutcome(event.target.value)) lastValidOutcome.current = event.target.value
            setOutcomeAmount(event.target.value)
            setOutcomeRestored(false)
            actions.invalidatePreview()
          }}
          onBlur={(event) => {
            if (!outcomeValid) {
              setOutcomeAmount(lastValidOutcome.current)
              setOutcomeRestored(true)
              event.currentTarget.focus()
            }
          }}
        />
      </label>
      {(!outcomeValid || outcomeRestored) && (
        <p role="alert" id="tca-outcome-error">
          유효 결과는 0 이상의 {MAX_DECIMAL_TEXT_LENGTH}자 이내 10진수로 입력해 주세요. 작은 양수는
          0으로 반올림하지 않습니다. {outcomeRestored && '마지막 유효 입력을 복원했습니다.'}
        </p>
      )}
      <label>
        <input
          type="checkbox"
          checked={cohortComplete}
          disabled={busy}
          onChange={(event) => {
            setCohortComplete(event.target.checked)
            actions.invalidatePreview()
          }}
        />{' '}
        같은 코호트의 결과 정의·기간 완료 확인
      </label>
      {outcomeContext && (
        <p>
          결과 정의 {outcomeContext.definitionRevisionId} · {outcomeContext.period.start} ~{' '}
          {outcomeContext.period.end} · {outcomeContext.populationId} · {outcomeContext.unit} · 공동
          품질·SLO 가정
        </p>
      )}
      <div className={styles.actions}>
        <ScreenAction
          unavailableReason="입력·이전 단계와 현재 처리 상태를 확인해 주세요."
          unavailable={busy || !label.trim() || !outcomeValid}
          onClick={() => {
            actions.invalidatePreview()
            void actions.preview(scenario).catch(() => {})
          }}
        >
          서버 TC 미리보기
        </ScreenAction>
        <ScreenAction
          unavailableReason="입력·이전 단계와 현재 처리 상태를 확인해 주세요."
          unavailable={busy || !current}
          onClick={() => setConfirm(true)}
        >
          서버 TC 고정 저장
        </ScreenAction>
      </div>
      {preview && (
        <section aria-label="서버 TC 미리보기 결과">
          <p>
            저장 전 미리보기 · 지문 {preview.fingerprint} · {cost(preview.result.total)} · DB 고정
            전
          </p>
          <TcaResultDetail
            document={preview}
            preview
            ledger={ledger}
            discloseInputOrigin={!presentation}
          />
        </section>
      )}
      <ScreenDialog
        open={confirm}
        title="서버 TC 고정 저장 확인"
        onCancel={() => setConfirm(false)}
      >
        <p>현재 미리보기와 같은 고정 원장 개정으로 저장합니다.</p>
        <ScreenAction onClick={() => setConfirm(false)}>고정 취소</ScreenAction>
        <ScreenAction
          unavailableReason="입력·이전 단계와 현재 처리 상태를 확인해 주세요."
          unavailable={busy || !current}
          onClick={() => {
            setConfirm(false)
            if (preview) void actions.freeze(scenario, preview).catch(() => {})
          }}
        >
          고정 저장 확인
        </ScreenAction>
      </ScreenDialog>
      {view && !busy && (
        <>
          <p>
            서버 실행 {view.runId} · Input7 / Result3 · 고정 지문{' '}
            <span className={styles.hash} data-testid="tca-fingerprint">
              {view.fingerprint}
            </span>
          </p>
          {view.access === 'available' && view.document && (
            <p>
              엔진 아티팩트{' '}
              <span className={styles.hash} data-testid="engine-artifact-hash">
                {view.document.inputManifest?.engineArtifactHash ?? '과거 고정 결과 · 기록 없음'}
              </span>
            </p>
          )}
        </>
      )}
      {fixedResult === undefined ? (
        <>
          <label className={styles.form}>
            저장 TC 실행 ID
            <input value={runId} onChange={(e) => setRunId(e.target.value)} />
          </label>
          <ScreenAction
            unavailable={busy || !runId}
            unavailableReason={
              busy ? '요청을 처리하고 있습니다.' : '고정 계산 ID를 먼저 확인하세요.'
            }
            onClick={() => void actions.read(runId).catch(() => {})}
          >
            서버 TC 실행 조회
          </ScreenAction>
          {view && (
            <section aria-label="서버 고정 TC 결과">
              {view.access === 'restricted' || view.document === null ? (
                <ScreenNotice warning title="현재 접근 제한">
                  금액·원문·근거는 반환되지 않았습니다. {view.restrictionCodes.join(', ')}
                </ScreenNotice>
              ) : (
                <>
                  <p>
                    검토 {view.document.scenario.workloadSetId} · 총비용{' '}
                    {cost(view.document.result.total)}
                  </p>
                  <TcaResultDetail
                    document={view.document}
                    ledger={fixedLedger}
                    discloseInputOrigin={!presentation}
                  />
                  {view.sourceWarnings.map((w) => (
                    <ScreenNotice key={w.sourceRevisionId} warning title={`원천 상태 ${w.state}`}>
                      고정 근거 {w.sourceRevisionId}. 과거 결과의 현재 read 권한을 확인했습니다.
                    </ScreenNotice>
                  ))}
                </>
              )}
              <div className={styles.actions}>
                <ScreenAction
                  unavailableReason="입력·이전 단계와 현재 처리 상태를 확인해 주세요."
                  unavailable={busy || !!exportBlockedReason}
                  onClick={() => void actions.exportCsv('restricted').catch(() => {})}
                >
                  서버 제한 메타 CSV 받기
                </ScreenAction>
                <ScreenAction
                  unavailableReason="입력·이전 단계와 현재 처리 상태를 확인해 주세요."
                  unavailable={busy}
                  onClick={() => void actions.read(view.runId).catch(() => {})}
                >
                  현재 권한으로 TC 다시 조회
                </ScreenAction>
              </div>
            </section>
          )}
        </>
      ) : (
        fixedResult
      )}
      <div className={styles.actions}>
        <ScreenAction
          unavailable={busy || !!exportBlockedReason || view?.access !== 'available'}
          unavailableReason={
            exportBlockedReason ?? '현재 권한으로 고정 계산을 확인한 뒤 파일을 받을 수 있습니다.'
          }
          onClick={() => void actions.exportCsv('full').catch(() => {})}
        >
          서버 전체 CSV 받기
        </ScreenAction>
      </div>
      {exportBlockedReason && <p role="status">{exportBlockedReason}</p>}
      {currentFile && (
        <section aria-label="서버 CSV 확인">
          <p>{file.fileName} · 서버가 현재 read·보고 이용 권리를 다시 확인한 파일</p>
          <textarea
            aria-label="서버 CSV 본문"
            readOnly
            value={file.content}
            rows={8}
            className={styles.form}
          />
        </section>
      )}
    </ScreenPanel>
  )
}
