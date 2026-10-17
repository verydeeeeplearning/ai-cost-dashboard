'use client'

import { useEffect, useState } from 'react'
import type { Result } from '@/application/errors'
import type {
  ModelPerformanceSettings,
  ModelPerformanceViewDto,
  ModelPerformanceV3ViewDto,
} from '@/application/dtos/model-performance-view'
import { MetrTimeHorizonReference } from './metr-time-horizon-reference'

export function ModelPerformanceMetrReferenceSlot<T>({
  input,
  snapshotId,
  compare,
}: {
  readonly input: T
  readonly snapshotId?: (suite: 'TH1.0' | 'TH1.1') => Promise<string>
  readonly compare?: (
    input: T,
    settings: ModelPerformanceSettings,
  ) => Promise<Result<ModelPerformanceViewDto | ModelPerformanceV3ViewDto>>
}) {
  const [open, setOpen] = useState(false)
  const [suite, setSuite] = useState<'TH1.0' | 'TH1.1'>('TH1.1')
  const [reference, setReference] = useState<ModelPerformanceV3ViewDto>()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    if (!open || !snapshotId || !compare) return
    let active = true
    queueMicrotask(() => {
      if (!active) return
      setLoading(true)
      setError('')
      void (async () => {
        const id = await snapshotId(suite)
        if (!active) return
        const result = await compare(input, { snapshotId: id })
        if (!active) return
        if (!result.ok) throw new Error(result.error.message)
        if (
          !('schemaVersion' in result.value) ||
          result.value.schemaVersion !== 3 ||
          result.value.source.key !== 'metr' ||
          result.value.source.scope.kind !== 'public' ||
          result.value.source.snapshotId !== id
        )
          throw new Error('고정 METR 외부 참고의 형식·출처·범위를 확인해야 합니다.')
        setReference(result.value)
      })()
        .catch((reason) => {
          if (active)
            setError(reason instanceof Error ? reason.message : 'METR 외부 참고를 읽지 못했습니다.')
        })
        .finally(() => {
          if (active) setLoading(false)
        })
    })
    return () => {
      active = false
    }
  }, [open, suite, input, snapshotId, compare])
  if (!snapshotId || !compare) return null
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>METR 시간 지평 참고</summary>
      {error ? (
        <p role="alert">{error}</p>
      ) : reference ? (
        <MetrTimeHorizonReference
          reference={reference}
          onSuiteChange={setSuite}
          loading={loading}
        />
      ) : (
        <p role="status">고정 METR 외부 참고를 읽는 중입니다.</p>
      )}
    </details>
  )
}
