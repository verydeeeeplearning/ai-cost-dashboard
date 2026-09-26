'use client'

import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import {
  ScenarioStoreProvider,
  type ScenarioStoreServices,
} from '@/presentation/state/scenario-store'
import {
  clearScenarioFromUrl,
  loadDefaultScenario,
  loadInitialScenario,
  writeScenarioToUrl,
} from './app-services'

const services: ScenarioStoreServices = {
  loadInitial: () => loadInitialScenario(window.location.search),
  loadDefault: loadDefaultScenario,
  writeToUrl: writeScenarioToUrl,
  clearUrl: clearScenarioFromUrl,
}

/** 모든 화면이 함께 사용하는 시나리오 저장소를 브라우저 주소와 연결한다. */
export function ScenarioStoreClient({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname()
  return (
    <ScenarioStoreProvider services={services} locationKey={pathname}>
      {children}
    </ScenarioStoreProvider>
  )
}
