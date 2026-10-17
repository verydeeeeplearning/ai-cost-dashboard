'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { DecisionWorkspaceDto } from '@/application/enterprise/dtos/decision-workspace'
import type { DecisionMacroInvestmentPreviewDto } from '@/application/enterprise/dtos/decision-macro-investment'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { enterpriseId } from '@/infrastructure/api-client/enterprise-path'
import { DecisionMacroApiClient } from '@/infrastructure/api-client/decision-macro-api-client'
import { CostValueCell } from '@/presentation/components/cost-value-cell'
import { ScreenAction, ScreenPanel } from '@/presentation/enterprise/screen-primitives'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { formatPercent } from '@/presentation/view-models/format'
import { REASON_LABELS } from '@/presentation/copy'
import editor from '@/presentation/enterprise/enterprise-editor.module.css'
import shared from '@/presentation/enterprise/screens.module.css'

export interface DecisionMacroSelection {
  readonly alternativeRevisionId: string
  readonly policyId?: string
}
interface Props {
  readonly api: PlatformApiClient
  readonly view: DecisionWorkspaceDto
  readonly initialSelection?: DecisionMacroSelection
  readonly onSelection?: (selection: DecisionMacroSelection) => void
  readonly onDenied: (error: unknown) => void
  readonly canPrepare?: boolean
}
export function DecisionMacroInvestment(props: Props) {
  const urlKey = `${props.initialSelection?.alternativeRevisionId ?? ''}:${props.initialSelection?.policyId ?? ''}`
  const [navigation, setNavigation] = useState({ urlKey, selectedKey: urlKey, generation: 0 })
  // 직접 선택의 URL 반영은 초점을 유지하고, 외부 탐색에서만 요청을 다시 시작합니다.
  if (navigation.urlKey !== urlKey) {
    setNavigation({
      urlKey,
      selectedKey: urlKey,
      generation: navigation.generation + (navigation.selectedKey === urlKey ? 0 : 1),
    })
  }
  return (
    <MacroTarget
      key={[
        props.view.context.organizationId,
        props.view.context.dataMode,
        props.view.context.caseId,
        props.view.context.evaluationRunId,
        props.view.basis.fingerprint,
        navigation.generation,
      ].join(':')}
      {...props}
      onSelection={(selection) => {
        setNavigation((current) => ({
          ...current,
          selectedKey: `${selection.alternativeRevisionId}:${selection.policyId ?? ''}`,
        }))
        props.onSelection?.(selection)
      }}
    />
  )
}
function MacroTarget({
  api,
  view,
  initialSelection,
  onSelection,
  onDenied,
  canPrepare = false,
}: Props) {
  const client = useMemo(() => new DecisionMacroApiClient(api), [api])
  const alternatives = view.decisionCase.alternatives
  const [selection, setSelection] = useState<DecisionMacroSelection>(
    initialSelection ?? { alternativeRevisionId: alternatives[0]?.id ?? '' },
  )
  const [enabled, setEnabled] = useState(Boolean(initialSelection))
  const [attempt, setAttempt] = useState(0),
    [busy, setBusy] = useState(Boolean(initialSelection)),
    [message, setMessage] = useState('')
  const [preview, setPreview] = useState<DecisionMacroInvestmentPreviewDto | null>(null)
  const [preparing, setPreparing] = useState(false)
  const command = useRef<AbortController | null>(null),
    commandKey = useRef<string | null>(null)
  useEffect(() => () => command.current?.abort(), [])
  const working = busy || preparing
  const { organizationId, dataMode, caseId, evaluationRunId } = view.context
  const fingerprint = view.basis.fingerprint
  useEffect(() => {
    if (!enabled || dataMode !== 'demo') return
    const controller = new AbortController()
    const input = {
      organizationId,
      dataMode,
      caseId,
      evaluationRunId,
      evaluationFingerprint: fingerprint,
      alternativeRevisionId: selection.alternativeRevisionId,
    }
    void client
      .preview(input, controller.signal, selection.policyId)
      .then((value) => {
        controller.signal.throwIfAborted()
        if (
          Object.entries(input).some(
            ([name, expected]) => value[name as keyof typeof input] !== expected,
          ) ||
          value.basis !== 'fixed_cash_flow_and_adopted_macro' ||
          value.financeConfirmed !== false ||
          value.syntheticDependency !== true ||
          value.selectedPolicyId !== (selection.policyId ?? null) ||
          (selection.policyId &&
            !value.candidates.some(
              (candidate) => candidate.id === selection.policyId && candidate.available,
            )) ||
          (value.reference &&
            (value.reference.currentRateConfirmed !== false ||
              value.reference.companyWaccConfirmed !== false ||
              value.reference.sourceUnit !== 'annual_percent' ||
              !value.reference.sourceLocation.startsWith('https://'))) ||
          (value.npv.status === 'calculated' &&
            (!value.cashFlowReady ||
              !value.selectedPolicyId ||
              !value.reference ||
              !value.policySourceContext))
        )
          throw new Error('투자 가정의 고정 정책과 적용 범위를 확인하지 못했습니다.')
        setPreview(value)
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setPreview(null)
          setMessage(platformScreenError(error).message)
          if (!(error instanceof PlatformApiError) || [401, 403, 404].includes(error.status))
            onDenied(error)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false)
      })
    return () => controller.abort()
  }, [
    client,
    enabled,
    attempt,
    selection,
    organizationId,
    dataMode,
    caseId,
    evaluationRunId,
    fingerprint,
    onDenied,
  ])
  if (dataMode !== 'demo' || !alternatives.length) return null
  const choose = (next: DecisionMacroSelection) => {
    if (next.alternativeRevisionId !== selection.alternativeRevisionId) commandKey.current = null
    setBusy(true)
    setPreview(null)
    setMessage('')
    setSelection(next)
    setEnabled(true)
    onSelection?.(next)
  }
  const prepareCompany = async () => {
    if (!canPrepare || working || command.current) return
    const controller = new AbortController()
    command.current = controller
    commandKey.current ??= crypto.randomUUID()
    setPreparing(true)
    setPreview(null)
    setMessage('')
    const input = {
      organizationId,
      dataMode,
      caseId,
      evaluationRunId,
      evaluationFingerprint: fingerprint,
      alternativeRevisionId: selection.alternativeRevisionId,
    }
    try {
      const result = await client.prepareCompany(input, commandKey.current, controller.signal)
      controller.signal.throwIfAborted()
      if (
        Object.entries(input).some(
          ([name, value]) => result[name as keyof typeof input] !== value,
        ) ||
        result.financeConfirmed !== false ||
        result.syntheticDependency !== true ||
        !result.selectedPolicyId
      )
        throw new Error('회사의 고정 투자 정책을 확인하지 못했습니다.')
      const policyId = enterpriseId(result.selectedPolicyId)
      commandKey.current = null
      choose({ alternativeRevisionId: selection.alternativeRevisionId, policyId })
    } catch (error) {
      if (!controller.signal.aborted) {
        setMessage(platformScreenError(error).message)
        if (!(error instanceof PlatformApiError) || [401, 403, 404].includes(error.status))
          onDenied(error)
      }
    } finally {
      if (!controller.signal.aborted) setPreparing(false)
      if (command.current === controller) command.current = null
    }
  }
  return (
    <ScreenPanel title="투자 가정 검토" className={shared.form}>
      <p>
        회사가 고정한 현금흐름과 할인율 정책을 확인합니다. 공개 기준금리를 현재 금리나 회사의
        자본비용으로 확정하지 않습니다.
      </p>
      <label className={editor.stack}>
        투자 가정을 볼 대안
        <select
          value={selection.alternativeRevisionId}
          disabled={working}
          onChange={(event) => choose({ alternativeRevisionId: event.target.value })}
        >
          {alternatives.map((value) => (
            <option key={value.id} value={value.id}>
              {value.name}
            </option>
          ))}
        </select>
      </label>
      <ScreenAction
        unavailable={working}
        unavailableReason="투자 가정을 확인하고 있습니다."
        onClick={() => {
          setBusy(true)
          setMessage('')
          setPreview(null)
          setEnabled(true)
          setAttempt((value) => value + 1)
        }}
      >
        투자 가정 확인
      </ScreenAction>
      {canPrepare && (
        <ScreenAction
          unavailable={working}
          unavailableReason="회사 투자 가정을 확인하고 있습니다."
          onClick={() => void prepareCompany()}
        >
          회사 합성 투자 가정 준비
        </ScreenAction>
      )}
      {working && <p role="status">고정한 정책과 현재 조회 권한을 확인하고 있습니다.</p>}
      {message && <p role="alert">{message}</p>}
      {preview && (
        <>
          <label className={editor.stack}>
            회사의 고정 할인율 정책
            <select
              value={selection.policyId ?? ''}
              disabled={working}
              onChange={(event) =>
                choose({
                  alternativeRevisionId: selection.alternativeRevisionId,
                  policyId: event.target.value || undefined,
                })
              }
            >
              <option value="">고정 정책을 선택하세요</option>
              {preview.candidates.map((value) => (
                <option key={value.id} value={value.id} disabled={!value.available}>
                  {value.title}
                  {value.available ? '' : ' · 적용 제한'}
                </option>
              ))}
            </select>
          </label>
          {preview.selectedPolicyId && (
            <p>
              {
                preview.candidates.find((candidate) => candidate.id === preview.selectedPolicyId)
                  ?.title
              }
            </p>
          )}
          <p>
            합성 현금흐름의 순현재가치(NPV):{' '}
            <CostValueCell
              cost={preview.npv}
              reasonLabel={
                preview.npv.status === 'calculated'
                  ? undefined
                  : (REASON_LABELS[preview.npv.reasonCode] ??
                    '고정한 현금흐름과 회사의 할인율 정책이 모두 필요합니다.')
              }
            />
          </p>
          <p>고정한 현금 유입과 유출을 할인해 합한 검토값입니다. 실제로 달성한 수익은 아닙니다.</p>
          {preview.reference && (
            <>
              <p>
                한국은행 기준금리 · 관측일 {preview.reference.observationDate} · 공표값 연{' '}
                {preview.reference.reportedValue}%
              </p>
              <p>
                <a href={preview.reference.sourceLocation}>한국은행 공개 통계 출처</a> · 공표일{' '}
                {preview.reference.publicationDate}
              </p>
              {preview.reference.adoptedFraction !== null && (
                <p>
                  회사 정책에서 채택한 시나리오 연율{' '}
                  {formatPercent(preview.reference.adoptedFraction)}
                </p>
              )}
              <p>합성 시나리오의 검토값이며 재무 부서가 확정한 성과가 아닙니다.</p>
            </>
          )}
          {preview.policySourceContext &&
            preview.policySourceContext.evaluationRunId !== evaluationRunId && (
              <p>
                같은 안건 개정의 이전 평가에 고정한 정책을 명시 선택했습니다. 현재 평가에서 새로
                채택한 정책으로 표시하지 않습니다.
              </p>
            )}
        </>
      )}
    </ScreenPanel>
  )
}
