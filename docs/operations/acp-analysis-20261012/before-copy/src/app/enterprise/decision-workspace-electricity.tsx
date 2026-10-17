'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { DecisionWorkspaceDto } from '@/application/enterprise/dtos/decision-workspace'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import {
  PublicElectricityApiClient,
  type PublicElectricityPreview,
  type PublicElectricitySaved,
} from '@/infrastructure/api-client/public-electricity-api-client'
import { enterpriseId } from '@/infrastructure/api-client/enterprise-path'
import { CostValueCell } from '@/presentation/components/cost-value-cell'
import { ScreenAction, ScreenNotice } from '@/presentation/enterprise/screen-primitives'
import { platformScreenError } from '@/presentation/platform/platform-error'
import editor from '@/presentation/enterprise/enterprise-editor.module.css'
import styles from '@/presentation/enterprise/screens.module.css'

export function DecisionWorkspaceElectricity({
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
  const client = useMemo(() => new PublicElectricityApiClient(api), [api])
  const alternatives = view.decisionCase.alternatives.filter(
    (value) => value.changeType === 'self_hosted',
  )
  const [alternativeId, setAlternativeId] = useState(alternatives[0]?.id ?? '')
  const hasFixedCosts = view.table.some(
    (point) => point.alternativeRevisionId === alternativeId && point.tcaInputs.length > 0,
  )
  const [preview, setPreview] = useState<PublicElectricityPreview | null>(null)
  const creationBlocked = hasFixedCosts || preview?.canCreateEvaluation === false
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState('')
  const request = useRef<AbortController | null>(null),
    key = useRef<string | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  if (
    view.context.dataMode !== 'demo' ||
    view.decisionCase.revision.currency !== 'KRW' ||
    alternatives.length === 0
  )
    return null
  const input = {
    organizationId: view.context.organizationId,
    dataMode: view.context.dataMode,
    caseId: view.context.caseId,
    evaluationRunId: view.context.evaluationRunId,
    evaluationFingerprint: view.basis.fingerprint,
    alternativeRevisionId: alternativeId,
  }
  const run = async (save: boolean) => {
    if (request.current || (save && (!canEvaluate || creationBlocked))) return
    const abort = new AbortController()
    request.current = abort
    setBusy(true)
    setMessage('')
    setPreview(null)
    try {
      if (save) key.current ??= crypto.randomUUID()
      const result = save
        ? await client.fromProfile(input, key.current!, abort.signal)
        : await client.preview(input, abort.signal)
      abort.signal.throwIfAborted()
      if (
        Object.entries(input).some(
          ([name, value]) => result[name as keyof typeof input] !== value,
        ) ||
        result.syntheticDependency !== true ||
        result.currentTariffConfirmed !== false ||
        result.actualInvoiceConfirmed !== false
      )
        throw new Error('전력 가정의 고정 평가와 적용 범위를 확인하지 못했습니다.')
      if (save) {
        const saved = result as PublicElectricitySaved
        if (!/^[a-f0-9]{64}$/.test(saved.workflowFingerprint))
          throw new Error('새 전력 평가의 고정 근거를 확인하지 못했습니다.')
        const id = enterpriseId(saved.workflowEvaluationRunId)
        key.current = null
        onEvaluation(id)
      } else setPreview(result as PublicElectricityPreview)
    } catch (error) {
      if (!abort.signal.aborted) {
        setPreview(null)
        setMessage(platformScreenError(error).message)
        onDenied(error)
      }
    } finally {
      if (!abort.signal.aborted) setBusy(false)
      if (request.current === abort) request.current = null
    }
  }
  return (
    <section aria-label="국내 전력 가정 검토" className={styles.form}>
      <h3>국내 전력 가정 검토</h3>
      <p>
        과거 국내 공개요금과 회사의 합성 설비 설정으로 부분 전력비를 검토합니다. 현재 요금·실제
        청구·전체 운영비는 확인된 값으로 표시하지 않습니다.
      </p>
      <label className={editor.stack}>
        자체 설비 대안
        <select
          value={alternativeId}
          disabled={busy}
          onChange={(event) => {
            setAlternativeId(event.target.value)
            setPreview(null)
            setMessage('')
            key.current = null
          }}
        >
          {alternatives.map((value) => (
            <option key={value.id} value={value.id}>
              {value.name}
            </option>
          ))}
        </select>
      </label>
      <div className={styles.actions}>
        <ScreenAction
          unavailable={busy}
          unavailableReason="전력 가정을 확인하고 있습니다."
          onClick={() => void run(false)}
        >
          국내 전력 가정 확인
        </ScreenAction>
        <ScreenAction
          unavailable={busy || !canEvaluate || creationBlocked}
          unavailableReason={
            busy
              ? '전력 가정을 확인하고 있습니다.'
              : hasFixedCosts
                ? '이미 고정한 비용의 포함 범위를 먼저 확인하세요.'
                : creationBlocked
                  ? '현재 공개 자료의 적용 조건에서는 새 평가를 만들 수 없습니다.'
                  : '새 평가를 저장할 권한이 필요합니다.'
          }
          onClick={() => void run(true)}
        >
          회사 전력 설정으로 새 평가
        </ScreenAction>
      </div>
      {hasFixedCosts && (
        <p>
          이미 비용을 고정한 대안입니다. 전력비를 따로 더하지 않고 기존 비용의 포함 범위를 함께
          확인합니다.
        </p>
      )}
      {message && <p role="alert">{message}</p>}
      {preview && (
        <ScreenNotice title="회사 전력 설정의 적용 범위">
          {preview.prepared && preview.source && preview.cost ? (
            <>
              <p>
                <CostValueCell
                  cost={preview.cost}
                  reasonLabel="추가요금·세금과 적용 조건이 미확인인 부분 전력비입니다."
                />
              </p>
              <p>{preview.source.adoption.reason}</p>
              <p>
                합성 설비 설정의 청구월만 적용합니다. 공급가격에 전력이 포함되거나 포함 여부가
                불명확하면 별도 전력비를 추가하지 않습니다.
              </p>
            </>
          ) : (
            <p>
              이 평가에는 아직 고정한 전력 설정이 없습니다.{' '}
              {creationBlocked
                ? '현재 권한과 공개 자료의 적용 조건을 확인해야 합니다.'
                : '회사 합성 설정으로 새 평가를 만들면 요금 근거와 부분 원가를 함께 저장합니다.'}
            </p>
          )}
        </ScreenNotice>
      )}
    </section>
  )
}
