'use client'
import { usePresentationEditGuard } from '@/presentation/enterprise/presentation-edit-guard'
import { useState } from 'react'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  DecisionCaseViewDto,
  DecisionPreviewDto,
} from '@/application/enterprise/dtos/decisions'
import type { DecisionEvaluationViewDto } from '@/application/enterprise/dtos/decision-commands'
import {
  presentationDecisionFields,
  type PresentationDecisionInput,
} from '@/application/enterprise/presentation-decision-input'
import { EnterpriseDecisionApiClient } from '@/infrastructure/api-client/enterprise-decision-api-client'
import { DecisionPreviewSummary } from '@/presentation/enterprise/decision-preview-summary'
import {
  ScreenAction,
  ScreenPanel,
  ScreenNotice,
  ScreenLink,
} from '@/presentation/enterprise/screen-primitives'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { ServerCommandRecovery } from '@/presentation/enterprise/server-command-recovery'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
  rememberServerRef,
  serverRef,
} from '../server/server-workspace-session'
import styles from '@/presentation/enterprise/screens.module.css'

const api = new EnterpriseDecisionApiClient(serverWorkspaceApi)
export function PresentationDecisionEditor({
  scope,
  initial,
  workspaceHref,
}: {
  readonly scope: EnterpriseScope
  readonly initial: DecisionCaseViewDto
  readonly workspaceHref?: string
}) {
  const [view, setView] = useState<DecisionCaseViewDto | null>(null),
    [draft, setDraft] = useState<PresentationDecisionInput>({
      baselineCost: '',
      alternativeCost: '',
      baselineMinutes: '',
      alternativeMinutes: '',
      quality: '',
    }),
    [dirty, setDirty] = useState(false),
    [preview, setPreview] = useState<DecisionPreviewDto | null>(null),
    [fixed, setFixed] = useState<DecisionEvaluationViewDto | null>(null)
  const command = useServerCommand(() => {
    setPreview(null)
    setFixed(null)
  })
  usePresentationEditGuard(dirty, command.busy)
  const load = async (signal: AbortSignal) => {
    const current = await api.read(scope, initial.decisionCase.id, { signal })
    const inputs = current.alternatives.map((a) => ({
      cost: a.components[0]?.costLines[0]?.cost,
      minutes: a.components[0]?.humanMinutes,
    }))
    const amount = (index: number) => {
      const c = inputs[index]?.cost
      return c?.status === 'calculated' ? c.value.amount : ''
    }
    signal.throwIfAborted()
    setView(current)
    setDraft({
      baselineCost: amount(0),
      alternativeCost: amount(1),
      baselineMinutes: inputs[0]?.minutes ?? '',
      alternativeMinutes: inputs[1]?.minutes ?? '',
      quality: current.alternatives[1]?.qualityRatio ?? '',
    })
    setDirty(false)
    setPreview(null)
    const id = serverRef('decisionEvaluation')
    if (id) {
      const evaluation = await api.readEvaluation(scope, current.decisionCase.id, id, signal)
      signal.throwIfAborted()
      if (evaluation.caseRevisionId === current.revision.id) setFixed(evaluation)
    }
  }
  useServerInitialLoad(load, command.run)
  const fields = [
    ['baselineCost', '기준 계획 직접비'],
    ['alternativeCost', '변경 계획 직접비'],
    ['baselineMinutes', '기준 계획 공수(분)'],
    ['alternativeMinutes', '변경 계획 공수(분)'],
    ['quality', '계획 품질 비율(미확인 가능)'],
  ] as const
  const href = workspaceHref && fixed ? `${workspaceHref}&evaluationRunId=${fixed.id}` : null
  if ([401, 403, 404].includes(command.errorDetails?.status ?? 0))
    return (
      <>
        <ServerCommandErrorView error={command.error} details={command.errorDetails} />
        <ScreenAction onClick={() => void command.run(load)}>
          현재 권한으로 초안 다시 조회
        </ScreenAction>
      </>
    )
  return (
    <ScreenPanel title="초안의 비교 입력">
      <ScreenNotice title="검토 입력의 범위">
        같은 업무와 기간의 직접비·공수 계획을 저장합니다. 품질과 완료 건수는 근거가 없으면
        미확인으로 남습니다. 이전 초안은 보존됩니다.
      </ScreenNotice>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <ServerCommandRecovery
        error={command.error}
        errorDetails={command.errorDetails}
        busy={command.busy}
        onRead={() => void command.run(load)}
        onRetry={command.retry}
      />
      <fieldset disabled={!view || command.busy} className={styles.form}>
        {fields.map(([key, label]) => (
          <label key={key}>
            {label}
            <input
              inputMode="decimal"
              value={draft[key]}
              onChange={(e) => {
                setDraft({ ...draft, [key]: e.target.value })
                setDirty(true)
                setPreview(null)
                setFixed(null)
              }}
            />
          </label>
        ))}
      </fieldset>
      <ScreenAction
        unavailable={!view || command.busy || !dirty}
        unavailableReason="현재 초안 조회와 입력 변경이 필요합니다."
        onClick={() =>
          void command.run(async (signal) => {
            if (!view) return
            const input = {
              fields: presentationDecisionFields(view, draft),
              expectedRevisionId: view.revision.id,
              expectedGeneration: view.decisionCase.generation,
            }
            const saved = await api.revise(
              scope,
              view.decisionCase.id,
              input,
              command.key('decision-input', input),
              signal,
            )
            signal.throwIfAborted()
            setView(saved)
            setDirty(false)
            setFixed(null)
          })
        }
      >
        비교 입력을 새 개정으로 저장
      </ScreenAction>
      <ScreenAction
        unavailable={!view || command.busy || dirty || view.alternatives.length < 2}
        unavailableReason="두 후보의 입력을 먼저 저장해 주세요."
        onClick={() =>
          void command.run(async (signal) => {
            if (!view) return
            const value = await api.preview(
              scope,
              view.decisionCase.id,
              view.revision.id,
              command.key('decision-preview', view.revision.id),
              signal,
            )
            signal.throwIfAborted()
            setPreview(value)
          })
        }
      >
        저장한 입력으로 비교
      </ScreenAction>
      <ScreenAction
        unavailable={!view || !preview || dirty || command.busy}
        unavailableReason="현재 입력의 비교 결과가 필요합니다."
        onClick={() =>
          void command.run(async (signal) => {
            if (!view || !preview) return
            const input = {
              expectedCaseRevisionId: view.revision.id,
              previewFingerprint: preview.previewFingerprint,
            }
            const saved = await api.freeze(
              scope,
              view.decisionCase.id,
              input,
              command.key('decision-freeze', input),
              signal,
            )
            signal.throwIfAborted()
            setFixed(saved)
            rememberServerRef('decisionEvaluation', saved.id)
          })
        }
      >
        이 비교 평가 고정
      </ScreenAction>
      <ScreenAction
        unavailable={command.busy || !dirty}
        unavailableReason="취소할 변경이 없습니다."
        onClick={() => void command.run(load)}
      >
        입력 변경 취소
      </ScreenAction>
      {view && preview && (
        <DecisionPreviewSummary view={view} preview={preview} evaluation={fixed ?? undefined} />
      )}
      {fixed && (
        <p>
          고정 평가 지문{' '}
          <span data-testid="presentation-decision-fingerprint">{fixed.document.fingerprint}</span>
        </p>
      )}
      {href && <ScreenLink href={href}>고정 평가의 검토·선택으로 이동</ScreenLink>}
    </ScreenPanel>
  )
}
