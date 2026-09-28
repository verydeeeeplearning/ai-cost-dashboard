import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { LoadedScenarioDto, ScenarioLibraryDto } from '@/application/dtos/scenario-library'
import { success } from '@/application/errors'
import {
  ScenarioLibrary,
  type ScenarioLibraryServices,
} from '@/presentation/components/scenario-library'
import '@/presentation/styles/tokens.css'

const data = (
  window as unknown as { fixture: { initial: LoadedScenarioDto; library: ScenarioLibraryDto } }
).fixture
const services: ScenarioLibraryServices = {
  listScenarios: async () => success(data.library),
  saveScenario: async () => {
    throw new Error('이 시험은 저장을 실행하지 않는다')
  },
  deleteScenario: async () => {
    throw new Error('이 시험은 삭제를 실행하지 않는다')
  },
  loadScenario: async (id) => {
    const response = await fetch(`/__test/scenarios/${id}`)
    const loaded = (await response.json()) as LoadedScenarioDto
    document.documentElement.dataset.loadCompleted = 'true'
    return success(loaded)
  },
}
function Fixture() {
  const [open, setOpen] = useState(true),
    [current, setCurrent] = useState(data.initial)
  return (
    <>
      <p aria-label="현재 직원 수">{current.scenario.periods[0]?.employees}</p>
      {open ? (
        <ScenarioLibrary
          scenario={current.scenario}
          services={services}
          initialName=""
          onSaved={() => undefined}
          onLoaded={(loaded) => {
            setCurrent(loaded)
            setOpen(false)
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<Fixture />)
