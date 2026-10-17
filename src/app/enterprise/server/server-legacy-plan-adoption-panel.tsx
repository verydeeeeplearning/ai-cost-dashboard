'use client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { useState } from 'react'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { ResultDocument3 } from '@/application/tca/documents'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import {
  EnterpriseLegacyPlanLedgerApiClient,
  type LegacyPlanLedgerDraft,
  type LegacyPlanLedgerPreview,
  type LegacyPlanLedgerProof,
  type SavedLegacyPlanLedger,
} from '@/infrastructure/api-client/enterprise-legacy-plan-ledger-api-client'
import {
  EnterpriseTcaLedgerApiClient,
  type TcaServerLedger,
} from '@/infrastructure/api-client/enterprise-tca-ledger-api-client'
import { EnterpriseTcaApiClient } from '@/infrastructure/api-client/enterprise-tca-api-client'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
} from '@/presentation/enterprise/screen-primitives'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import { TcaResultDetail } from '@/presentation/enterprise/tca-result-detail'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
  serverRef,
  rememberServerRef,
} from './server-workspace-session'
import styles from '@/presentation/enterprise/enterprise-editor.module.css'
const plans = new EnterpriseLegacyPlanLedgerApiClient(serverWorkspaceApi),
  tca = new EnterpriseTcaApiClient(serverWorkspaceApi),
  ledgerReads = new EnterpriseTcaLedgerApiClient(serverWorkspaceApi)
export function ServerLegacyPlanAdoptionPanel({ scope }: { readonly scope: EnterpriseScopeDto }) {
  const [run, setRun] = useState(''),
    [boundary, setBoundary] = useState(''),
    [serviceBindings, setServiceBindings] = useState(''),
    [selection, setSelection] = useState<LegacyPlanLedgerDraft['selection']>('selected'),
    [periodText, setPeriodText] = useState('[]'),
    [periodIds, setPeriodIds] = useState(''),
    [preview, setPreview] = useState<LegacyPlanLedgerPreview | null>(null),
    [saved, setSaved] = useState<SavedLegacyPlanLedger | null>(null),
    [proof, setProof] = useState<LegacyPlanLedgerProof | null>(null),
    [tcPreview, setTcPreview] = useState<ResultDocument3 | null>(null),
    [view, setView] = useState<TcaEvaluationView | null>(null),
    [fixedLedger, setFixedLedger] = useState<TcaServerLedger | null>(null),
    [detailReadFailed, setDetailReadFailed] = useState(false),
    [confirm, setConfirm] = useState<'adopt' | 'freeze' | null>(null)
  const command = useServerCommand(() => {
    setPreview(null)
    setSaved(null)
    setProof(null)
    setTcPreview(null)
    setView(null)
    setFixedLedger(null)
    setConfirm(null)
  })
  const readFixedDetails = async (
    v: TcaEvaluationView,
    ledgerId: string | null,
    signal: AbortSignal,
  ) => {
    setFixedLedger(null)
    setDetailReadFailed(false)
    if (!v.document || !ledgerId) return
    try {
      const detail = await ledgerReads.read(
        scope,
        ledgerId,
        v.document.scenario.tca.ledgerRevisionId,
        signal,
      )
      signal.throwIfAborted()
      setFixedLedger(detail)
    } catch {
      signal.throwIfAborted()
      setDetailReadFailed(true)
    }
  }
  const load = async (signal: AbortSignal) => {
    setProof(null)
    setView(null)
    setFixedLedger(null)
    const projection = serverRef('legacyProjection'),
      fixed = serverRef('legacyTcaRun')
    if (projection) {
      const p = await plans.read(scope, projection, signal)
      signal.throwIfAborted()
      setProof(p)
    }
    if (fixed) {
      const v = await tca.read(scope, fixed, signal)
      signal.throwIfAborted()
      setView(v)
      await readFixedDetails(v, serverRef('legacyLedger'), signal)
    }
  }
  useServerInitialLoad(load, command.run)
  const invalidate = () => {
    setPreview(null)
    setSaved(null)
    setTcPreview(null)
    setConfirm(null)
  }
  const draft = (): LegacyPlanLedgerDraft => ({
    sourceRunId: run,
    selection,
    boundaryRevisionId: boundary,
    ...(serviceBindings.trim()
      ? { serviceBindingRevisionIds: serviceBindings.split(/[,\s]+/).filter(Boolean) }
      : {}),
    periods: JSON.parse(periodText),
    periodIds: periodIds
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean),
  })
  return (
    <ScreenPanel title="공급 후보 고정 계획 원장 채택">
      <ScreenNotice title="원래 실행을 보존하는 합성 계획 채택">
        원래 고정 run과 workload 등록, 비용 경계 및 명시적 기간 연결이 필요합니다. 미리보기는
        저장하지 않습니다. 채택은 새 원장과 근거를 만들며 TC 고정·선택·승인·지급은 별도 행동입니다.
      </ScreenNotice>
      <div className={styles.stack}>
        <label>
          채택 원천 run ID
          <input
            value={run}
            disabled={command.busy}
            onChange={(e) => {
              setRun(e.target.value)
              invalidate()
            }}
          />
        </label>
        <label>
          채택 원장 경계 ID
          <input
            value={boundary}
            disabled={command.busy}
            onChange={(e) => {
              setBoundary(e.target.value)
              invalidate()
            }}
          />
        </label>
        <label>
          서비스 반영에 사용할 고정 업무 매핑 개정
          <input
            value={serviceBindings}
            disabled={command.busy}
            onChange={(event) => {
              setServiceBindings(event.target.value)
              invalidate()
            }}
            aria-describedby="legacy-service-bindings-help"
          />
        </label>
        <p id="legacy-service-bindings-help">
          서비스 비용 경계에는 업무 연결에서 저장한 매핑 개정을 지정합니다. 여러 개는 쉼표로
          구분합니다. 서버가 원래 계산 결과와 고정 서비스·기간·분할 비중을 다시 확인합니다.
        </p>
        <label>
          고정 공급 선택
          <select
            value={selection}
            disabled={command.busy}
            onChange={(e) => {
              setSelection(e.target.value as LegacyPlanLedgerDraft['selection'])
              invalidate()
            }}
          >
            <option value="selected">선택 공급 후보</option>
            <option value="baseline">기준 공급 후보</option>
          </select>
        </label>
        <label>
          채택 기간 ID · 쉼표 구분
          <input
            value={periodIds}
            disabled={command.busy}
            onChange={(e) => {
              setPeriodIds(e.target.value)
              invalidate()
            }}
          />
        </label>
        <label>
          명시적 기간 연결 JSON
          <textarea
            value={periodText}
            disabled={command.busy}
            onChange={(e) => {
              setPeriodText(e.target.value)
              invalidate()
            }}
          />
        </label>
      </div>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <ScreenAction
        unavailable={command.busy || !run || !boundary || !periodIds}
        unavailableReason={
          command.busy
            ? '요청을 처리하고 있습니다.'
            : !run
              ? '고정 계산를 먼저 확인하세요.'
              : !boundary
                ? '비용 경계를 먼저 확인하세요.'
                : '평가 기간를 먼저 확인하세요.'
        }
        onClick={() =>
          void command.run(async (signal) => {
            const p = await plans.preview(scope, draft(), signal)
            signal.throwIfAborted()
            setPreview(p)
          })
        }
      >
        고정 원천 채택 미리보기
      </ScreenAction>
      <ScreenAction
        unavailable={command.busy || !preview || !!saved}
        unavailableReason={
          command.busy
            ? '요청을 처리하고 있습니다.'
            : !preview
              ? '현재 미리보기를 먼저 확인하세요.'
              : '이미 고정한 기록입니다. 현재 기록을 다시 확인하세요.'
        }
        onClick={() => setConfirm('adopt')}
      >
        새 계획 원장 채택
      </ScreenAction>
      <ScreenAction
        unavailable={command.busy}
        unavailableReason={'요청을 처리하고 있습니다.'}
        onClick={() => void command.run(load)}
      >
        현재 권한으로 채택 근거·TC 다시 조회
      </ScreenAction>
      {preview && (
        <p data-testid="legacy-adoption-preview">
          저장 전 · {preview.projection.rows.length}개 원천 행 · {preview.lines.length}개 원장 행 ·
          합성 의존 · 채택 지문 {preview.previewFingerprint}
        </p>
      )}
      {proof && (
        <div data-testid="legacy-adoption-proof">
          <p>
            고정 원천 증명 {proof.id} · 원래 run {proof.sourceRunId} · 고정 가격{' '}
            {proof.referenceSnapshot.releaseId} · 선택 {proof.selection} · 합성 의존
          </p>
          <p>
            원문 입력 해시 {proof.revisionInputHash} · 결과 해시 {proof.sourceResultHash} · 원천
            증명 해시 {proof.payloadHash}
          </p>
          <p>공유비는 미배부로 유지하며 같은 원천 행을 직접비에 다시 더하지 않습니다.</p>
        </div>
      )}
      {saved && (
        <p data-testid="legacy-adoption-saved">
          새 계획 원장 {saved.ledgerId} · 고정 개정 {saved.revision.id} · 세대 {saved.generation} ·
          TC 고정 전
        </p>
      )}
      <ScreenAction
        unavailable={command.busy || !saved}
        unavailableReason={
          command.busy ? '요청을 처리하고 있습니다.' : '저장한 고정 기록를 먼저 확인하세요.'
        }
        onClick={() =>
          void command.run(async (signal) => {
            if (!saved) return
            const p = await tca.preview(scope, saved.scenario, signal)
            signal.throwIfAborted()
            setTcPreview(p)
          })
        }
      >
        채택 원장 TC 미리보기
      </ScreenAction>
      <ScreenAction
        unavailable={command.busy || !saved || !tcPreview}
        unavailableReason={
          command.busy
            ? '요청을 처리하고 있습니다.'
            : !saved
              ? '저장한 고정 기록를 먼저 확인하세요.'
              : '제공 원가 미리보기를 먼저 확인하세요.'
        }
        onClick={() => setConfirm('freeze')}
      >
        채택 원장 새 TC 고정
      </ScreenAction>
      {tcPreview && (
        <div aria-label="채택 원장 TC 미리보기">
          <TcaResultDetail document={tcPreview} preview ledger={saved} />
        </div>
      )}
      {detailReadFailed && (
        <ScreenNotice warning title="채택 고정 원장 상세 재조회 필요">
          고정 TC 결과는 유지하며 상세는 현재 권한으로 다시 조회해야 합니다.
        </ScreenNotice>
      )}
      {view && (
        <div data-testid="legacy-adoption-fixed">
          <p>
            채택 TC run {view.runId} · 지문 {view.fingerprint} · 현재 접근 {view.access}
          </p>
          {view.document ? (
            <TcaResultDetail document={view.document} ledger={fixedLedger} />
          ) : (
            <p>현재 읽기 권한이 없어 금액과 근거를 표시하지 않습니다.</p>
          )}
        </div>
      )}
      {confirm && (
        <ScreenDialog
          title={confirm === 'adopt' ? '새 계획 원장 채택 확인' : '채택 원장 TC 고정 확인'}
          open={true}
          onCancel={() => setConfirm(null)}
        >
          <p>원래 실행과 과거 고정 TC 결과를 유지합니다.</p>
          <ScreenAction
            unavailable={command.busy}
            unavailableReason={'요청을 처리하고 있습니다.'}
            onClick={() => setConfirm(null)}
          >
            채택 확인 취소
          </ScreenAction>
          <ScreenAction
            unavailable={command.busy}
            unavailableReason={'요청을 처리하고 있습니다.'}
            onClick={() =>
              void command.run(async (signal) => {
                if (confirm === 'adopt' && preview) {
                  const input = draft(),
                    s = await plans.save(
                      scope,
                      input,
                      preview.previewFingerprint,
                      command.key('legacy-adopt', {
                        input,
                        fingerprint: preview.previewFingerprint,
                      }),
                      signal,
                    )
                  signal.throwIfAborted()
                  setSaved(s)
                  setProof(s.projection)
                  setPreview(null)
                  rememberServerRef('legacyProjection', s.projection.id)
                  rememberServerRef('legacyLedger', s.ledgerId)
                } else if (confirm === 'freeze' && saved && tcPreview) {
                  const body = {
                      scenario: saved.scenario,
                      previewFingerprint: tcPreview.fingerprint,
                    },
                    s = await tca.freeze(scope, body, command.key('legacy-freeze', body), signal),
                    v = await tca.read(scope, s.id, signal)
                  signal.throwIfAborted()
                  await readFixedDetails(v, saved.ledgerId, signal)
                  rememberServerRef('legacyTcaRun', s.id)
                  setView(v)
                  setTcPreview(null)
                }
                setConfirm(null)
              })
            }
          >
            채택 확인 실행
          </ScreenAction>
        </ScreenDialog>
      )}
    </ScreenPanel>
  )
}
