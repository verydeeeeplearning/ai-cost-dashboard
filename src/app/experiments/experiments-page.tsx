'use client'
import dynamic from 'next/dynamic'
import { useCallback, useState } from 'react'
import type { ExperimentsViewDto } from '@/application/dtos/experiments-view'

import type { ScenarioInput } from '@/application/dtos/scenario-input'
import {
  ExperimentsScreen,
  type ExperimentsServices,
} from '@/presentation/components/experiments-screen'
import { ScenarioGate } from '@/presentation/components/scenario-gate'
import { useScenarioStore } from '@/presentation/state/scenario-store'
import { container } from '../app-services'

const services: ExperimentsServices = {
  calculateScenario: (input: ScenarioInput) => container.calculateScenario.execute(input),
  runExperiments: (input: ScenarioInput) =>
    container.runOptimizationExperiments.execute(input, { adoption: true }),
}

const ExperimentSaveControls = dynamic(
  () => import('../experiment-save-controls').then((module) => module.ExperimentSaveControls),
  { ssr: false },
)

export function ExperimentsPage({ authEnabled = false }: { readonly authEnabled?: boolean }) {
  const store = useScenarioStore()
  const [preview, setPreview] = useState<{
    readonly input: ScenarioInput
    readonly view: ExperimentsViewDto
  }>()
  const recordPreview = useCallback(
    (input: ScenarioInput, view: ExperimentsViewDto) => setPreview({ input, view }),
    [],
  )
  return (
    <ScenarioGate state={store.state} onStartWithDefault={store.startWithDefault}>
      {({ scenario }) => (
        <>
          {/* 견적 방식을 바꾸거나 저장한 시나리오를 불러오면, 입력 상태도 다시 시작한다. */}
          <ExperimentsScreen
            key={`${scenario.workloadSetId}:${store.resetKey}`}
            initialScenario={scenario}
            services={services}
            onScenarioChange={store.setScenario}
            onStartWithDefault={store.startWithDefault}
            onPreviewChange={recordPreview}
            {...(store.state.status !== 'ready' || store.state.savedRevision !== undefined
              ? {}
              : {
                  onAdopt: async (input, binding, isCurrent) => {
                    const expected =
                      store.state.status === 'ready' ? store.state.scenario : undefined
                    if (expected === undefined) return
                    const applied = await container.adoptImprovements.execute(input, {
                      mode: 'adopt',
                      ...binding,
                    })
                    if (!applied.ok) throw new Error(applied.error.message)
                    if (!isCurrent()) return
                    store.startComparison(applied.value, undefined, expected)
                  },
                })}
          />
          {authEnabled ? <ExperimentSaveControls preview={preview} /> : null}
        </>
      )}
    </ScenarioGate>
  )
}
