'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useMemo, useState, type ReactNode } from 'react'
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
  const [queryKey, setQueryKey] = useState('')
  return (
    <>
      <Suspense fallback={null}>
        <LocationObserver onChange={setQueryKey} />
      </Suspense>
      <ScenarioStoreProvider services={services} locationKey={`${pathname}:${queryKey}`}>
        {children}
      </ScenarioStoreProvider>
    </>
  )
}

/** 검색 인자만 Suspense 안에서 읽어 기존 화면의 정적 렌더링을 유지한다. */
function LocationObserver({ onChange }: { readonly onChange: (query: string) => void }) {
  const pathname = usePathname(),
    search = useSearchParams().toString()
  useEffect(() => {
    const update = () => onChange(window.location.search)
    void Promise.resolve().then(update)
    window.addEventListener('popstate', update)
    window.addEventListener('ai-cost-dashboard:revision-url-changed', update)
    return () => {
      window.removeEventListener('popstate', update)
      window.removeEventListener('ai-cost-dashboard:revision-url-changed', update)
    }
  }, [pathname, search, onChange])
  return null
}
