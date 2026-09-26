import { describe, expect, it } from 'vitest'
import { USER_INPUT_SOURCE } from '@/application/dtos/common'
import type { ExperimentSettingsInput, ScenarioInput } from '@/application/dtos/scenario-input'
import {
  assessExperiments,
  experimentsExtraInput,
  experimentsForWorkloadSet,
  type ExperimentAssessment,
} from '@/application/scenario/experiment-settings'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import type { ExperimentKind } from '@/domain/services/experiment'
import {
  releaseWithDiscounts,
  releaseWithSeatOption,
  syntheticScenario,
} from '../../../support/application'
import { d } from '../../../support/values'

function assessmentsOf(
  experiments: ExperimentSettingsInput,
  release: ScopedRelease = releaseWithDiscounts(),
  scenario: ScenarioInput = syntheticScenario(),
): readonly ExperimentAssessment[] {
  return assessExperiments({ ...scenario, experiments }, release)
}

function assessmentOf(
  experiments: ExperimentSettingsInput,
  kind: ExperimentKind,
  release?: ScopedRelease,
): ExperimentAssessment {
  const assessment = assessmentsOf(experiments, release).find((item) => item.kind === kind)
  if (assessment === undefined) throw new Error(`평가 결과가 없다: ${kind}`)
  return assessment
}

const issueCodes = (assessment: ExperimentAssessment) =>
  assessment.issues.map(({ path, code }) => [path, code])

describe('assessExperiments', () => {
  it('실험 설정이 없으면 모든 실험을 정해진 순서로 꺼진 상태로 반환한다', () => {
    // Act
    const result = assessExperiments(syntheticScenario(), releaseWithDiscounts())

    // Assert
    expect(result.map(({ kind, status }) => [kind, status])).toEqual([
      ['model_routing', 'disabled'],
      ['context_reduction', 'disabled'],
      ['prompt_caching', 'disabled'],
      ['batch_processing', 'disabled'],
      ['commitment', 'disabled'],
      ['gpu_operations', 'disabled'],
    ])
  })

  it('켜지 않은 실험은 값이 잘못되어도 검사하지 않고 꺼진 상태로 반환한다', () => {
    // Act
    const result = assessmentOf(
      { contextReduction: { enabled: false, workloadIds: ['nope'], reduction: 'abc' } },
      'context_reduction',
    )

    // Assert
    expect(result).toMatchObject({ status: 'disabled', missing: [], issues: [] })
    expect(result.experiment).toBeUndefined()
  })

  it.each<[string, ExperimentSettingsInput, ExperimentKind, string[]]>([
    [
      '모델 구성',
      { modelRouting: { enabled: true, workloadIds: [], topShare: '', routedOptionId: '' } },
      'model_routing',
      [
        'experiments.modelRouting.workloadIds',
        'experiments.modelRouting.topShare',
        'experiments.modelRouting.routedOptionId',
      ],
    ],
    [
      '컨텍스트 조정',
      { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '' } },
      'context_reduction',
      ['experiments.contextReduction.reduction'],
    ],
    [
      '캐시 사용',
      {
        promptCaching: { enabled: true, workloadIds: ['chat'], readShare: '0.5', writeShare: '' },
      },
      'prompt_caching',
      ['experiments.promptCaching.writeShare'],
    ],
    [
      '배치 처리',
      { batchProcessing: { enabled: true, workloadIds: [], share: '0.5' } },
      'batch_processing',
      ['experiments.batchProcessing.workloadIds'],
    ],
    [
      '약정 조건',
      { commitment: { enabled: true, pricingCondition: '' } },
      'commitment',
      ['experiments.commitment.pricingCondition'],
    ],
    [
      'GPU 운영 조건',
      { gpuOperations: { enabled: true, utilization: '', headroomFactor: '' } },
      'gpu_operations',
      ['experiments.gpuOperations.utilization', 'experiments.gpuOperations.headroomFactor'],
    ],
  ])(
    '켠 실험에 입력하지 않은 값이 있으면 입력 필요 상태와 입력할 항목의 경로를 반환한다: %s',
    (_label, experiments, kind, missing) => {
      // Act
      const result = assessmentOf(experiments, kind)

      // Assert
      expect(result).toMatchObject({ status: 'needs_input', missing, issues: [] })
      expect(result.experiment).toBeUndefined()
    },
  )

  it.each<[string, ExperimentSettingsInput, ExperimentKind, [string, string][]]>([
    [
      '상위 모델 비중 1',
      {
        modelRouting: {
          enabled: true,
          workloadIds: ['agent'],
          topShare: '1',
          routedOptionId: 'api-balanced',
        },
      },
      'model_routing',
      [['experiments.modelRouting.topShare', 'OUT_OF_RANGE']],
    ],
    [
      '기준정보에 없는 하위 대안',
      {
        modelRouting: {
          enabled: true,
          workloadIds: ['agent'],
          topShare: '0.3',
          routedOptionId: 'nope',
        },
      },
      'model_routing',
      [['experiments.modelRouting.routedOptionId', 'UNKNOWN_OPTION']],
    ],
    [
      '입력 토큰 감소율 0',
      { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0' } },
      'context_reduction',
      [['experiments.contextReduction.reduction', 'OUT_OF_RANGE']],
    ],
    [
      '입력 토큰 감소율 1',
      { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '1' } },
      'context_reduction',
      [['experiments.contextReduction.reduction', 'OUT_OF_RANGE']],
    ],
    [
      '같은 업무를 두 번 선택',
      { contextReduction: { enabled: true, workloadIds: ['chat', 'chat'], reduction: '0.2' } },
      'context_reduction',
      [['experiments.contextReduction.workloadIds', 'DUPLICATE']],
    ],
    [
      '10진 숫자가 아닌 캐시 읽기 비중',
      {
        promptCaching: { enabled: true, workloadIds: ['chat'], readShare: 'abc', writeShare: '0' },
      },
      'prompt_caching',
      [['experiments.promptCaching.readShare', 'INVALID_DECIMAL']],
    ],
    [
      '합이 1을 넘는 캐시 읽기·쓰기 비중',
      {
        promptCaching: {
          enabled: true,
          workloadIds: ['chat'],
          readShare: '0.8',
          writeShare: '0.3',
        },
      },
      'prompt_caching',
      [['experiments.promptCaching', 'SHARE_SUM_EXCEEDED']],
    ],
    [
      '배치 비중 0',
      { batchProcessing: { enabled: true, workloadIds: ['agent'], share: '0' } },
      'batch_processing',
      [['experiments.batchProcessing.share', 'OUT_OF_RANGE']],
    ],
    [
      '1을 넘는 배치 비중',
      { batchProcessing: { enabled: true, workloadIds: ['agent'], share: '1.5' } },
      'batch_processing',
      [['experiments.batchProcessing.share', 'OUT_OF_RANGE']],
    ],
    [
      '기준정보에 없는 업무',
      { batchProcessing: { enabled: true, workloadIds: ['agent', 'nope'], share: '0.5' } },
      'batch_processing',
      [['experiments.batchProcessing.workloadIds', 'UNKNOWN_WORKLOAD']],
    ],
    [
      '현재 시나리오와 같은 단가 조건',
      { commitment: { enabled: true, pricingCondition: 'reserved_1_year' } },
      'commitment',
      [['experiments.commitment.pricingCondition', 'SAME_PRICING_CONDITION']],
    ],
    [
      '가동률 0',
      { gpuOperations: { enabled: true, utilization: '0', headroomFactor: '' } },
      'gpu_operations',
      [['experiments.gpuOperations.utilization', 'OUT_OF_RANGE']],
    ],
    [
      '1을 넘는 가동률',
      { gpuOperations: { enabled: true, utilization: '1.2', headroomFactor: '' } },
      'gpu_operations',
      [['experiments.gpuOperations.utilization', 'OUT_OF_RANGE']],
    ],
    [
      '1보다 작은 여유율',
      { gpuOperations: { enabled: true, utilization: '', headroomFactor: '0.9' } },
      'gpu_operations',
      [['experiments.gpuOperations.headroomFactor', 'OUT_OF_RANGE']],
    ],
  ])(
    '범위를 벗어난 값은 입력 오류 상태와 필드 경로별 오류를 반환한다: %s',
    (_label, experiments, kind, issues) => {
      // Act
      const result = assessmentOf(experiments, kind)

      // Assert
      expect(result.status).toBe('invalid')
      expect(issueCodes(result)).toEqual(issues)
      expect(result.experiment).toBeUndefined()
    },
  )

  it('좌석형 대안은 요청을 나눠 처리할 수 없으므로 하위 대안으로 고를 수 없다', () => {
    // Act
    const result = assessmentOf(
      {
        modelRouting: {
          enabled: true,
          workloadIds: ['agent'],
          topShare: '0.3',
          routedOptionId: 'seat-team',
        },
      },
      'model_routing',
      releaseWithSeatOption(releaseWithDiscounts()),
    )

    // Assert
    expect(issueCodes(result)).toEqual([['experiments.modelRouting.routedOptionId', 'SEAT_OPTION']])
  })

  it('입력 오류와 입력하지 않은 값이 함께 있으면 입력 오류 상태로 둘 다 반환한다', () => {
    // Act
    const result = assessmentOf(
      {
        modelRouting: {
          enabled: true,
          workloadIds: ['nope'],
          topShare: '',
          routedOptionId: 'api-balanced',
        },
      },
      'model_routing',
    )

    // Assert
    expect(result.status).toBe('invalid')
    expect(result.missing).toEqual(['experiments.modelRouting.topShare'])
    expect(issueCodes(result)).toEqual([
      ['experiments.modelRouting.workloadIds', 'UNKNOWN_WORKLOAD'],
    ])
  })

  it('계산할 수 있는 업무 단위 실험을 도메인 실험으로 바꾼다', () => {
    // Act
    const result = assessmentsOf({
      modelRouting: {
        enabled: true,
        workloadIds: ['agent'],
        topShare: '0.3',
        routedOptionId: 'api-balanced',
      },
      contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' },
      promptCaching: {
        enabled: true,
        workloadIds: ['chat', 'agent'],
        readShare: '0.5',
        writeShare: '0',
      },
      batchProcessing: { enabled: true, workloadIds: ['agent'], share: '0.5' },
    })

    // Assert
    expect(result.map(({ status }) => status)).toEqual([
      'ready',
      'ready',
      'ready',
      'ready',
      'disabled',
      'disabled',
    ])
    expect(result.slice(0, 4).map(({ experiment }) => experiment)).toEqual([
      {
        kind: 'model_routing',
        workloadIds: ['agent'],
        topShare: d('0.3'),
        routedOptionId: 'api-balanced',
      },
      { kind: 'context_reduction', workloadIds: ['chat'], reduction: d('0.2') },
      {
        kind: 'prompt_caching',
        workloadIds: ['chat', 'agent'],
        readShare: d('0.5'),
        writeShare: d('0'),
      },
      { kind: 'batch_processing', workloadIds: ['agent'], share: d('0.5') },
    ])
  })

  it('GPU 운영 조건은 입력한 값만 바꾸고, 가동률은 기준정보의 가동률을 기준으로 적용하며, 값마다 출처를 기록한다', () => {
    // Act
    const utilization = assessmentOf(
      { gpuOperations: { enabled: true, utilization: '0.9', headroomFactor: '' } },
      'gpu_operations',
    )
    const headroom = assessmentOf(
      { gpuOperations: { enabled: true, utilization: '', headroomFactor: '1.2' } },
      'gpu_operations',
    )

    // Assert
    expect(utilization.experiment).toEqual({
      kind: 'gpu_operations',
      utilization: {
        target: d('0.9'),
        base: d('0.75'),
        targetSourceRef: USER_INPUT_SOURCE,
        baseSourceRef: 'Sheet!U1',
      },
    })
    expect(headroom.experiment).toEqual({
      kind: 'gpu_operations',
      headroomFactor: d('1.2'),
      headroomFactorSourceRef: USER_INPUT_SOURCE,
    })
  })

  it('약정 조건은 새 단가 조건의 기준정보 단가로 만든 대안을 함께 전달한다', () => {
    // Act
    const result = assessmentOf(
      { commitment: { enabled: true, pricingCondition: 'on_demand' } },
      'commitment',
    )

    // Assert
    const experiment = result.experiment
    if (experiment?.kind !== 'commitment') throw new Error('약정 조건 실험이 아니다')
    expect(experiment.pricingCondition).toBe('on_demand')
    const rental = experiment.repricedOptions.find(({ id }) => id === 'gpu-rental')
    expect(rental?.kind === 'gpu' ? rental.acquisition : undefined).toMatchObject({
      kind: 'rental',
      pricingCondition: 'on_demand',
      pricePerGpu: d('2'),
    })
  })

  it('적용 가능 여부는 입력 값과 관계없이 실험 종류와 기준정보에 있는 하위 대안으로 판단한다', () => {
    // Act
    const chosen = assessmentOf(
      {
        modelRouting: {
          enabled: true,
          workloadIds: [],
          topShare: '',
          routedOptionId: 'api-balanced',
        },
      },
      'model_routing',
    )
    const unknown = assessmentOf(
      {
        modelRouting: { enabled: true, workloadIds: [], topShare: '', routedOptionId: 'nope' },
      },
      'model_routing',
    )
    const disabled = assessmentOf({}, 'prompt_caching')

    // Assert
    expect(chosen.target).toEqual({ kind: 'model_routing', routedOptionId: 'api-balanced' })
    expect(unknown.target).toEqual({ kind: 'model_routing' })
    expect(disabled.target).toEqual({ kind: 'prompt_caching' })
  })
})

describe('experimentsExtraInput', () => {
  it('계산할 실험이 없으면 null을 반환해 기준 계산과 같은 실행 ID를 사용하게 한다', () => {
    // Act
    const result = experimentsExtraInput(
      assessmentsOf({
        contextReduction: { enabled: false, workloadIds: ['chat'], reduction: '0.2' },
        batchProcessing: { enabled: true, workloadIds: [], share: '0.5' },
      }),
    )

    // Assert
    expect(result).toBeNull()
  })

  it('계산할 실험만 정규 형태로 반환하고, 수치 표기와 업무 순서의 차이는 같은 값으로 정규화한다', () => {
    // Act
    const first = experimentsExtraInput(
      assessmentsOf({
        promptCaching: {
          enabled: true,
          workloadIds: ['chat', 'agent'],
          readShare: '0.50',
          writeShare: '0.1',
        },
        batchProcessing: { enabled: true, workloadIds: [], share: '0.5' },
        commitment: { enabled: true, pricingCondition: 'on_demand' },
        gpuOperations: { enabled: true, utilization: '0.90', headroomFactor: '' },
      }),
    )
    const second = experimentsExtraInput(
      assessmentsOf({
        promptCaching: {
          enabled: true,
          workloadIds: ['agent', 'chat'],
          readShare: '0.5',
          writeShare: '0.10',
        },
        commitment: { enabled: true, pricingCondition: 'on_demand' },
        gpuOperations: { enabled: true, utilization: '0.9', headroomFactor: '' },
      }),
    )

    // Assert
    expect(first).toEqual(second)
    expect(first).toEqual({
      prompt_caching: { workloadIds: ['agent', 'chat'], readShare: '0.5', writeShare: '0.1' },
      commitment: { pricingCondition: 'on_demand' },
      gpu_operations: { utilization: '0.9' },
    })
  })
})

describe('experimentsExtraInput 실험 종류', () => {
  it('업무 단위 실험은 업무 순서를 정렬하고, GPU 운영 조건은 입력한 값만 기록한다', () => {
    // Act
    const result = experimentsExtraInput(
      assessmentsOf({
        modelRouting: {
          enabled: true,
          workloadIds: ['chat', 'agent'],
          topShare: '0.30',
          routedOptionId: 'api-basic',
        },
        contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.20' },
        batchProcessing: { enabled: true, workloadIds: ['agent'], share: '1.0' },
        gpuOperations: { enabled: true, utilization: '', headroomFactor: '1.10' },
      }),
    )

    // Assert
    expect(result).toEqual({
      model_routing: {
        workloadIds: ['agent', 'chat'],
        topShare: '0.3',
        routedOptionId: 'api-basic',
      },
      context_reduction: { workloadIds: ['chat'], reduction: '0.2' },
      batch_processing: { workloadIds: ['agent'], share: '1' },
      gpu_operations: { headroomFactor: '1.1' },
    })
  })
})

describe('experimentsForWorkloadSet', () => {
  it('업무 범위는 새 업무 묶음에 있는 업무만 남기고, 업무와 관계없는 설정은 유지한다', () => {
    // Act
    const result = experimentsForWorkloadSet(
      {
        modelRouting: {
          enabled: true,
          workloadIds: ['agent'],
          topShare: '0.3',
          routedOptionId: 'api-balanced',
        },
        promptCaching: {
          enabled: true,
          workloadIds: ['chat', 'draft'],
          readShare: '0.5',
          writeShare: '0.1',
        },
        commitment: { enabled: true, pricingCondition: 'on_demand' },
        gpuOperations: { enabled: false, utilization: '0.9', headroomFactor: '' },
      },
      ['draft', 'coding'],
    )

    // Assert
    expect(result).toEqual({
      modelRouting: {
        enabled: true,
        workloadIds: [],
        topShare: '0.3',
        routedOptionId: 'api-balanced',
      },
      promptCaching: {
        enabled: true,
        workloadIds: ['draft'],
        readShare: '0.5',
        writeShare: '0.1',
      },
      commitment: { enabled: true, pricingCondition: 'on_demand' },
      gpuOperations: { enabled: false, utilization: '0.9', headroomFactor: '' },
    })
  })
})
