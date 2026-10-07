'use client'
import { useState } from 'react'
import {
  EnterpriseInvestmentApiClient,
  type InvestmentServerView,
  type PortfolioServerPreview,
  type PortfolioServerEvaluation,
  type PortfolioServerSelection,
} from '@/infrastructure/api-client/enterprise-investment-api-client'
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
  ScreenNotice,
  ScreenPanel,
} from '@/presentation/enterprise/screen-primitives'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import styles from '@/presentation/enterprise/screens.module.css'
const api = new EnterpriseInvestmentApiClient(serverWorkspaceApi)
export function ServerInvestmentPanel({
  bootstrap: b,
  kind,
}: {
  bootstrap: ServerWorkspaceBootstrap
  kind: 'resource' | 'contract' | 'portfolio'
}) {
  const scope = b.scenario.tca,
    initial =
      kind === 'resource'
        ? b.resourceFields
        : kind === 'contract'
          ? b.contractFields
          : b.portfolioFields,
    [name, setName] = useState(initial.name),
    [view, setView] = useState<InvestmentServerView | null>(null),
    [preview, setPreview] = useState<PortfolioServerPreview | null>(null),
    [evaluation, setEvaluation] = useState<PortfolioServerEvaluation | null>(null),
    [selection, setSelection] = useState<PortfolioServerSelection | null>(null),
    [confirm, setConfirm] = useState(false)
  const command = useServerCommand(() => {
    setView(null)
    setPreview(null)
    setEvaluation(null)
    setSelection(null)
  })
  const load = async (signal: AbortSignal) => {
    const id = serverRef(kind)
    if (id) {
      const r = await api.read(scope, kind, id, undefined, signal)
      signal.throwIfAborted()
      setView(r)
      setName(r.revision.name)
      if (kind === 'portfolio') {
        const run = serverRef('portfolioRun')
        if (run) {
          const fingerprint=serverRef('portfolioFingerprint')
          if(!fingerprint)throw new Error('고정 평가 지문이 필요합니다.')
          const e = await api.readEvaluation(scope, id, run, fingerprint, signal)
          signal.throwIfAborted()
          setEvaluation(e)
        }
      }
    }
  }
  useServerInitialLoad(load, command.run)
  const save = () =>
    command.run(async (signal) => {
      const fields = { ...initial, name },
        key = command.key(`${kind}-save`, { fields, revision: view?.revision.id })
      let r: InvestmentServerView
      if (view)
        r = await api.revise(
          scope,
          kind,
          view.identity.id,
          fields,
          view.revision.id,
          view.identity.generation,
          key,
          signal,
        )
      else if (kind === 'resource')
        r = await api.create(scope, kind, { ...b.resourceFields, name }, key, signal)
      else if (kind === 'contract')
        r = await api.create(scope, kind, { ...b.contractFields, name }, key, signal)
      else r = await api.create(scope, kind, { ...b.portfolioFields, name }, key, signal)
      signal.throwIfAborted()
      setView(r)
      setPreview(null)
      setEvaluation(null)
      setSelection(null)
      rememberServerRef(kind, r.identity.id)
    })
  return (
    <ScreenPanel
      title={
        kind === 'resource'
          ? '서버 공유 자원'
          : kind === 'contract'
            ? '서버 계약 조건'
            : '서버 투자 조합'
      }
    >
      <ScreenNotice title="합성 가정 · 서버 고정 개정">
        {kind === 'contract'
          ? '가정 계약을 체결·확정 지급으로 표시하지 않습니다.'
          : kind === 'resource'
            ? '미확인 원천 비용과 가용량을 0으로 확정하지 않습니다.'
            : '고정 대안 평가를 참조합니다. 선택은 승인·예산 연결과 별도입니다.'}
      </ScreenNotice>
      {command.error && <p role="alert">{command.error}</p>}
      <label className={styles.form}>
        {kind === 'resource' ? '자원 이름' : kind === 'contract' ? '계약 이름' : '조합 이름'}
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            setPreview(null)
          }}
        />
      </label>
      <ScreenAction unavailable={command.busy || !name.trim()} onClick={() => void save()}>
        서버 {kind === 'resource' ? '자원' : kind === 'contract' ? '계약' : '조합'} 개정 저장
      </ScreenAction>
      <ScreenAction unavailable={command.busy} onClick={() => void command.run(load)}>
        현재 권한으로 {kind === 'resource' ? '자원' : kind === 'contract' ? '계약' : '조합'} 다시
        조회
      </ScreenAction>
      {view && (
        <p data-testid="investment-revision">
          고정 개정 {view.revision.id} · 세대 {view.identity.generation} · {view.revision.name}
        </p>
      )}
      {kind === 'contract' && view && 'termination' in view.revision && (
        <p>
          상태 {view.revision.status} · 해지 {view.revision.termination} · 실제 지급{' '}
          {view.revision.paymentEvents.length}건
        </p>
      )}
      {kind === 'resource' && view && 'capacity' in view.revision && (
        <p>
          가용량 {view.revision.capacity?.value ?? '미확인'} · 원천 비용{' '}
          {view.revision.costLines.length}행
        </p>
      )}
      {kind === 'portfolio' && (
        <>
          <ScreenAction
            unavailable={command.busy || !view}
            onClick={() =>
              void command.run(async (signal) => {
                if (!view) return
                const p = await api.preview(scope, view.identity.id, view.revision.id, signal)
                signal.throwIfAborted()
                setPreview(p)
              })
            }
          >
            서버 조합 미리보기
          </ScreenAction>
          <ScreenAction
            unavailable={command.busy || !preview || !view}
            onClick={() => setConfirm(true)}
          >
            서버 조합 고정 저장
          </ScreenAction>
          {preview && <p>미리보기 지문 {preview.fingerprint} · 고정 전</p>}
          {evaluation && (
            <p data-testid="portfolio-fingerprint">
              고정 평가 {evaluation.id} · 지문 {evaluation.document.fingerprint}
            </p>
          )}
          <ScreenAction
            unavailable={command.busy || !evaluation || !view}
            onClick={() =>
              void command.run(async (signal) => {
                if (!evaluation || !view) return
                const input = {
                  evaluationRunId: evaluation.id,
                  fingerprint: evaluation.document.fingerprint,
                  reason: '합성 가정 선택 · 비용·품질 조건 추가 검증',
                  expectedCurrentDecisionId: selection?.id ?? null,
                  disposition: 'selected' as const,
                  followUpConditions: ['완전 비용·품질 근거 확인 전 승인 보류'],
                }
                const s = await api.select(
                  scope,
                  view.identity.id,
                  input,
                  command.key('portfolio-select', input),
                  signal,
                )
                signal.throwIfAborted()
                setSelection(s)
                rememberServerRef('portfolioSelection', s.id)
              })
            }
          >
            고정 조합 선택 기록
          </ScreenAction>
          {selection && (
            <p data-testid="portfolio-selection">
              선택 {selection.id} · {selection.disposition} · 승인·예산 연결 전
            </p>
          )}
          <ScreenDialog
            open={confirm}
            title="조합 고정 저장 확인"
            onCancel={() => setConfirm(false)}
          >
            <p>현재 조합 세대와 미리보기 지문을 서버에서 다시 확인합니다.</p>
            <ScreenAction onClick={() => setConfirm(false)}>조합 고정 취소</ScreenAction>
            <ScreenAction
              unavailable={command.busy}
              onClick={() => {
                setConfirm(false)
                void command.run(async (signal) => {
                  if (!view || !preview) return
                  const input = {
                    revisionId: view.revision.id,
                    expectedGeneration: view.identity.generation,
                    previewFingerprint: preview.fingerprint,
                  }
                  const e = await api.freeze(
                    scope,
                    view.identity.id,
                    input,
                    command.key('portfolio-freeze', input),
                    signal,
                  )
                  signal.throwIfAborted()
                  setEvaluation(e)
                  rememberServerRef('portfolioRun', e.id)
                  rememberServerRef('portfolioFingerprint',e.document.fingerprint)
                })
              }}
            >
              조합 고정 저장 확인
            </ScreenAction>
          </ScreenDialog>
        </>
      )}
    </ScreenPanel>
  )
}
