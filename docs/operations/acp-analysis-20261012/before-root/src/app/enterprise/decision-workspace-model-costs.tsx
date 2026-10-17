'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { DecisionWorkspaceDto } from '@/application/enterprise/dtos/decision-workspace'
import type { DecisionModelCostPreview } from '@/application/enterprise/dtos/decision-model-cost-preview'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { DecisionWorkspaceApiClient } from '@/infrastructure/api-client/decision-workspace-api-client'
import { CostValueCell } from '@/presentation/components/cost-value-cell'
import {
  ScreenAction,
  ScreenLink,
  ScreenNotice,
  ScreenTable,
  formatScreenAmount,
} from '@/presentation/enterprise/screen-primitives'
import { platformScreenError } from '@/presentation/platform/platform-error'

const unavailableReasons: Readonly<Record<string, string>> = {
  MODEL_PERIOD_COST_ONLY: '기간 원가 기준의 안건에서 비교할 수 있습니다.',
  BASELINE_TCA_UNAVAILABLE: '비교할 기준안 비용 평가를 먼저 고정해야 합니다.',
  AUTOMATIC_DEMO_ONLY: '현재는 합성 시연 자료에서만 저장할 수 있습니다.',
  WRITER_DISABLED: '이 환경에서는 대안 비용 저장이 활성화되지 않았습니다.',
  CASE_HEAD_CHANGED: '안건이 변경되었거나 보관되었습니다. 현재 안건을 다시 확인하세요.',
  CURRENT_PROCESS_PERMISSION_REQUIRED:
    '새 계산에 필요한 현재 권한 또는 원천 이용 조건을 확인해야 합니다.',
  CANDIDATE_COST_UNAVAILABLE: '저장할 수 있는 대안 비용 원천이 아직 없습니다.',
}

export function DecisionWorkspaceModelCosts({
  api,
  view,
  canEvaluate,
  onEvaluation,
  onDenied,
}: {
  readonly api: PlatformApiClient
  readonly view: DecisionWorkspaceDto
  readonly canEvaluate: boolean
  readonly onEvaluation: (id: string) => void
  readonly onDenied: (error: unknown) => void
}) {
  const client = useMemo(() => new DecisionWorkspaceApiClient(api), [api])
  const [preview, setPreview] = useState<DecisionModelCostPreview | null>(null)
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState('')
  const request = useRef<AbortController | null>(null),
    command = useRef<string | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const context = view.context
  const name = (id: string) =>
    view.decisionCase.alternatives.find((value) => value.id === id)?.name ?? '대안'
  const read = async () => {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setMessage('')
    try {
      const value = await client.modelCosts(
        context,
        context.caseId,
        context.evaluationRunId,
        controller.signal,
      )
      controller.signal.throwIfAborted()
      if (
        value.context.caseId !== context.caseId ||
        value.context.evaluationRunId !== context.evaluationRunId ||
        value.context.organizationId !== context.organizationId ||
        value.context.dataMode !== context.dataMode
      )
        throw new Error('비교 대상이 변경되었습니다.')
      setPreview(value)
    } catch (error) {
      if (!controller.signal.aborted) {
        setPreview(null)
        onDenied(error)
        setMessage(platformScreenError(error).message)
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      if (request.current === controller) request.current = null
    }
  }
  const save = async () => {
    if (request.current || !preview?.model || !preview.startAvailable || !canEvaluate) return
    const controller = new AbortController()
    request.current = controller
    command.current ??= crypto.randomUUID()
    setBusy(true)
    setMessage('')
    try {
      const saved = await client.applyModelCosts(
        context,
        context.caseId,
        context.evaluationRunId,
        preview.model,
        command.current,
        controller.signal,
      )
      controller.signal.throwIfAborted()
      command.current = null
      onEvaluation(saved.id)
    } catch (error) {
      if (!controller.signal.aborted) {
        if (error instanceof PlatformApiError && error.status < 500 && error.status !== 429) {
          command.current = null
          setPreview(null)
        }
        onDenied(error)
        setMessage(platformScreenError(error).message)
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      if (request.current === controller) request.current = null
    }
  }
  const origins = view.modelCostOrigins ?? []
  return (
    <div aria-label="고정 모델로 대안 비용 검토">
      {origins.length > 0 && (
        <div aria-label="대안 비용의 산정 기준">
          <ScreenNotice title="대안 비용은 고정 가격과 업무 가정으로 계산한 추정입니다.">
            기준안의 기존 청구와 품질 근거를 보존했습니다. 포함 비용이 달라 전체 비용이나 실현
            절감을 확정하지 않습니다.
          </ScreenNotice>
          {origins.map((origin) => (
            <p key={origin.alternativeRevisionId}>
              {name(origin.alternativeRevisionId)} · 조건부 직접비
              {origin.laborReferences?.map((ref) => (
                <p key={ref.roleId}>
                  {ref.roleId} ·{' '}
                  <ScreenLink href={ref.sourceLocation}>{ref.publisher} 통계</ScreenLink> (
                  {ref.periodLabel}). {ref.reason} 사용자 부담금은 미확인입니다.
                </p>
              ))}
              {origin.laborReference && (
                <>
                  {' '}
                  · 공개 임금 부분만 반영 · 사용자 부담금 미확인.{' '}
                  <ScreenLink href={origin.laborReference.sourceLocation}>
                    {origin.laborReference.publisher} 통계
                  </ScreenLink>{' '}
                  ({origin.laborReference.periodLabel}). {origin.laborReference.reason}
                </>
              )}
              {origin.unclassifiedFixedCost && (
                <>
                  {' '}
                  · 분류 미확인 고정비 {formatScreenAmount(
                    origin.unclassifiedFixedCost.amount,
                  )}{' '}
                  {origin.unclassifiedFixedCost.currency}는 표시 금액에서 별도로 남겼습니다.
                </>
              )}{' '}
              <ScreenLink
                href={`/enterprise/${context.organizationId}/decision-cases/${context.caseId}/workspace?dataMode=${context.dataMode}&evaluationRunId=${origin.sourceEvaluationRunId}`}
              >
                원래 기준 평가·수요 분석
              </ScreenLink>
            </p>
          ))}
        </div>
      )}
      <p>공개 가격과 저장한 업무 가정으로 대안 비용을 계산합니다. 기존 청구 기준안은 보존합니다.</p>
      {!preview && (
        <ScreenAction
          onClick={() => void read()}
          unavailable={busy}
          unavailableReason="고정 자료를 확인하고 있습니다."
        >
          {busy ? '고정 자료 확인 중' : origins.length ? '다시 비용 검토' : '대안 비용 검토'}
        </ScreenAction>
      )}
      {preview?.model && (
        <>
          <ScreenTable
            label="저장할 대안 비용의 확인 범위"
            headings={['대안', '계산한 직접비', '별도 확인할 고정비']}
          >
            {preview.model.alternatives
              .filter((value) => !value.isBaseline)
              .map((value) => (
                <tr key={value.alternativeRevisionId}>
                  <th scope="row">{name(value.alternativeRevisionId)}</th>
                  <td>
                    <CostValueCell cost={value.cost} reasonLabel="전체 비용 미확인" />
                    {value.roleLaborRows?.map((row) => (
                      <p key={row.roleId}>
                        {row.roleId} · 고정 공수 {row.minutes}분 ·{' '}
                        <CostValueCell cost={row.cost} reasonLabel="사용자 총부담 미확인" />
                      </p>
                    ))}
                    {value.laborReferences?.map((ref) => (
                      <p key={ref.roleId}>
                        {ref.roleId} ·{' '}
                        <ScreenLink href={ref.sourceLocation}>{ref.publisher} 통계</ScreenLink> (
                        {ref.periodLabel}). {ref.reason} 사용자 부담금은 미확인입니다.
                      </p>
                    ))}
                    {value.laborReference && (
                      <p>
                        공개 임금 부분만 반영 · 사용자 부담금 미확인.{' '}
                        <ScreenLink href={value.laborReference.sourceLocation}>
                          {value.laborReference.publisher} 통계
                        </ScreenLink>{' '}
                        ({value.laborReference.periodLabel}). {value.laborReference.reason}
                      </p>
                    )}
                  </td>
                  <td>
                    {value.unclassifiedFixedCost
                      ? `${formatScreenAmount(value.unclassifiedFixedCost.amount)} ${value.unclassifiedFixedCost.currency} · 분류 미확인`
                      : value.eligible
                        ? '분류가 확인된 범위만 포함'
                        : '비용 원천 미확인'}
                  </td>
                </tr>
              ))}
          </ScreenTable>
          <p>
            미확인 고정비를 0으로 채우지 않습니다. 확인된 행을 부분 비용으로 저장하고 나머지
            비용·품질은 미확인으로 남깁니다.
          </p>
          {!preview.startAvailable && (
            <p>
              {preview.reasonCodes
                .map(
                  (reason) =>
                    unavailableReasons[reason] ?? '고정 자료의 비교 조건을 확인해야 합니다.',
                )
                .join(' ')}
            </p>
          )}
          <ScreenAction
            onClick={() => void save()}
            unavailable={busy || !canEvaluate || !preview.startAvailable}
            unavailableReason="현재 권한과 고정 자료를 확인해야 합니다."
          >
            {busy ? '비교 저장 중' : '이 조건으로 비교 저장'}
          </ScreenAction>
        </>
      )}
      {preview && !preview.model && <p>새 검토에 필요한 업무 조건이 아직 연결되지 않았습니다.</p>}
      {message && <p role="alert">{message}</p>}
    </div>
  )
}
