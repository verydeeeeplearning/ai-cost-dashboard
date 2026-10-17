'use client'

import { useCallback, useEffect, useState } from 'react'
import type { CurrentDataBundleDto } from '@/application/dtos/current-data'
import { CURRENT_DATA_TIMING } from '@/application/current-data-timing'

/** 현재 자료를 다시 조회하는 간격이다. 창 포커스가 돌아올 때도 조회한다. */
export const CURRENT_DATA_POLL_MS = CURRENT_DATA_TIMING.pollSeconds * 1000

export interface CurrentDataWatch {
  /** 마지막으로 조회한 현재 자료다. 첫 조회 전에는 없다. */
  readonly latest: CurrentDataBundleDto | undefined
  /** 기준으로 삼은 자료와 마지막 자료의 ID가 다른지 여부다. */
  readonly changed: boolean
  /** 마지막 자료를 새 기준으로 삼고 표지를 거둔다. */
  readonly acknowledge: () => void
}

const ID_FIELDS = [
  'priceReleaseId',
  'benchmarkSnapshotId',
  'gpuPriceCatalogId',
  'modelPerformanceSnapshotId',
  'exchangeRateRevisionId',
  'referenceDataSnapshotId',
] as const

function sameIds(left: CurrentDataBundleDto, right: CurrentDataBundleDto): boolean {
  return ID_FIELDS.every((field) => left[field] === right[field])
}

/**
 * 현재 자료 묶음을 창 포커스 복귀와 10분 간격으로 다시 조회한다. 첫 조회 결과를 기준으로 삼고, ID가 바뀌면 changed로
 * 알린다. 조회에 실패하면 이전 자료를 유지한다. 이 감시는 입력을 바꾸지 않으며, 전환은 사용자가 선택할 때만 적용한다.
 */
export function useCurrentDataWatch(
  load: (() => Promise<CurrentDataBundleDto>) | undefined,
  intervalMs: number = CURRENT_DATA_POLL_MS,
): CurrentDataWatch {
  const [baseline, setBaseline] = useState<CurrentDataBundleDto>()
  const [latest, setLatest] = useState<CurrentDataBundleDto>()

  useEffect(() => {
    if (load === undefined) return
    let active = true
    let requestSequence = 0
    const refresh = () => {
      const sequence = ++requestSequence
      load().then(
        (value) => {
          if (!active || sequence !== requestSequence) return
          setLatest(value)
          setBaseline((current) => current ?? value)
        },
        () => undefined,
      )
    }
    refresh()
    const timer = setInterval(refresh, intervalMs)
    window.addEventListener('focus', refresh)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [load, intervalMs])

  const acknowledge = useCallback(() => setBaseline(latest), [latest])
  return {
    latest,
    changed: baseline !== undefined && latest !== undefined && !sameIds(baseline, latest),
    acknowledge,
  }
}
