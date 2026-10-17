'use client'
import { useEffect, useRef, useState } from 'react'
import type {
  SyncSyntheticCompanyInput,
  SyncSyntheticCompanyResult,
} from '@/application/enterprise/dtos/synthetic-company-sync'
import type { SyntheticCompanyApiClient } from '@/infrastructure/api-client/synthetic-company-api-client'
import { ScreenAction } from '@/presentation/enterprise/screen-primitives'

export function DecisionSyntheticSync({
  api,
  input,
  onSaved,
  onFailure,
}: {
  readonly api: SyntheticCompanyApiClient
  readonly input: SyncSyntheticCompanyInput
  readonly onSaved: (result: SyncSyntheticCompanyResult) => void
  readonly onFailure: (error: unknown) => void
}) {
  const request = useRef<AbortController | null>(null),
    key = useRef<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => () => request.current?.abort(), [])
  const sync = async () => {
    if (request.current) return
    const abort = new AbortController()
    request.current = abort
    key.current ??= crypto.randomUUID()
    setBusy(true)
    try {
      const result = await api.sync(input, key.current, abort.signal)
      if (abort.signal.aborted) return
      const selected = result.settings.settings
      const plan = selected.profile?.usagePlan
      if (
        result.syntheticDependency !== true ||
        !['received_facts_only', 'source_refreshed'].includes(result.sourceRefresh) ||
        (result.collectedAt !== null && !Number.isFinite(Date.parse(result.collectedAt))) ||
        !['prepared_waiting_for_observation', 'synchronized'].includes(result.status) ||
        Object.entries(input).some(
          ([field, value]) => selected[field as keyof typeof selected] !== value,
        )
      )
        throw new Error('합성 연동 결과의 고정 선택을 확인하지 못했습니다.')
      if (
        plan &&
        (plan.partialScope !== 'model_api_usage_only' ||
          !['USD', 'KRW'].includes(plan.currency) ||
          !/^\d+(?:\.\d+)?$/.test(plan.monthlyAmount) ||
          !Number.isFinite(Date.parse(plan.declaredAt)) ||
          (selected.preparedAt !== undefined && !Number.isFinite(Date.parse(selected.preparedAt))))
      )
        throw new Error('합성 사용료 계획의 범위와 기준 시각을 확인하지 못했습니다.')
      key.current = null
      onSaved(result)
    } catch (error) {
      if (!abort.signal.aborted) onFailure(error)
    } finally {
      if (!abort.signal.aborted) {
        request.current = null
        setBusy(false)
      }
    }
  }
  return (
    <ScreenAction
      onClick={() => {
        void sync()
      }}
      unavailable={busy}
      unavailableReason="합성 연동 자료를 확인하고 있습니다."
    >
      {busy ? '합성 연동 자료 확인 중…' : '합성 연동 자료 새로고침'}
    </ScreenAction>
  )
}
