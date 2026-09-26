import { describe, expect, it } from 'vitest'
import { ApplicationError } from '@/application/errors'
import type { GpuOptionTemplate } from '@/application/reference-data/reference-release'
import {
  JsonReferenceDataRepository,
  parseReferenceRelease,
} from '@/infrastructure/reference-data/json-reference-data-repository'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { captureError } from '../../support/capture-error'

type JsonObject = Record<string, unknown>

/** 실제 릴리스 파일을 복사해 일부만 바꾼 문서를 만든다. */
function releaseWith(change: (document: JsonObject) => void): unknown {
  const document = structuredClone(workbookRelease) as unknown as JsonObject
  change(document)
  return document
}

function at(document: JsonObject, ...path: (string | number)[]): JsonObject {
  return path.reduce<unknown>(
    (node, key) => (node as Record<string | number, unknown>)[key],
    document,
  ) as JsonObject
}

function issuesOf(action: () => unknown) {
  const error = captureError(action)
  expect(error).toBeInstanceOf(ApplicationError)
  expect((error as ApplicationError).code).toBe('REFERENCE_DATA_INVALID')
  return (error as ApplicationError).issues
}

describe('parseReferenceRelease', () => {
  it('실제 릴리스 파일을 읽고 모든 값에 원본 위치를 유지한다', () => {
    // Act
    const release = parseReferenceRelease(workbookRelease)

    // Assert
    expect(release.releaseId).toBe('2026-06-workbook')
    expect(release.verification).toBe('unverified')
    expect(release.periods.map((period) => period.periodId)).toEqual(['Y1', 'Y2', 'Y3'])
    expect(release.periods[2]?.employees.value.toString()).toBe('90000')
    expect(release.periods[2]?.employees.sourceRef).toBe('Tokenomics Summary!C8')
    expect(release.workloads.map((workload) => workload.requiredTier.value)).toEqual([
      'basic',
      'balanced',
      'balanced',
      'flagship',
    ])
    expect(release.workloads[3]?.participationRates.Y2?.value.toString()).toBe('0.03')
    expect(release.options).toHaveLength(9)
    const openBalanced = release.options.find((option) => option.id === 'open-api-balanced')
    expect(openBalanced?.kind === 'api' && openBalanced.pricing.inputPerMillion?.toString()).toBe(
      '0.3',
    )
    expect(openBalanced?.kind === 'api' && openBalanced.pricing.sourceRef).toBe('Infra TCO!H38:I38')
    const neocloud = release.options.find(
      (option): option is GpuOptionTemplate => option.id === 'neocloud-a100',
    )
    expect(
      neocloud?.acquisition.kind === 'rental' &&
        neocloud.acquisition.prices
          .find((price) => price.pricingCondition === 'reserved_1_year')
          ?.pricePerGpu?.toString(),
    ).toBe('1.28')
    expect(release.gpuSizing.throughput).toMatchObject({ source: 'estimated' })
    expect(release.gpuSizing.utilization.value.toString()).toBe('0.75')
    expect(release.gpuSizing.utilization.sourceRef).toBe('Infra TCO!AD49')
    expect(release.defaults.crossover.operatingCosts.map((cost) => cost.component)).toEqual([
      'personnel',
      'software',
    ])
    expect(release.assumptionRanges.map((range) => range.assumptionId)).toContain('gpu-throughput')
  })

  it('필수 필드가 없으면 필드 경로를 포함한 오류다', () => {
    // Act
    const issues = issuesOf(() =>
      parseReferenceRelease(
        releaseWith((document) =>
          Reflect.deleteProperty(at(document, 'deploymentOptions', 4), 'pricing'),
        ),
      ),
    )

    // Assert
    expect(issues.map((issue) => issue.path)).toContain('deploymentOptions.4.pricing')
  })

  it('10진 문자열 형식이 아닌 수치는 경로와 함께 거부한다', () => {
    // Act
    const issues = issuesOf(() =>
      parseReferenceRelease(
        releaseWith((document) => {
          at(document, 'periods', 0, 'employees').value = '6,000'
        }),
      ),
    )

    // Assert
    expect(issues.map((issue) => issue.path)).toEqual(['periods.0.employees.value'])
  })

  it('같은 대안에 같은 단가 조건의 단가가 두 번 있으면 오류다', () => {
    // Act
    const issues = issuesOf(() =>
      parseReferenceRelease(
        releaseWith((document) => {
          const prices = at(document, 'deploymentOptions', 7, 'acquisition').prices as JsonObject[]
          prices.push({ ...prices[2], pricePerGpu: '1.1' })
        }),
      ),
    )

    // Assert
    expect(issues.map((issue) => issue.path)).toEqual(['deploymentOptions.7.acquisition.prices.3'])
  })

  it.each<[string, (document: JsonObject) => void, string]>([
    [
      'API 단가',
      (document) => {
        const pricing = at(document, 'deploymentOptions', 3, 'pricing')
        pricing.inputPerMillion = '0'
        Reflect.deleteProperty(pricing, 'sourceRef')
      },
      'deploymentOptions.3.pricing',
    ],
    [
      'GPU 단가',
      (document) => {
        const price = at(document, 'deploymentOptions', 7, 'acquisition', 'prices', 0)
        price.pricePerGpu = '0'
        Reflect.deleteProperty(price, 'sourceRef')
      },
      'deploymentOptions.7.acquisition.prices.0',
    ],
  ])('근거 없는 0원 단가는 오류다: %s', (_label, change, path) => {
    expect(issuesOf(() => parseReferenceRelease(releaseWith(change))).map((i) => i.path)).toEqual([
      path,
    ])
  })

  it('근거가 있는 0원 단가는 허용한다', () => {
    // Act
    const release = parseReferenceRelease(
      releaseWith((document) => {
        at(document, 'deploymentOptions', 3, 'pricing').inputPerMillion = '0'
      }),
    )

    // Assert
    const option = release.options[3]
    expect(option?.kind === 'api' && option.pricing.inputPerMillion?.isZero()).toBe(true)
  })

  it('연산 비용은 가격 포함 요소로 지정할 수 없다', () => {
    // Act
    const issues = issuesOf(() =>
      parseReferenceRelease(
        releaseWith((document) => {
          at(document, 'deploymentOptions', 0).bundledComponents = ['compute']
        }),
      ),
    )

    // Assert
    expect(issues.map((issue) => issue.path)).toEqual(['deploymentOptions.0.bundledComponents.0'])
  })

  it.each<[string, (document: JsonObject) => void, string]>([
    [
      '대안 ID 중복',
      (document) => {
        at(document, 'deploymentOptions', 1).id = 'closed-api-basic'
      },
      'deploymentOptions.1.id',
    ],
    [
      '업무 ID 중복',
      (document) => {
        at(document, 'workloads', 2).id = 'productivity'
      },
      'workloads.2.id',
    ],
  ])('ID가 중복되면 중복 위치를 경로로 반환한다: %s', (_label, change, path) => {
    // 중복된 ID를 가리키던 기본 선택도 함께 오류가 되므로 중복 위치가 포함되었는지 확인한다.
    expect(issuesOf(() => parseReferenceRelease(releaseWith(change))).map((i) => i.path)).toContain(
      path,
    )
  })

  it.each<[string, (document: JsonObject) => void, string]>([
    [
      '정의되지 않은 대안을 가리키는 기본 선택',
      (document) => {
        at(document, 'defaults', 'selection').productivity = 'ghost-option'
      },
      'defaults.selection.productivity',
    ],
    [
      '기간별 참여율 누락',
      (document) => {
        Reflect.deleteProperty(at(document, 'workloads', 0, 'participationRates'), 'Y3')
      },
      'workloads.0.participationRates.Y3',
    ],
    [
      '1을 넘는 참여율',
      (document) => {
        at(document, 'workloads', 0, 'participationRates', 'Y1').value = '1.5'
      },
      'workloads.0.participationRates.Y1.value',
    ],
    [
      'GPU 단가와 단위 단가 동시 지정',
      (document) => {
        at(document, 'deploymentOptions', 6, 'acquisition', 'prices', 0).pricePerGpu = '5'
      },
      'deploymentOptions.6.acquisition.prices.0',
    ],
    [
      '0인 가정 배수',
      (document) => {
        at(document, 'assumptionRanges', 0, 'low').factor = '0'
      },
      'assumptionRanges.0.low.factor',
    ],
    [
      '낮음 값보다 작은 높음 배수',
      (document) => {
        at(document, 'assumptionRanges', 0, 'high').factor = '0.25'
      },
      'assumptionRanges.0.high.factor',
    ],
    [
      'GPU 수 기준 운영 고정비',
      (document) => {
        at(document, 'defaults', 'crossover', 'operatingCosts', 0).basis = 'per_gpu_month'
      },
      'defaults.crossover.operatingCosts.0.basis',
    ],
    [
      '같은 등급의 API 대안이 없는 전환 지점 대안',
      (document) => {
        // Flagship API 대안을 Balanced로 바꾸고 전환 지점 대안(neocloud-a100)을 Flagship으로 바꾼다.
        // Flagship 업무의 기본 선택은 조건을 충족하는 neocloud-a100으로 바꾼다.
        at(document, 'deploymentOptions', 2).qualityTier = 'balanced'
        at(document, 'deploymentOptions', 5).qualityTier = 'balanced'
        at(document, 'deploymentOptions', 7).qualityTier = 'flagship'
        at(document, 'defaults', 'selection').agentic = 'neocloud-a100'
        at(document, 'defaults', 'baselineSelection').agentic = 'neocloud-a100'
      },
      'defaults.crossover.selfHostOptionId',
    ],
    [
      '사용량 범위 최솟값 0',
      (document) => {
        at(document, 'defaults', 'crossover').minMonthlyTokens = '0'
      },
      'defaults.crossover.minMonthlyTokens',
    ],
    [
      '처리량 탐색 단위 0',
      (document) => {
        at(document, 'defaults', 'crossover').thresholdStep = '0'
      },
      'defaults.crossover.thresholdStep',
    ],
    [
      '0인 가동률',
      (document) => {
        at(document, 'gpuSizing', 'utilization').value = '0'
      },
      'gpuSizing.utilization.value',
    ],
    [
      '1을 넘는 가동률',
      (document) => {
        at(document, 'gpuSizing', 'utilization').value = '1.5'
      },
      'gpuSizing.utilization.value',
    ],
    [
      '같은 비용 요소의 반복 비용 중복',
      (document) => {
        const costs = at(
          document,
          'deploymentOptions',
          8,
          'recurringCosts',
        ) as unknown as JsonObject[]
        costs.push({ ...costs[0] })
      },
      'deploymentOptions.8.recurringCosts.4.component',
    ],
    [
      'API 대안의 GPU 수 기준 반복 비용',
      (document) => {
        const costs = at(
          document,
          'deploymentOptions',
          0,
          'recurringCosts',
        ) as unknown as JsonObject[]
        costs.push({
          component: 'personnel',
          basis: 'per_gpu_month',
          amount: '1',
          sourceRef: 'X!A1',
        })
      },
      'deploymentOptions.0.recurringCosts.0.basis',
    ],
    [
      '반복 비용으로 산정하는 요소를 가격 포함 요소로 지정',
      (document) => {
        at(document, 'deploymentOptions', 8).bundledComponents = ['facility']
      },
      'deploymentOptions.8.bundledComponents.0',
    ],
    [
      '같은 비용 요소의 운영 고정비 중복',
      (document) => {
        const costs = at(
          document,
          'defaults',
          'crossover',
          'operatingCosts',
        ) as unknown as JsonObject[]
        costs.push({ ...costs[0] })
      },
      'defaults.crossover.operatingCosts.2.component',
    ],
    [
      '업무 조건을 충족하지 않는 기본 선택',
      (document) => {
        at(document, 'defaults', 'selection').agentic = 'open-api-basic'
      },
      'defaults.selection.agentic',
    ],
    [
      '데이터 처리 조건을 충족하지 않는 기준안',
      (document) => {
        at(document, 'workloads', 2, 'dataRequirement').value = 'self_managed_only'
        at(document, 'defaults', 'selection').research = 'neocloud-a100'
      },
      'defaults.baselineSelection.research',
    ],
  ])('규칙을 위반하면 경로와 함께 거부한다: %s', (_label, change, path) => {
    expect(issuesOf(() => parseReferenceRelease(releaseWith(change))).map((i) => i.path)).toEqual([
      path,
    ])
  })
})

describe('JsonReferenceDataRepository', () => {
  const repository = new JsonReferenceDataRepository([workbookRelease], '2026-06-workbook')

  it('릴리스 ID로 릴리스를 조회한다', async () => {
    // Act
    const release = await repository.getRelease('2026-06-workbook')

    // Assert
    expect(release.title).toBe('워크북 가격 기준 2026년 6월')
  })

  it('릴리스 목록과 기본 릴리스 ID를 제공한다', async () => {
    expect(await repository.listReleases()).toEqual([
      { releaseId: '2026-06-workbook', title: '워크북 가격 기준 2026년 6월', priceAsOf: '2026-06' },
    ])
    expect(await repository.getDefaultReleaseId()).toBe('2026-06-workbook')
  })

  it('없는 릴리스를 조회하면 RELEASE_NOT_FOUND 오류로 거부한다', async () => {
    await expect(repository.getRelease('2099-01')).rejects.toMatchObject({
      code: 'RELEASE_NOT_FOUND',
    })
  })

  it('기본 릴리스가 목록에 없으면 생성할 때 거부한다', () => {
    expect(() => new JsonReferenceDataRepository([workbookRelease], 'missing')).toThrow(
      ApplicationError,
    )
  })

  it('같은 릴리스 ID가 두 번 있으면 생성할 때 거부한다', () => {
    expect(
      () => new JsonReferenceDataRepository([workbookRelease, workbookRelease], '2026-06-workbook'),
    ).toThrow(ApplicationError)
  })
})

describe('parseReferenceRelease 운영 준비 조건', () => {
  it('운영 준비 조건의 값과 워크북 셀 위치를 보관하고, 값이 없는 항목은 미확인 사유만 보관한다', () => {
    // Act
    const release = parseReferenceRelease(workbookRelease)

    // Assert
    const api = release.options.find((option) => option.id === 'open-api-basic')
    expect(api?.readiness?.commitmentMonths?.value?.toString()).toBe('0')
    expect(api?.readiness?.commitmentMonths?.sourceRef).toMatch(/^Infra TCO!/)
    expect(api?.readiness?.staffFte?.value).toBeUndefined()
    expect(api?.readiness?.staffFte?.note).toBeTruthy()
    const gpu = release.options.find((option) => option.id === 'neocloud-a100')
    expect(gpu?.readiness?.staffFte?.sourceRef).toBe('Infra TCO!U72:X72')
    expect(gpu?.readiness?.commitmentMonths?.value).toBeUndefined()
    expect(
      release.options.every((option) => option.readiness?.leadTimeWeeks?.value === undefined),
    ).toBe(true)
  })

  it('운영 준비 조건을 지정하지 않은 대안은 모든 항목이 미확인이다', () => {
    // Act
    const release = parseReferenceRelease(
      releaseWith((document) =>
        Reflect.deleteProperty(at(document, 'deploymentOptions', 0), 'readiness'),
      ),
    )

    // Assert
    expect(release.options[0]?.readiness).toEqual({})
  })

  it('운영 준비 조건 값은 0 이상의 10진 문자열이어야 한다', () => {
    // Act
    const issues = issuesOf(() =>
      parseReferenceRelease(
        releaseWith((document) => {
          at(document, 'deploymentOptions', 0).readiness = { staffFte: { value: '-1' } }
        }),
      ),
    )

    // Assert
    expect(issues.map((issue) => issue.path)).toEqual([
      'deploymentOptions.0.readiness.staffFte.value',
    ])
  })

  it('임대 대안의 약정 기간은 단가 조건으로 정하므로 값을 지정하면 오류다', () => {
    // Act
    const issues = issuesOf(() =>
      parseReferenceRelease(
        releaseWith((document) => {
          at(document, 'deploymentOptions', 7).readiness = { commitmentMonths: { value: '12' } }
        }),
      ),
    )

    // Assert
    expect(issues.map((issue) => issue.path)).toEqual([
      'deploymentOptions.7.readiness.commitmentMonths',
    ])
  })
})

describe('parseReferenceRelease API 응답 속도', () => {
  it('워크북에는 API 응답 속도 자료가 없으므로 모든 API 대안의 응답 속도는 미확인 사유만 보관한다', () => {
    // Act
    const release = parseReferenceRelease(workbookRelease)

    // Assert
    const apiOptions = release.options.filter((option) => option.kind === 'api')
    expect(apiOptions.length).toBeGreaterThan(0)
    for (const option of apiOptions) {
      expect(option.kind === 'api' && option.responseSpeed?.value).toBeUndefined()
      expect(option.kind === 'api' && option.responseSpeed?.note).toBeTruthy()
    }
  })

  it('API 응답 속도 값과 원본 위치를 보관한다', () => {
    // Act
    const release = parseReferenceRelease(
      releaseWith((document) => {
        at(document, 'deploymentOptions', 0).responseSpeed = {
          value: '85.5',
          sourceRef: 'Provider docs',
        }
      }),
    )

    // Assert
    const option = release.options[0]
    expect(option?.kind === 'api' && option.responseSpeed?.value?.toString()).toBe('85.5')
    expect(option?.kind === 'api' && option.responseSpeed?.sourceRef).toBe('Provider docs')
  })

  it('API 응답 속도는 0보다 커야 한다', () => {
    // Act
    const issues = issuesOf(() =>
      parseReferenceRelease(
        releaseWith((document) => {
          at(document, 'deploymentOptions', 0).responseSpeed = { value: '0' }
        }),
      ),
    )

    // Assert
    expect(issues.map((issue) => [issue.path, issue.code])).toEqual([
      ['deploymentOptions.0.responseSpeed.value', 'OUT_OF_RANGE'],
    ])
  })
})
