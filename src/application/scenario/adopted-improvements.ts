import {
  EXPERIMENT_SETTING_KEYS,
  type ExperimentSettingsInput,
  type ScenarioInput,
} from '@/application/dtos/scenario-input'
import { ApplicationError, type FieldIssue } from '@/application/errors'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import type { DeploymentOption } from '@/domain/entities/deployment-option'
import { assessExperiments } from './experiment-settings'

/** 최종 규칙은 기존 실험 검증을 사용한다. 잘못된 활성 규칙을 조용히 제외하지 않는다. */
export function assessAdoptedImprovements(
  input: ScenarioInput,
  release: ScopedRelease,
  options: readonly Pick<DeploymentOption, 'id' | 'kind'>[] = release.options,
) {
  const rules = input.adoptedImprovements ?? {}
  const known = Object.values(EXPERIMENT_SETTING_KEYS)
  const issues: FieldIssue[] = Object.keys(rules)
    .filter((key) => !known.includes(key as keyof ExperimentSettingsInput))
    .map((key) => ({
      path: `adoptedImprovements.${key}`,
      code: 'UNKNOWN_IMPROVEMENT',
      message: '정의되지 않은 개선 종류다.',
    }))
  const assessments = assessExperiments({ ...input, experiments: rules }, release, options)
  for (const assessment of assessments) {
    issues.push(
      ...assessment.issues.map((issue) => ({
        ...issue,
        path: issue.path.replace(/^experiments/, 'adoptedImprovements'),
      })),
    )
    issues.push(
      ...assessment.missing.map((path) => ({
        path: path.replace(/^experiments/, 'adoptedImprovements'),
        code: 'MISSING',
        message: '채택할 규칙의 값을 입력한다.',
      })),
    )
  }
  if (issues.length > 0)
    throw new ApplicationError('INVALID_SCENARIO', '채택할 개선 규칙을 확인한다.', issues)
  return assessments
}
