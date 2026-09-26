'use client'

import { useMemo } from 'react'
import type { ModelCatalogQuery } from '@/application/dtos/model-catalog'
import { CatalogScreen, type CatalogServices } from '@/presentation/components/catalog-screen'
import { COPY } from '@/presentation/copy'
import { useScenarioStore, viewOf } from '@/presentation/state/scenario-store'
import { container, scenarioHref } from '../app-services'

const services: CatalogServices = {
  listModelCatalog: (query: ModelCatalogQuery) => container.listModelCatalog.execute(query),
}

const CROSSOVER_PATH = '/crossover'

/**
 * 모델·가격 목록 화면이다. 모델 목록은 시나리오 계산에 사용하지 않으므로 시나리오에서는 릴리스 ID만 사용한다. 따라서
 * 공유 링크를 복원하지 못해도 기본 릴리스의 모델 목록을 표시한다.
 */
export function CatalogPage() {
  const { state } = useScenarioStore()
  const crossoverHref = useMemo(
    () =>
      state.status === 'ready'
        ? scenarioHref(CROSSOVER_PATH, state.scenario, viewOf(state))
        : CROSSOVER_PATH,
    [state],
  )
  if (state.status === 'loading') {
    return <p role="status">{COPY.gate.loading}</p>
  }
  return (
    <CatalogScreen
      services={services}
      releaseId={state.status === 'ready' ? state.scenario.releaseId : undefined}
      crossoverHref={crossoverHref}
    />
  )
}
