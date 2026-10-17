'use client'
import { ServerReadableState } from '@/presentation/enterprise/server-readable-state'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { useWorkspaceShellContext } from './server-workspace-shell-context'
import { useRef, useState } from 'react'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import { DecisionPreviewSummary } from '@/presentation/enterprise/decision-preview-summary'
import type {
  DecisionCaseViewDto,
  DecisionPreviewDto,
} from '@/application/enterprise/dtos/decisions'
import type {
  DecisionEvaluationViewDto,
  DecisionRecordDto,
} from '@/application/enterprise/dtos/decision-commands'
import { EnterpriseDecisionApiClient } from '@/infrastructure/api-client/enterprise-decision-api-client'
import type { ServerWorkspaceBootstrap } from './server-workspace-types'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
  serverRef,
  rememberServerRef,
} from './server-workspace-session'
import {
  ScreenAction,
  ScreenLink,
  ScreenNotice,
  ScreenPanel,
  ScreenTable,
} from '@/presentation/enterprise/screen-primitives'
import { DecisionBaselineNotice } from '@/presentation/enterprise/decision-baseline-notice'
import { ServerCommandRecovery } from '@/presentation/enterprise/server-command-recovery'
import { formatTcaCost } from '@/presentation/enterprise/tca-result-detail'
import editor from '@/presentation/enterprise/enterprise-editor.module.css'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import styles from '@/presentation/enterprise/screens.module.css'
const api = new EnterpriseDecisionApiClient(serverWorkspaceApi)
const matchesPreview = (
  value: DecisionEvaluationViewDto,
  preview: DecisionPreviewDto,
  scope: Pick<DecisionEvaluationViewDto, 'organizationId' | 'dataMode'>,
) =>
  value.organizationId === scope.organizationId &&
  value.dataMode === scope.dataMode &&
  value.caseRevisionId === preview.caseRevisionId &&
  value.document.fingerprint === preview.previewFingerprint &&
  value.document.inputManifestHash === preview.document.inputManifestHash &&
  value.document.resultHash === preview.document.resultHash &&
  canonicalJson(value.document.result) === canonicalJson(preview.document.result)
export function ServerDecisionPanel({
  bootstrap: b,
  review = false,
}: {
  bootstrap: ServerWorkspaceBootstrap
  review?: boolean
}) {
  const scope = b.scenario.tca,
    [view, setView] = useState<DecisionCaseViewDto | null>(null),
    [preview, setPreview] = useState<DecisionPreviewDto | null>(null),
    [previewView, setPreviewView] = useState<DecisionCaseViewDto | null>(null),
    [needsPreview, setNeedsPreview] = useState(false),
    [previewNotice, setPreviewNotice] = useState(''),
    [evaluation, setEvaluation] = useState<DecisionEvaluationViewDto | null>(null),
    [record, setRecord] = useState<DecisionRecordDto | null>(null),
    [reason, setReason] = useState('합성 가정 검토 · 완전 비용·품질 근거 확인 필요'),
    [confirm, setConfirm] = useState(false),
    [detail, setDetail] = useState<string | null>(null)
  const retainOnError = useRef(false)
  const command = useServerCommand(() => {
    if (retainOnError.current) {
      retainOnError.current = false
      setConfirm(false)
      return
    }
    setView(null)
    setPreview(null)
    setPreviewView(null)
    setPreviewNotice('')
    setEvaluation(null)
    setRecord(null)
    setDetail(null)
  })
  const load = async (signal: AbortSignal) => {
    const v = await api.read(scope, b.decision.decisionCase.id, { signal })
    signal.throwIfAborted()
    setView(v)
    if (preview && preview.caseRevisionId !== v.revision.id) {
      setNeedsPreview(true)
      setPreviewNotice(
        '이전 미리보기와 검토 이유를 보존했습니다. 현재 안건으로 새 미리보기를 확인한 뒤 다시 고정하세요.',
      )
    }
    const run = serverRef('decisionRun')
    if (run) {
      const e = await api.readEvaluation(scope, v.decisionCase.id, run, signal)
      signal.throwIfAborted()
      setEvaluation(e)
    }
    const r = serverRef('decisionRecord')
    if (r) {
      const saved = await api.readRecord(scope, v.decisionCase.id, r, signal)
      signal.throwIfAborted()
      setRecord(saved)
    }
  }
  useServerInitialLoad(load, command.run)
  useWorkspaceShellContext(b, undefined, undefined, view?.revision.period, view?.revision)
  return (
    <ScreenPanel title={review ? '서버 고정 검토·선택' : '서버 대안 비교'}>
      <ScreenNotice title="합성 후보 · 고정 서버 근거">
        비용 경계와 품질은 미확인입니다. 현재 선택·보류 기록을 별도로 저장하고 승인으로 해석하지
        않습니다.
      </ScreenNotice>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <ServerCommandRecovery
        error={command.error}
        errorDetails={command.errorDetails}
        busy={command.busy}
        onRead={() => void command.run(load)}
        onRetry={needsPreview ? undefined : command.retry}
      />
      {view && (
        <>
          <p>
            안건 {view.revision.name} · 고정 개정 {view.revision.id}
          </p>
          <DecisionBaselineNotice revision={view.revision} />
          <ScreenLink
            href={`/enterprise/${scope.organizationId}/decision-cases/${view.decisionCase.id}/workspace?dataMode=demo`}
          >
            의사결정 그래프 열기
          </ScreenLink>
          <ScreenTable
            label="고정 서버 후보"
            headings={['후보', '비용 범위', '품질', '응답시간', '금액 근거']}
          >
            {view.alternatives.map((a) => (
              <tr key={a.id}>
                <th scope="row">{a.name}</th>
                <td>
                  <ServerReadableState kind="costCoverage" value={a.costCoverage} />
                </td>
                <td>{a.qualityRatio ?? '미확인'}</td>
                <td>
                  {a.responseTime
                    ? `${a.responseTime.statistic} · ${a.responseTime.valueMs}ms${a.responseTime.coverage === 'complete_lifecycle' ? '' : ' · 범위 확인 필요'}`
                    : '미확인'}
                </td>
                <td>
                  <ScreenAction onClick={() => setDetail(a.id)}>금액 근거 · {a.name}</ScreenAction>
                </td>
              </tr>
            ))}
          </ScreenTable>
        </>
      )}
      <ScreenDialog
        open={detail !== null && view !== null}
        title="고정 대안 금액 원천 상세"
        onCancel={() => setDetail(null)}
      >
        {view &&
          view.alternatives
            .filter((a) => a.id === detail)
            .map((a) => (
              <div key={a.id} className={editor.stack}>
                <p>
                  현재 read로 허용된 고정 안건 {view.revision.id} · 대안 {a.id} · hash{' '}
                  {a.payloadHash} · 담당 {view.revision.ownerRole}
                </p>
                <p>
                  기간 {a.period.start} ~ {a.period.end} · 비용 범위 {a.costCoverage} · 합성{' '}
                  {scope.dataMode}
                </p>
                {a.components.map((component) => (
                  <div key={component.id}>
                    <p>
                      고정 요소 {component.id} · 공수 {component.humanMinutes ?? '미확인'}분
                    </p>
                    {component.costLines.map((line) => (
                      <section key={line.economicEventId}>
                        <h3>{line.sourceLineKey}</h3>
                        <p>
                          {formatTcaCost(line.cost)} · {line.recognitionBasis} · {line.inclusion}
                        </p>
                        <p>
                          기간 {line.period.start} ~ {line.period.end} · 원천 사건{' '}
                          {line.economicEventId} · 부모 사건{' '}
                          {line.includedInEconomicEventId ?? '없음'} · 제외 이유{' '}
                          {line.exclusionReason ?? '해당 없음'}
                        </p>
                      </section>
                    ))}
                  </div>
                ))}
                {a.assumptions.map((assumption, index) => (
                  <p key={index}>
                    가정 {assumption.field}: {assumption.statement}
                  </p>
                ))}
                {a.evidence.map((ref, index) => (
                  <p key={index}>
                    근거 {ref.dataType} · {ref.scope} · {ref.revisionId} · 적용{' '}
                    {ref.applicabilityRevisionId}
                  </p>
                ))}
                <p>
                  포함 사건은 고정 엔진에서 한 번씩 합산합니다. 상세는 이 안건 개정의 원천이며 다른
                  실행의 원천을 대신하지 않습니다.
                </p>
              </div>
            ))}
        <ScreenAction onClick={() => setDetail(null)}>금액 원천 상세 닫기</ScreenAction>
      </ScreenDialog>
      <ScreenAction
        unavailableReason={
          command.busy ? '요청을 처리하고 있습니다.' : '필요한 입력과 선행 저장을 확인해 주세요.'
        }
        unavailable={command.busy || !view || view.revision.baselineAlternativeRevisionId === null}
        onClick={() =>
          void command.run(async (signal) => {
            if (!view) return
            const shownView = needsPreview
              ? await api.read(scope, view.decisionCase.id, { signal })
              : view
            signal.throwIfAborted()
            const p = await api.preview(
              scope,
              shownView.decisionCase.id,
              shownView.revision.id,
              command.key('decision-preview', shownView.revision.id),
              signal,
            )
            signal.throwIfAborted()
            if (
              p.caseRevisionId !== shownView.revision.id ||
              p.previewFingerprint !== p.document.fingerprint ||
              p.document.result.inputManifest.casePayloadHash !== shownView.revision.payloadHash
            )
              throw new Error('미리보기의 안건 개정이 일치하지 않습니다.')
            setView(shownView)
            setPreview(p)
            setPreviewView(shownView)
            setEvaluation(null)
            setNeedsPreview(false)
            setPreviewNotice('')
          })
        }
      >
        서버 대안 평가 미리보기
      </ScreenAction>
      <ScreenAction
        unavailableReason={
          command.busy ? '요청을 처리하고 있습니다.' : '필요한 입력과 선행 저장을 확인해 주세요.'
        }
        unavailable={
          command.busy ||
          !preview ||
          needsPreview ||
          preview.caseRevisionId !== view?.revision.id ||
          view?.revision.baselineAlternativeRevisionId === null
        }
        onClick={() => setConfirm(true)}
      >
        서버 대안 평가 고정 저장
      </ScreenAction>
      {preview && previewView && <DecisionPreviewSummary view={previewView} preview={preview} />}
      {previewNotice && <p role="alert">{previewNotice}</p>}
      {evaluation && preview && previewView && matchesPreview(evaluation, preview, scope) && (
        <>
          <p role="status">화면의 미리보기와 같은 평가를 고정했습니다.</p>
          <DecisionPreviewSummary view={previewView} preview={preview} evaluation={evaluation} />
        </>
      )}
      {evaluation && (
        <p data-testid="decision-fingerprint">
          고정 평가 {evaluation.id} · 지문 {evaluation.document.fingerprint}
        </p>
      )}
      {review && evaluation && (
        <ScreenLink
          href={`/enterprise/synthetic-server/review-output?${new URLSearchParams({ organizationId: scope.organizationId, kind: 'decision', runId: evaluation.id, fingerprint: evaluation.document.fingerprint })}`}
        >
          현재 고정 안건의 P01 출력
        </ScreenLink>
      )}
      <label className={styles.form}>
        검토 기록 사유
        <input value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <ScreenAction
        unavailableReason={
          command.busy ? '요청을 처리하고 있습니다.' : '필요한 입력과 선행 저장을 확인해 주세요.'
        }
        unavailable={
          command.busy ||
          !evaluation ||
          !view ||
          needsPreview ||
          evaluation.caseRevisionId !== view.revision.id ||
          !reason.trim()
        }
        onClick={() =>
          void command.run(async (signal) => {
            if (!evaluation || !view) return
            const input = {
              expectedCaseRevisionId: view.revision.id,
              evaluationRunId: evaluation.id,
              expectedCurrentDecisionRecordId: view.currentDecisionRecordId,
              selectionType: 'defer' as const,
              selectedAlternativeRevisionId: null,
              reason,
              conditions: ['완전 비용·품질 검증 후 재검토'],
            }
            const r = await api.record(
              scope,
              view.decisionCase.id,
              input,
              command.key('decision-record', input),
              signal,
            )
            signal.throwIfAborted()
            setRecord(r)
            rememberServerRef('decisionRecord', r.id)
            setView(await api.read(scope, view.decisionCase.id, { signal }))
          })
        }
      >
        고정 평가에 보류 기록 저장
      </ScreenAction>
      {record && (
        <p data-testid="decision-record">
          기록 {record.id} · {record.selectionType} · {record.reason}
        </p>
      )}
      <ScreenAction
        unavailableReason={
          command.busy ? '요청을 처리하고 있습니다.' : '필요한 입력과 선행 저장을 확인해 주세요.'
        }
        unavailable={command.busy}
        onClick={() => void command.run(load)}
      >
        현재 권한으로 검토 다시 조회
      </ScreenAction>
      <ScreenDialog
        open={confirm}
        title="대안 평가 고정 저장 확인"
        onCancel={() => setConfirm(false)}
      >
        <ScreenAction
          unavailableReason={
            command.busy ? '요청을 처리하고 있습니다.' : '필요한 입력과 선행 저장을 확인해 주세요.'
          }
          onClick={() => setConfirm(false)}
        >
          평가 고정 취소
        </ScreenAction>
        <ScreenAction
          unavailableReason={
            command.busy ? '요청을 처리하고 있습니다.' : '필요한 입력과 선행 저장을 확인해 주세요.'
          }
          unavailable={command.busy || needsPreview}
          onClick={() => {
            setConfirm(false)
            void command.run(async (signal) => {
              if (!view || !preview || needsPreview || preview.caseRevisionId !== view.revision.id)
                return
              setEvaluation(null)
              const input = {
                expectedCaseRevisionId: preview.caseRevisionId,
                previewFingerprint: preview.previewFingerprint,
              }
              try {
                const e = await api.freeze(
                  scope,
                  view.decisionCase.id,
                  input,
                  command.key('decision-freeze', input),
                  signal,
                )
                signal.throwIfAborted()
                const mismatch = () => {
                  retainOnError.current = true
                  setNeedsPreview(true)
                  setPreviewNotice(
                    '저장 결과가 화면의 미리보기와 일치하지 않습니다. 새 미리보기를 확인해야 합니다.',
                  )
                  return new Error('평가 결과 일치 확인이 필요합니다.')
                }
                if (!matchesPreview(e, preview, scope)) throw mismatch()
                const checked = await api.readEvaluation(scope, view.decisionCase.id, e.id, signal)
                signal.throwIfAborted()
                if (checked.id !== e.id || !matchesPreview(checked, preview, scope))
                  throw mismatch()
                setEvaluation(checked)
                rememberServerRef('decisionRun', checked.id)
              } catch (error) {
                if (
                  error instanceof PlatformApiError &&
                  ['STALE_REVISION', 'FINGERPRINT_CHANGED'].includes(error.code)
                ) {
                  retainOnError.current = true
                  setNeedsPreview(true)
                  setPreviewNotice(
                    '이전 미리보기와 검토 이유를 보존했습니다. 현재 안건으로 새 미리보기를 확인한 뒤 다시 고정하세요.',
                  )
                } else if (error instanceof PlatformApiError && error.status >= 500) {
                  retainOnError.current = true
                }
                throw error
              }
            })
          }}
        >
          대안 평가 고정 저장 확인
        </ScreenAction>
      </ScreenDialog>
    </ScreenPanel>
  )
}
