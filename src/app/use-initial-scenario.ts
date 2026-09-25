'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  clearScenarioFromUrl,
  loadDefaultScenario,
  loadInitialScenario,
  type InitialScenario,
} from './app-services'

/** 주소의 시나리오 상태를 복원한다. 복원할 수 없으면 사용자가 기본 시나리오로 시작할지 정한다. */
export function useInitialScenario(): readonly [InitialScenario, () => void] {
  const [state, setState] = useState<InitialScenario>({ status: 'loading' })
  useEffect(() => {
    let cancelled = false
    void loadInitialScenario(window.location.search).then((next) => {
      if (!cancelled) {
        setState(next)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])
  const startWithDefault = useCallback(() => {
    clearScenarioFromUrl()
    void loadDefaultScenario().then(setState)
  }, [])
  return [state, startWithDefault] as const
}
