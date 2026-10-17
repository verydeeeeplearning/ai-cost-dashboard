'use client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { useState } from 'react'
import type { ResultDocument3, ScenarioInput7 } from '@/application/tca/documents'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type { PublishedPriceObservationData } from '@/application/reference-data/price-observations'
import {
  EnterprisePublicPriceApiClient,
  groupPublicApiCandidates,
  publicCandidateDraft,
  type PublicApiCandidate,
} from '@/infrastructure/api-client/enterprise-public-price-api-client'
import {
  EnterpriseTcaLedgerApiClient,
  type TcaServerLedger,
} from '@/infrastructure/api-client/enterprise-tca-ledger-api-client'
import { EnterpriseTcaApiClient } from '@/infrastructure/api-client/enterprise-tca-api-client'
import { formatTcaCost } from '@/presentation/enterprise/tca-result-detail'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
} from '@/presentation/enterprise/screen-primitives'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import type { ServerWorkspaceBootstrap } from './server-workspace-types'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
  serverRef,
  rememberServerRef,
} from './server-workspace-session'
import editor from '@/presentation/enterprise/enterprise-editor.module.css'
const prices = new EnterprisePublicPriceApiClient(serverWorkspaceApi),
  ledgers = new EnterpriseTcaLedgerApiClient(serverWorkspaceApi),
  tca = new EnterpriseTcaApiClient(serverWorkspaceApi)
type CandidateState = {
  readonly ledger?: TcaServerLedger
  readonly preview?: ResultDocument3
  readonly fixed?: TcaEvaluationView
}
const reference = (c: PublicApiCandidate, kind: 'Ledger' | 'Run') =>
  `publicApi${kind}-${c.observations[0]!.price.id}`
export function ServerPublicApiCandidatesPanel({
  bootstrap: b,
}: {
  bootstrap: ServerWorkspaceBootstrap
}) {
  const [data, setData] = useState<PublishedPriceObservationData | null>(null),
    [states, setStates] = useState<Readonly<Record<string, CandidateState>>>({}),
    [requests, setRequests] = useState('20000'),
    [inputTokens, setInputTokens] = useState('2000'),
    [outputTokens, setOutputTokens] = useState('500'),
    [confirm, setConfirm] = useState<PublicApiCandidate | null>(null)
  const command = useServerCommand(() => {
    setStates({})
  })
  const profile = b.publicApi,
    scope = b.scenario.tca
  const update = (key: string, value: CandidateState) =>
    setStates((old) => ({ ...old, [key]: value }))
  const load = async (signal: AbortSignal) => {
    if (!profile) return
    const d = await prices.read(profile.releaseId, signal),
      next: Record<string, CandidateState> = {}
    for (const c of groupPublicApiCandidates(d)) {
      const ledgerId = serverRef(reference(c, 'Ledger')),
        runId = serverRef(reference(c, 'Run'))
      next[c.key] = {
        ...(ledgerId ? { ledger: await ledgers.read(scope, ledgerId, undefined, signal) } : {}),
        ...(runId ? { fixed: await tca.read(scope, runId, signal) } : {}),
      }
    }
    signal.throwIfAborted()
    setData(d)
    setStates(next)
  }
  useServerInitialLoad(load, command.run)
  if (!profile) return null
  const candidates = data ? groupPublicApiCandidates(data) : []
  const boundary = { ...b.ledgerDraft.boundary, reportingCurrency: 'USD' }
  const quantities = Object.values(states).flatMap((s) =>
    s.ledger
      ? [
          s.ledger.revision.lines
            .map((line) => `${line.quantity?.value}:${line.quantity?.unit}`)
            .join('|'),
        ]
      : [],
  )
  const differentQuantities = new Set(quantities).size > 1
  const input = { requests, inputTokens, outputTokens }
  const scenario = (ledger: TcaServerLedger): ScenarioInput7 => ({
    ...b.scenario,
    tca: {
      ...b.scenario.tca,
      boundaryRevisionId: ledger.boundary.id,
      boundaryHash: ledger.boundary.payloadHash,
      ledgerRevisionId: ledger.revision.id,
      ledgerHash: ledger.revision.payloadHash,
    },
  })
  return (
    <ScreenPanel title="문의 초안 · 고정 공개 API 두 후보">
      <ScreenNotice title="실제 고정 공개 가격 · 합성 사용량">
        OpenRouter 경유 원문 가격입니다. 합성 발행·권리 설정·수집 시계이며 실제 이용권과 최초 수집
        시각은 미확인입니다. 공수·재시도·지역·적용일·품질이 없으면 전체 TCA는 미확인으로 유지합니다.
      </ScreenNotice>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <fieldset className={editor.fieldset}>
        <legend>다음 저장의 공통 사용량 가정</legend>
        <label className={editor.stack}>
          문의 초안 건수
          <input
            aria-label="문의 초안 건수"
            inputMode="numeric"
            value={requests}
            onChange={(e) => {
              setRequests(e.target.value)
              setStates((old) =>
                Object.fromEntries(
                  Object.entries(old).map(([k, v]) => [k, { ...v, preview: undefined }]),
                ),
              )
            }}
          />
        </label>
        <label className={editor.stack}>
          건당 입력 토큰
          <input
            aria-label="건당 입력 토큰"
            inputMode="numeric"
            value={inputTokens}
            onChange={(e) => {
              setInputTokens(e.target.value)
              setStates((old) =>
                Object.fromEntries(
                  Object.entries(old).map(([k, v]) => [k, { ...v, preview: undefined }]),
                ),
              )
            }}
          />
        </label>
        <label className={editor.stack}>
          건당 출력 토큰
          <input
            aria-label="건당 출력 토큰"
            inputMode="numeric"
            value={outputTokens}
            onChange={(e) => {
              setOutputTokens(e.target.value)
              setStates((old) =>
                Object.fromEntries(
                  Object.entries(old).map(([k, v]) => [k, { ...v, preview: undefined }]),
                ),
              )
            }}
          />
        </label>
      </fieldset>
      <p>
        비교 경계 기간 {boundary.period.start} ~ {boundary.period.end} · {boundary.period.timeZone}{' '}
        · {boundary.reportingCurrency} · {boundary.recognitionBasis} · 합성 업무 범위
      </p>
      {differentQuantities && (
        <ScreenNotice warning title="공통 수량 비교 보류">
          각 후보의 저장 토큰 수량이 다릅니다. 같은 공통 수량으로 정정한 후 비교합니다. 이전 고정
          실행은 원래 수량으로 보존합니다.
        </ScreenNotice>
      )}
      <p>
        공수: 미입수 · 재시도 사용량: 미입수 · 성공 성과: 미입수. 같은 기간·USD·공수/재시도 누락
        조건으로 직접비 부분금액을 비교합니다. 토큰 수량이 다른 저장 개정은 같은 수량으로 정정 후
        비교합니다.
      </p>
      <ScreenAction
        unavailable={command.busy}
        unavailableReason={'요청을 처리하고 있습니다.'}
        onClick={() => void command.run(load)}
      >
        현재 권한으로 공개 후보 다시 조회
      </ScreenAction>
      {data && (
        <p data-testid="public-api-release">
          고정 발행 {data.releaseId} · hash {data.contentHash}
        </p>
      )}
      {data && candidates.length === 0 && (
        <p>발행된 API 가격이 없습니다. 후보를 임의로 채우지 않습니다.</p>
      )}
      {candidates.map((c) => {
        const p = c.observations[0]!.price,
          state = states[c.key] ?? {},
          result = state.fixed?.document?.result
        return (
          <section key={c.key} aria-label={c.name} className={editor.stack}>
            <h3>{c.name}</h3>
            <p>
              {p.provider} / {p.channel} · 지역 {p.region ?? '미확인'} · 통화 {p.currency} · 적용일{' '}
              {p.effectiveFrom ?? '미확인'} ~ {p.effectiveUntil ?? '미확인'} · 상태{' '}
              {p.effectiveDateStatus}
            </p>
            <p>
              시장 {JSON.stringify(p.market ?? {})} · 조건 {JSON.stringify(p.conditions)} · 지역
              exact·품질 적합성 미확인
            </p>
            <p>
              백만 토큰 입력 {c.rates.input_token ?? '미입수'} / 출력{' '}
              {c.rates.output_token ?? '미입수'} {p.currency} · cache/request 가격 미입수
            </p>
            {c.observations.map((o) => (
              <details key={o.price.id}>
                <summary>{o.price.dimension} 가격 개정·원문</summary>
                <p>
                  가격 {o.price.id} · hash {o.price.contentHash} · 원문 단가 {o.price.rate}{' '}
                  {o.price.currency}/{o.price.unitQuantity} {o.price.dimension}
                </p>
                {o.evidence.map((e) => (
                  <p key={e.id}>
                    <a href={e.sourceUrl} target="_blank" rel="noreferrer">
                      원문 출처
                    </a>{' '}
                    · evidence {e.id} · raw hash {e.rawHash} · 합성 관측 시계 {e.observedAt}
                  </p>
                ))}
              </details>
            ))}
            <ScreenAction
              unavailable={command.busy}
              unavailableReason={'요청을 처리하고 있습니다.'}
              onClick={() => setConfirm(c)}
            >
              공개 후보 수량 저장 · {c.name}
            </ScreenAction>
            {state.ledger && (
              <>
                <p data-testid={`public-ledger-${c.name}`}>
                  원장 {state.ledger.ledgerId} · 개정 {state.ledger.revision.id} · 경계{' '}
                  {state.ledger.boundary.id} · 세대 {state.ledger.generation}
                </p>
                <p>
                  저장 수량{' '}
                  {state.ledger.revision.lines
                    .map(
                      (line) => `${line.quantity?.value ?? '미입수'} ${line.quantity?.unit ?? ''}`,
                    )
                    .join(' / ')}{' '}
                  · 합성 의존 · public_rate_estimate
                </p>
                <ScreenAction
                  unavailable={command.busy}
                  unavailableReason={'요청을 처리하고 있습니다.'}
                  onClick={() =>
                    void command.run(async (signal) => {
                      const preview = await tca.preview(scope, scenario(state.ledger!), signal)
                      signal.throwIfAborted()
                      update(c.key, { ...state, preview })
                    })
                  }
                >
                  공개 후보 TC 미리보기 · {c.name}
                </ScreenAction>
              </>
            )}
            {state.preview && (
              <div data-testid={`public-preview-${c.name}`}>
                <p>미리보기 · 전체 TCA {formatTcaCost(state.preview.result.total)}</p>
                <p>누락 {state.preview.result.completeness.missingFields.join(' · ')}</p>
                <ScreenAction
                  unavailable={command.busy}
                  unavailableReason={'요청을 처리하고 있습니다.'}
                  onClick={() =>
                    void command.run(async (signal) => {
                      const body = {
                          scenario: scenario(state.ledger!),
                          previewFingerprint: state.preview!.fingerprint,
                        },
                        saved = await tca.freeze(
                          scope,
                          body,
                          command.key(`public-freeze-${c.key}`, body),
                          signal,
                        ),
                        fixed = await tca.read(scope, saved.id, signal)
                      signal.throwIfAborted()
                      rememberServerRef(reference(c, 'Run'), saved.id)
                      update(c.key, { ledger: state.ledger, fixed })
                    })
                  }
                >
                  공개 후보 TC 고정 · {c.name}
                </ScreenAction>
              </div>
            )}
            {state.fixed && (
              <div data-testid={`public-fixed-${c.name}`}>
                <p>
                  고정 실행 {state.fixed.runId} · 지문 {state.fixed.fingerprint} · 접근{' '}
                  {state.fixed.access}
                </p>
                {result ? (
                  <>
                    <p>전체 TCA {formatTcaCost(result.total)}</p>
                    <p>
                      직접비 부분금액{' '}
                      {result.total.status === 'unknown'
                        ? (result.total.knownPartial?.amount.toString() ?? '미입수')
                        : '전체 미확인 필요'}{' '}
                      {p.currency}
                    </p>
                    <p>
                      누락 {result.completeness.missingFields.join(' · ')} · 완전성{' '}
                      {result.completeness.status}
                    </p>
                    <p>
                      선택 조건: 동일 수량·지역·적용일·공수·재시도·품질 확인 후 판단. boundaryTotal=
                      {String(result.claimEligibility.boundaryTotal)} / realizedSavings=
                      {String(result.claimEligibility.realizedSavings)}
                    </p>
                  </>
                ) : (
                  <p>현재 읽기 권한으로 금액·원문을 표시할 수 없습니다.</p>
                )}
                {state.fixed.sourceWarnings.map((w) => (
                  <p key={w.sourceRevisionId}>
                    원천 상태 {w.state} · {w.sourceRevisionId}
                  </p>
                ))}
              </div>
            )}
          </section>
        )
      })}
      <ScreenDialog
        open={confirm !== null}
        title="공개 후보 수량 저장 확인"
        onCancel={() => setConfirm(null)}
      >
        <p>
          {confirm?.name} · 문의 {requests}건 · 입력 {inputTokens} / 출력 {outputTokens} 토큰. 가격
          payload는 덮지 않으며 현재 process 권리를 서버에서 재검사합니다. 이전 고정 실행은
          보존합니다.
        </p>
        <ScreenAction onClick={() => setConfirm(null)}>공개 후보 저장 취소</ScreenAction>
        <ScreenAction
          unavailable={command.busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={() => {
            const c = confirm
            setConfirm(null)
            if (!c) return
            void command.run(async (signal) => {
              const state = states[c.key] ?? {},
                draft = publicCandidateDraft(c, boundary, profile.bindings, input),
                currentId = serverRef(reference(c, 'Ledger'))
              if (currentId && !state.ledger)
                throw new Error('현재 원장을 다시 조회한 뒤 저장해 주세요.')
              const saved = await ledgers.save(
                scope,
                draft,
                state.ledger ?? null,
                command.key(`public-save-${c.key}`, { draft, revision: state.ledger?.revision.id }),
                signal,
              )
              signal.throwIfAborted()
              rememberServerRef(reference(c, 'Ledger'), saved.ledgerId)
              update(c.key, { ledger: saved, fixed: state.fixed })
            })
          }}
        >
          공개 후보 새 개정 저장
        </ScreenAction>
      </ScreenDialog>
    </ScreenPanel>
  )
}
