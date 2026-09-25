import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { Result } from '@/application/errors'
import type { ReferenceRelease } from '@/application/reference-data/reference-release'
import { BuildDeploymentMix } from '@/application/use-cases/build-deployment-mix'
import { CalculateScenario } from '@/application/use-cases/calculate-scenario'
import { ComposeDecisionSummary } from '@/application/use-cases/compose-decision-summary'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticRelease,
  syntheticScenario,
} from './application'

function valueOf<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

/** 합성 기준정보로 계산한 화면 DTO다. 화면 컴포넌트 테스트에 사용한다. */
export async function mixFixture(
  scenario: ScenarioInput = syntheticScenario(),
  release: ReferenceRelease = syntheticRelease(),
) {
  const dependencies = {
    referenceData: new FakeReferenceDataRepository(release),
    hasher: new FakeHasher(),
  }
  const [overview, view] = await Promise.all([
    new CalculateScenario(dependencies).execute(scenario).then(valueOf),
    new BuildDeploymentMix(dependencies).execute(scenario).then(valueOf),
  ])
  return { scenario, overview, view }
}

/** 합성 기준정보로 계산한 의사결정 요약 DTO다. */
export async function summaryFixture(
  scenario: ScenarioInput = syntheticScenario(),
  release: ReferenceRelease = syntheticRelease(),
) {
  const dependencies = {
    referenceData: new FakeReferenceDataRepository(release),
    hasher: new FakeHasher(),
  }
  const [overview, summary] = await Promise.all([
    new CalculateScenario(dependencies).execute(scenario).then(valueOf),
    new ComposeDecisionSummary(dependencies).execute(scenario).then(valueOf),
  ])
  return { scenario, overview, summary }
}
