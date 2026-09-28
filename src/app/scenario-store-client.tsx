'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  ScenarioStoreProvider,
  type ScenarioStoreServices,
} from '@/presentation/state/scenario-store'
import { createScenarioStoreServices } from './saved-scenario-services'

/** 모든 화면이 함께 사용하는 시나리오 저장소를 브라우저 주소와 연결한다. */
export function ScenarioStoreClient({
  children,
  authEnabled = false,
}: {
  readonly children: ReactNode
  readonly authEnabled?: boolean
}) {
  const pathname = usePathname()
  const services: ScenarioStoreServices = useMemo(
    () => createScenarioStoreServices(authEnabled),
    [authEnabled],
  )
  const [revisionKey, setRevisionKey] = useState('')
  useEffect(() => {
    const update = () =>
      setRevisionKey(new URLSearchParams(window.location.search).get('rev') ?? '')
    void Promise.resolve().then(update)
    window.addEventListener('popstate', update)
    window.addEventListener('ai-cost-dashboard:revision-url-changed', update)
    return () => {
      window.removeEventListener('popstate', update)
      window.removeEventListener('ai-cost-dashboard:revision-url-changed', update)
    }
  }, [pathname])
  return (
    <ScenarioStoreProvider services={services} locationKey={`${pathname}:${revisionKey}`}>
      {children}
    </ScenarioStoreProvider>
  )
}
