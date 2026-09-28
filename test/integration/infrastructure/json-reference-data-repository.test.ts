import { describe, expect, it } from 'vitest'
import { ApplicationError } from '@/application/errors'
import { FORBIDDEN_EXPRESSIONS } from '@/domain/services/decision-statement'
import { calculateApiCost } from '@/domain/services/api-cost'
import { calculateSelfHostCost } from '@/domain/services/self-host-cost'
import { buildScenarioModel } from '@/application/scenario/scenario-model'
import { createDefaultScenario } from '@/application/scenario/default-scenario'
import { scopeRelease } from '@/application/reference-data/scope-release'
import { Decimal } from '@/domain/value-objects/decimal'
import { tokenVolume } from '@/domain/value-objects/token-volume'
import type {
  GpuOptionTemplate,
  ReferenceRelease,
  SeatOptionTemplate,
  WorkloadSet,
} from '@/application/reference-data/reference-release'
import {
  JsonReferenceDataRepository,
  parseReferenceRelease,
} from '@/infrastructure/reference-data/json-reference-data-repository'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { captureError } from '../../support/capture-error'
import { capacityPeriod } from '../../support/builders'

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

function setOf(release: ReferenceRelease, id: string): WorkloadSet {
  const set = release.workloadSets.find((item) => item.id === id)
  if (set === undefined) throw new Error(`업무 묶음이 없다: ${id}`)
  return set
}

function issuesOf(action: () => unknown) {
  const error = captureError(action)
  expect(error).toBeInstanceOf(ApplicationError)
  expect((error as ApplicationError).code).toBe('REFERENCE_DATA_INVALID')
  return (error as ApplicationError).issues
}

describe('parseReferenceRelease', () => {
  it.each([
    { commitmentMonths: '0', upfrontPerUnit: '120' },
    { commitmentMonths: '0.5', upfrontPerUnit: '120' },
    { upfrontPerUnit: '120' },
    { commitmentMonths: '6', billedHoursPerMonth: '745' },
    { commitmentMonths: '6', billedHoursPerMonth: '0' },
  ])('잘못된 GPU 약정 조건 %j 값을 domain과 같은 규칙으로 거부한다', (terms) => {
    const document = releaseWith((raw) => {
      const gpu = (raw.deploymentOptions as JsonObject[]).find(({ id }) => id === 'neocloud-a100')!
      Object.assign((at(gpu, 'acquisition').prices as JsonObject[])[0]!, terms)
    })
    expect(issuesOf(() => parseReferenceRelease(document))).toContainEqual(
      expect.objectContaining({ code: 'INVALID_RENTAL_TERMS' }),
    )
  })

  it('GPU 약정·선납·과금 시간의 원문을 시나리오 모델과 현금 지출까지 보존한다', () => {
    const document = releaseWith((raw) => {
      const gpu = (raw.deploymentOptions as JsonObject[]).find(({ id }) => id === 'neocloud-a100')!
      const price = (at(gpu, 'acquisition').prices as JsonObject[]).find(
        ({ pricingCondition }) => pricingCondition === 'reserved_1_year',
      )!
      delete price.pricePerGpu
      Object.assign(price, {
        pricePerUnit: '10',
        commitmentMonths: '6',
        upfrontPerUnit: '120',
        billedHoursPerMonth: '720',
      })
    })
    const release = parseReferenceRelease(document)
    const scoped = scopeRelease(release, 'enterprise')!
    const model = buildScenarioModel(createDefaultScenario(scoped), scoped)
    const gpu = model.options.find(({ id }) => id === 'neocloud-a100')!
    expect(gpu.kind).toBe('gpu')
    if (gpu.kind !== 'gpu') return
    expect(gpu.acquisition).toMatchObject({
      commitmentMonths: Decimal.parse('6'),
      upfrontPerUnit: Decimal.parse('120'),
      billedHoursPerMonth: Decimal.parse('720'),
    })
    const result = calculateSelfHostCost(gpu, [
      capacityPeriod('Y1', '12', '1'),
      capacityPeriod('Y2', '12', '1'),
    ])
    for (const { total } of result.periods) {
      expect(total.status).toBe('calculated')
      if (total.status === 'calculated') expect(total.value.amount.toString()).toBe('86640')
    }
  })

  it.each([
    { inputPerMillion: '0', outputPerMillion: '0' },
    { cache: { readPerMillion: '0', writePerMillion: '0' } },
  ])('무료 배치 항목 %j 값은 배치 근거가 있어야 릴리스로 수용한다', (free) => {
    const document = (withEvidence: boolean) =>
      releaseWith((raw) => {
        const api = (raw.deploymentOptions as JsonObject[]).find(({ kind }) => kind === 'api')!
        at(api, 'pricing').batch = {
          kind: 'prices',
          inputPerMillion: '1',
          outputPerMillion: '2',
          ...free,
          ...(withEvidence ? { sourceRef: 'free-batch-evidence' } : {}),
        }
      })
    expect(issuesOf(() => parseReferenceRelease(document(false)))).toContainEqual(
      expect.objectContaining({ code: 'ZERO_PRICE_WITHOUT_SOURCE' }),
    )
    expect(() => parseReferenceRelease(document(true))).not.toThrow()
  })

  it('배치 항목별 단가와 공통 할인율을 같은 가격으로 수용하지 않는다', () => {
    const document = releaseWith((raw) => {
      const api = (raw.deploymentOptions as JsonObject[]).find(({ kind }) => kind === 'api')!
      at(api, 'pricing').batch = {
        kind: 'prices',
        inputPerMillion: '1',
        outputPerMillion: '2',
        discountRate: '0.5',
      }
    })
    expect(() => parseReferenceRelease(document)).toThrow(
      expect.objectContaining({ code: 'REFERENCE_DATA_INVALID' }),
    )
  })

  it('불변 릴리스 JSON의 배치 항목별 단가를 실제 산정까지 보존한다', () => {
    const document = releaseWith((raw) => {
      const api = (raw.deploymentOptions as JsonObject[]).find(({ kind }) => kind === 'api')!
      at(api, 'pricing').batch = {
        kind: 'prices',
        inputPerMillion: '0.25',
        outputPerMillion: '2',
        cache: {
          readPerMillion: '0.05',
          writePerMillion: '0.75',
          sourceRef: 'batch-cache-price',
        },
        sourceRef: 'batch-price-revision',
      }
    })
    const release = parseReferenceRelease(document)
    const api = release.options.find(({ kind }) => kind === 'api')!
    expect(api.kind).toBe('api')
    if (api.kind !== 'api') return
    const cost = calculateApiCost(
      tokenVolume(Decimal.parse('2000000'), Decimal.parse('500000')),
      api.pricing,
      'USD',
      {
        cacheReadShare: Decimal.parse('0.5'),
        cacheWriteShare: Decimal.parse('0.1'),
        batchShare: Decimal.ONE,
      },
    )
    expect(cost.cost.status).toBe('calculated')
    if (cost.cost.status === 'calculated') expect(cost.cost.value.amount.toString()).toBe('1.4')
    expect(cost.evidence.inputs).toContainEqual({
      name: 'batchOutputPrice',
      value: '2',
      unit: 'USD/1M tokens',
      sourceRef: 'batch-price-revision',
    })
  })

  it('실제 릴리스 파일을 읽고 모든 값에 원본 위치를 유지한다', () => {
    // Act
    const release = parseReferenceRelease(workbookRelease)

    // Assert
    expect(release.releaseId).toBe('2026-06-workbook')
    expect(release.verification).toBe('unverified')
    expect(release.workloadSets.map(({ id }) => id)).toEqual(['enterprise', 'tasks'])
    const enterprise = setOf(release, 'enterprise')
    expect(enterprise.name).toBe('전사 도입 계획')
    expect(enterprise.periods.map((period) => period.periodId)).toEqual(['Y1', 'Y2', 'Y3'])
    expect(enterprise.periods[2]?.employees.value.toString()).toBe('90000')
    expect(enterprise.periods[2]?.employees.sourceRef).toBe('Tokenomics Summary!C8')
    expect(enterprise.workloads.map((workload) => workload.requiredTier.value)).toEqual([
      'basic',
      'balanced',
      'balanced',
      'flagship',
    ])
    const agentic = enterprise.workloads[3]
    expect(
      agentic !== undefined &&
        'participationRates' in agentic &&
        agentic.participationRates.Y2?.value.toString(),
    ).toBe('0.03')
    expect(enterprise.selection.research).toBe('neocloud-a100')
    expect(release.options).toHaveLength(13)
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

  it('화면과 보고서에 표시하는 기준정보 문구에 금지 표현이 없다', () => {
    // Arrange: 확인 사항, 가정, 근거의 설명은 요약 화면, 보고서, JSON 문서에 원문 그대로 표시한다.
    const text = JSON.stringify(workbookRelease)

    // Assert
    for (const expression of FORBIDDEN_EXPRESSIONS) {
      expect(text).not.toContain(expression)
    }
  })

  it('사용자 수 기준이나 GPU 단가 기준이 없으면 거부하고, 오류 문구에 금지 표현을 쓰지 않는다', () => {
    // Arrange: 기준정보 검사 문구는 번들 기준정보가 형식을 위반할 때 빌드 오류로 표시된다.
    const withoutAudience = releaseWith((document) =>
      Reflect.deleteProperty(at(document, 'workloadSets', 0, 'workloads', 0), 'participationRates'),
    )
    const withoutGpuPrice = releaseWith((document) => {
      const options = at(document, 'deploymentOptions') as unknown as JsonObject[]
      const index = options.findIndex(({ id }) => id === 'neocloud-a100')
      Reflect.deleteProperty(
        at(document, 'deploymentOptions', index, 'acquisition', 'prices', 0),
        'pricePerGpu',
      )
    })

    // Act
    const issues = [
      ...issuesOf(() => parseReferenceRelease(withoutAudience)),
      ...issuesOf(() => parseReferenceRelease(withoutGpuPrice)),
    ]

    // Assert
    const basisIssues = issues.filter(({ code }) => code === 'USER_BASIS' || code === 'PRICE_BASIS')
    expect(basisIssues.map(({ code }) => code)).toEqual(['USER_BASIS', 'PRICE_BASIS'])
    for (const expression of FORBIDDEN_EXPRESSIONS) {
      expect(basisIssues.map(({ message }) => message).join(' ')).not.toContain(expression)
    }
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

  it('Closed API 대안 3개에 캐시 단가와 배치 할인율을 원본 위치와 함께 기록한다', () => {
    // Act
    const release = parseReferenceRelease(workbookRelease)

    // Assert
    const apis = release.options.filter((option) => option.kind === 'api')
    expect(
      apis.map((option) => [
        option.id,
        option.pricing.cache?.readPerMillion.toString(),
        option.pricing.cache?.writePerMillion.toString(),
        option.pricing.batch?.kind !== 'prices'
          ? option.pricing.batch?.discountRate.toString()
          : undefined,
      ]),
    ).toEqual([
      ['closed-api-basic', '0.1', '1.25', '0.5'],
      ['closed-api-balanced', '0.3', '3.75', '0.5'],
      ['closed-api-flagship', '0.5', '6.25', '0.5'],
      ['open-api-basic', undefined, undefined, undefined],
      ['open-api-balanced', undefined, undefined, undefined],
      ['open-api-flagship', undefined, undefined, undefined],
    ])
    const haiku = apis[0]
    expect(haiku?.pricing.batch?.sourceRef).toBe('AI Source Model Cost Data Colle!L10')
    expect(haiku?.pricing.cache?.sourceRef).toBe(
      'https://platform.claude.com/docs/en/about-claude/pricing',
    )
    expect(apis.slice(0, 3).every(({ pricing }) => pricing.cache?.note !== undefined)).toBe(true)
  })

  it.each<[string, (document: JsonObject) => void, string]>([
    [
      '1보다 큰 배치 할인율',
      (document) => {
        at(document, 'deploymentOptions', 0, 'pricing', 'batch').discountRate = '1.5'
      },
      'deploymentOptions.0.pricing.batch.discountRate',
    ],
    [
      '0인 배치 할인율',
      (document) => {
        at(document, 'deploymentOptions', 0, 'pricing', 'batch').discountRate = '0'
      },
      'deploymentOptions.0.pricing.batch.discountRate',
    ],
    [
      '근거 없는 0원 캐시 단가',
      (document) => {
        const cache = at(document, 'deploymentOptions', 0, 'pricing', 'cache')
        cache.readPerMillion = '0'
        Reflect.deleteProperty(cache, 'sourceRef')
      },
      'deploymentOptions.0.pricing.cache',
    ],
    [
      '쓰기 단가가 없는 캐시 단가',
      (document) => {
        Reflect.deleteProperty(
          at(document, 'deploymentOptions', 0, 'pricing', 'cache'),
          'writePerMillion',
        )
      },
      'deploymentOptions.0.pricing.cache.writePerMillion',
    ],
  ])(
    '캐시 단가와 배치 할인율이 규칙에 맞지 않으면 경로와 함께 거부한다: %s',
    (_label, change, path) => {
      // Act
      const issues = issuesOf(() => parseReferenceRelease(releaseWith(change)))

      // Assert
      expect(issues.map((issue) => issue.path)).toEqual([path])
    },
  )

  it('10진 문자열 형식이 아닌 수치는 경로와 함께 거부한다', () => {
    // Act
    const issues = issuesOf(() =>
      parseReferenceRelease(
        releaseWith((document) => {
          at(document, 'workloadSets', 0, 'periods', 0, 'employees').value = '6,000'
        }),
      ),
    )

    // Assert
    expect(issues.map((issue) => issue.path)).toEqual(['workloadSets.0.periods.0.employees.value'])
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
        at(document, 'workloadSets', 0, 'workloads', 2).id = 'productivity'
      },
      'workloadSets.0.workloads.2.id',
    ],
    [
      '업무 묶음 ID 중복',
      (document) => {
        at(document, 'workloadSets', 1).id = 'enterprise'
      },
      'workloadSets.1.id',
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
        at(document, 'workloadSets', 0, 'selection').productivity = 'ghost-option'
      },
      'workloadSets.0.selection.productivity',
    ],
    [
      '업무 묶음에 없는 업무의 기본 선택',
      (document) => {
        at(document, 'workloadSets', 1, 'selection').productivity = 'open-api-basic'
      },
      'workloadSets.1.selection.productivity',
    ],
    [
      '기간별 참여율 누락',
      (document) => {
        Reflect.deleteProperty(
          at(document, 'workloadSets', 0, 'workloads', 0, 'participationRates'),
          'Y3',
        )
      },
      'workloadSets.0.workloads.0.participationRates.Y3',
    ],
    [
      '1을 넘는 참여율',
      (document) => {
        at(document, 'workloadSets', 0, 'workloads', 0, 'participationRates', 'Y1').value = '1.5'
      },
      'workloadSets.0.workloads.0.participationRates.Y1.value',
    ],
    [
      '기간별 사용자 수 누락',
      (document) => {
        Reflect.deleteProperty(at(document, 'workloadSets', 1, 'workloads', 0, 'users'), 'annual')
      },
      'workloadSets.1.workloads.0.users.annual',
    ],
    [
      '정의되지 않은 기간의 사용자 수',
      (document) => {
        at(document, 'workloadSets', 1, 'workloads', 0, 'users').Y9 = { value: '1' }
      },
      'workloadSets.1.workloads.0.users.Y9',
    ],
    [
      '기간 직원 수를 넘는 사용자 수',
      (document) => {
        at(document, 'workloadSets', 1, 'workloads', 0, 'users', 'annual').value = '20001'
      },
      'workloadSets.1.workloads.0.users.annual.value',
    ],
    [
      '참여율과 사용자 수를 함께 지정',
      (document) => {
        at(document, 'workloadSets', 1, 'workloads', 0).participationRates = {
          annual: { value: '0.5' },
        }
      },
      'workloadSets.1.workloads.0',
    ],
    [
      '참여율과 사용자 수가 모두 없음',
      (document) => {
        Reflect.deleteProperty(at(document, 'workloadSets', 1, 'workloads', 0), 'users')
      },
      'workloadSets.1.workloads.0',
    ],
    [
      '업무별 사용자 수를 사용하는 업무 묶음에 적용하는 직원 수 배수',
      (document) => {
        at(document, 'assumptionRanges', 2).workloadSetIds = ['enterprise', 'tasks']
      },
      'assumptionRanges.2.workloadSetIds.1',
    ],
    [
      '정의되지 않은 업무 묶음에 적용하는 민감도 범위',
      (document) => {
        at(document, 'assumptionRanges', 0).workloadSetIds = ['enterprise', 'ghost']
      },
      'assumptionRanges.0.workloadSetIds.1',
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
        for (const set of [0, 1]) {
          const selection = at(document, 'workloadSets', set, 'selection')
          const baseline = at(document, 'workloadSets', set, 'baselineSelection')
          for (const workloadId of ['agentic', 'codebase-qa', 'agentic-coding']) {
            if (workloadId in selection) {
              selection[workloadId] = 'neocloud-a100'
              baseline[workloadId] = 'neocloud-a100'
            }
          }
        }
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
        at(document, 'workloadSets', 0, 'selection').agentic = 'open-api-basic'
      },
      'workloadSets.0.selection.agentic',
    ],
    [
      '데이터 처리 조건을 충족하지 않는 기준안',
      (document) => {
        at(document, 'workloadSets', 0, 'workloads', 2, 'dataRequirement').value =
          'self_managed_only'
        at(document, 'workloadSets', 0, 'selection').research = 'neocloud-a100'
      },
      'workloadSets.0.baselineSelection.research',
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

describe('parseReferenceRelease 업무 묶음', () => {
  it('업무 단위 견적은 Cost Analysis 시트의 세부 업무 8개를 업무별 사용자 수로 1년 동안 산정한다', () => {
    // Act
    const tasks = setOf(parseReferenceRelease(workbookRelease), 'tasks')

    // Assert
    expect(tasks.name).toBe('업무 단위 견적')
    expect(tasks.periods).toHaveLength(1)
    expect(tasks.periods[0]?.periodId).toBe('annual')
    expect(tasks.periods[0]?.months.value.toString()).toBe('12')
    expect(tasks.periods[0]?.employees.value.toString()).toBe('20000')
    expect(tasks.periods[0]?.employees.sourceRef).toBe('Cost Analysis!F2')
    expect(tasks.workloads.map(({ id }) => id)).toEqual([
      'newsletter-draft',
      'internal-helpdesk',
      'email-draft',
      'social-post',
      'data-summary',
      'screenshot-analysis',
      'codebase-qa',
      'agentic-coding',
    ])
    expect(tasks.workloads.map(({ requiredTier }) => requiredTier.value)).toEqual([
      'basic',
      'basic',
      'basic',
      'basic',
      'balanced',
      'balanced',
      'flagship',
      'flagship',
    ])
    expect(
      tasks.workloads.map((workload) =>
        'users' in workload
          ? [workload.users.annual?.value.toString(), workload.users.annual?.sourceRef]
          : undefined,
      ),
    ).toEqual([
      ['20000', 'Cost Analysis!H5'],
      ['20000', 'Cost Analysis!H6'],
      ['20000', 'Cost Analysis!H7'],
      ['20000', 'Cost Analysis!H8'],
      ['20000', 'Cost Analysis!H9'],
      ['20000', 'Cost Analysis!H10'],
      ['20000', 'Cost Analysis!H11'],
      ['5000', 'Cost Analysis!H12'],
    ])
  })

  it('업무 단위 견적의 요청 수, 요청당 토큰, 배수, 월 근무일은 워크북 셀 값과 같다', () => {
    // Act
    const tasks = setOf(parseReferenceRelease(workbookRelease), 'tasks')

    // Assert
    const profileOf = (index: number) => {
      const profile = tasks.workloads[index]?.demandProfile
      return [
        profile?.requestsPerUserPerDay.value.toString(),
        profile?.inputTokensPerRequest.value.toString(),
        profile?.outputTokensPerRequest.value.toString(),
        profile?.multiplier.value.toString(),
        profile?.workingDaysPerMonth.value.toString(),
      ]
    }
    expect(tasks.workloads.map((_, index) => profileOf(index))).toEqual([
      ['5', '500', '1000', '1', '22'],
      ['5', '1400', '500', '1', '22'],
      ['10', '500', '800', '1', '22'],
      ['10', '300', '500', '1', '22'],
      ['5', '5000', '800', '1', '22'],
      ['4', '1200', '400', '1', '22'],
      ['7', '20000', '1200', '1', '22'],
      ['3', '750000', '250000', '1', '22'],
    ])
    const newsletter = tasks.workloads[0]?.demandProfile
    expect(newsletter?.requestsPerUserPerDay.sourceRef).toBe('Cost Analysis!G5')
    expect(newsletter?.inputTokensPerRequest.sourceRef).toBe('Calculation - AI Source Model!D6')
    expect(newsletter?.multiplier.sourceRef).toBe('Cost Analysis!B18')
    expect(newsletter?.workingDaysPerMonth.sourceRef).toBe('Calculation - AI Source Model!C26')
  })

  it('민감도 범위마다 적용하는 업무 묶음을 기록한다', () => {
    // Act
    const release = parseReferenceRelease(workbookRelease)

    // Assert
    expect(
      release.assumptionRanges.map(({ assumptionId, workloadSetIds }) => [
        assumptionId,
        workloadSetIds,
      ]),
    ).toEqual([
      ['gpu-throughput', ['enterprise', 'tasks']],
      ['agentic-tokens', ['enterprise']],
      ['employee-growth', ['enterprise']],
      ['participation', ['enterprise']],
      ['task-users', ['tasks']],
      ['agentic-coding-tokens', ['tasks']],
    ])
  })

  it('높음 배수를 적용해도 모든 업무가 상한에 걸려 값이 달라지지 않는 민감도 범위는 오류다', () => {
    // Act: 에이전트 코딩의 사용자 수를 직원 수와 같게 바꾸면 업무 단위 견적의 모든 업무가 직원 수 상한에 걸린다.
    const usersIssues = issuesOf(() =>
      parseReferenceRelease(
        releaseWith((document) => {
          at(document, 'workloadSets', 1, 'workloads', 7, 'users', 'annual').value = '20000'
        }),
      ),
    )
    // Act: 전사 도입 계획의 모든 참여율을 1로 바꾸면 참여율 배수의 높음 값이 참여율을 바꾸지 못한다.
    const participationIssues = issuesOf(() =>
      parseReferenceRelease(
        releaseWith((document) => {
          for (const workload of at(document, 'workloadSets', 0).workloads as JsonObject[]) {
            for (const rate of Object.values(workload.participationRates as JsonObject)) {
              ;(rate as JsonObject).value = '1'
            }
          }
        }),
      ),
    )

    // Assert
    expect(usersIssues.map(({ path, code }) => [path, code])).toEqual([
      ['assumptionRanges.4.high.factor', 'INEFFECTIVE_RANGE'],
    ])
    expect(participationIssues.map(({ path, code }) => [path, code])).toEqual([
      ['assumptionRanges.3.high.factor', 'INEFFECTIVE_RANGE'],
    ])
  })

  it('요청당 토큰 범위의 업무가 적용 묶음에 없으면 오류다', () => {
    // Act
    const issues = issuesOf(() =>
      parseReferenceRelease(
        releaseWith((document) => {
          at(document, 'assumptionRanges', 1).workloadSetIds = ['tasks']
        }),
      ),
    )

    // Assert
    expect(issues.map((issue) => issue.path)).toEqual([
      'assumptionRanges.1.low.workloadId',
      'assumptionRanges.1.high.workloadId',
    ])
  })
})

describe('parseReferenceRelease 좌석형 대안', () => {
  const SEAT_INDEX = 9
  const N7 = 'AI Models Competitive Research!N7'
  const N9 = 'AI Models Competitive Research!N9'
  const N12 = 'AI Models Competitive Research!N12'

  it('좌석형 대안 4개의 결제 방식별 좌석당 월 단가, 최소 좌석 수, 워크북 셀 위치를 보관한다', () => {
    // Act
    const release = parseReferenceRelease(workbookRelease)

    // Assert
    const seats = release.options.filter(
      (option): option is SeatOptionTemplate => option.kind === 'seat',
    )
    expect(seats.map(({ id }) => id)).toEqual([
      'claude-team-standard',
      'claude-team-premium',
      'chatgpt-business',
      'grok-business',
    ])
    expect(
      seats.map(({ prices, minimumSeats }) => [
        prices.map(({ billing, pricePerSeatPerMonth }) => `${billing}:${pricePerSeatPerMonth}`),
        minimumSeats?.value.toString(),
      ]),
    ).toEqual([
      [['monthly:25', 'annual:20'], '5'],
      [['monthly:125', 'annual:100'], '5'],
      [['monthly:25', 'annual:20'], '2'],
      [['monthly:30'], undefined],
    ])
    expect(seats.map(({ prices }) => prices.map(({ sourceRef }) => sourceRef))).toEqual([
      [N7, N7],
      [N7, N7],
      [N9, N9],
      [N12],
    ])
    expect(seats.map(({ minimumSeats }) => minimumSeats?.sourceRef)).toEqual([
      N7,
      N7,
      N9,
      undefined,
    ])
    expect(
      new Set(seats.map(({ qualityTier, dataEnvironment }) => `${qualityTier}/${dataEnvironment}`)),
    ).toEqual(new Set(['flagship/provider_managed']))
    expect(seats.every(({ prices }) => prices.every(({ note }) => note !== undefined))).toBe(true)
  })

  it.each<[string, (document: JsonObject) => void, string]>([
    [
      '같은 결제 방식의 단가 중복',
      (document) => {
        const prices = at(document, 'deploymentOptions', SEAT_INDEX).prices as JsonObject[]
        prices.push({ ...prices[0], pricePerSeatPerMonth: '24' })
      },
      `deploymentOptions.${SEAT_INDEX}.prices.2`,
    ],
    [
      '정수가 아닌 최소 좌석 수',
      (document) => {
        at(document, 'deploymentOptions', SEAT_INDEX, 'minimumSeats').value = '1.5'
      },
      `deploymentOptions.${SEAT_INDEX}.minimumSeats.value`,
    ],
    [
      '0인 최소 좌석 수',
      (document) => {
        at(document, 'deploymentOptions', SEAT_INDEX, 'minimumSeats').value = '0'
      },
      `deploymentOptions.${SEAT_INDEX}.minimumSeats.value`,
    ],
    [
      '근거 없는 0원 좌석 단가',
      (document) => {
        const price = at(document, 'deploymentOptions', SEAT_INDEX, 'prices', 0)
        price.pricePerSeatPerMonth = '0'
        Reflect.deleteProperty(price, 'sourceRef')
      },
      `deploymentOptions.${SEAT_INDEX}.prices.0`,
    ],
    [
      '좌석형 대안의 GPU 수 기준 반복 비용',
      (document) => {
        at(document, 'deploymentOptions', SEAT_INDEX).recurringCosts = [
          { component: 'personnel', basis: 'per_gpu_month', amount: '1', sourceRef: 'X!A1' },
        ]
      },
      `deploymentOptions.${SEAT_INDEX}.recurringCosts.0.basis`,
    ],
    [
      '좌석형 대안의 약정 기간 지정',
      (document) => {
        at(document, 'deploymentOptions', SEAT_INDEX).readiness = {
          commitmentMonths: { value: '12' },
        }
      },
      `deploymentOptions.${SEAT_INDEX}.readiness.commitmentMonths`,
    ],
    [
      '단가가 없는 좌석형 대안',
      (document) => {
        at(document, 'deploymentOptions', SEAT_INDEX).prices = []
      },
      `deploymentOptions.${SEAT_INDEX}.prices`,
    ],
  ])('좌석형 대안 규칙을 위반하면 경로와 함께 거부한다: %s', (_label, change, path) => {
    expect(issuesOf(() => parseReferenceRelease(releaseWith(change))).map((i) => i.path)).toEqual([
      path,
    ])
  })
})

describe('parseReferenceRelease 사용 방식', () => {
  it('모든 업무의 사용 방식과 분류 사유를 기록한다', () => {
    // Act
    const release = parseReferenceRelease(workbookRelease)

    // Assert
    const modesOf = (setId: string) =>
      setOf(release, setId).workloads.map(({ id, usageMode }) => [id, usageMode.value])
    expect(modesOf('enterprise')).toEqual([
      ['productivity', 'interactive'],
      ['data-analysis', 'interactive'],
      ['research', 'interactive'],
      ['agentic', 'automated'],
    ])
    expect(modesOf('tasks')).toEqual([
      ['newsletter-draft', 'interactive'],
      ['internal-helpdesk', 'automated'],
      ['email-draft', 'interactive'],
      ['social-post', 'interactive'],
      ['data-summary', 'interactive'],
      ['screenshot-analysis', 'interactive'],
      ['codebase-qa', 'interactive'],
      ['agentic-coding', 'automated'],
    ])
    expect(
      release.workloadSets
        .flatMap(({ workloads }) => workloads)
        .every(({ usageMode }) => usageMode.note !== undefined),
    ).toBe(true)
  })

  it('사용 방식이 없는 업무는 형식 오류다', () => {
    // Act
    const issues = issuesOf(() =>
      parseReferenceRelease(
        releaseWith((document) =>
          Reflect.deleteProperty(at(document, 'workloadSets', 0, 'workloads', 0), 'usageMode'),
        ),
      ),
    )

    // Assert
    expect(issues.map((issue) => issue.path)).toEqual(['workloadSets.0.workloads.0.usageMode'])
  })

  it('자동 실행 업무의 기본 선택이 좌석형 대안이면 오류다', () => {
    // Act
    const issues = issuesOf(() =>
      parseReferenceRelease(
        releaseWith((document) => {
          at(document, 'workloadSets', 1, 'selection')['agentic-coding'] = 'claude-team-premium'
        }),
      ),
    )

    // Assert
    expect(issues.map(({ path, code }) => [path, code])).toEqual([
      ['workloadSets.1.selection.agentic-coding', 'INELIGIBLE_OPTION'],
    ])
  })
})

describe('parseReferenceRelease 환율', () => {
  it('유럽중앙은행 기준 환율(1달러당 1,355.05원, 2026-09-25)과 원본 주소를 기록한다', () => {
    // Act
    const release = parseReferenceRelease(workbookRelease)

    // Assert
    expect(release.exchangeRates).toHaveLength(1)
    expect(release.exchangeRates[0]).toMatchObject({
      currency: 'KRW',
      asOf: '2026-09-25',
      sourceRef: 'https://api.frankfurter.dev/v1/2026-09-25?base=USD&symbols=KRW',
    })
    expect(release.exchangeRates[0]?.rate.toString()).toBe('1355.05')
  })

  it.each<[string, (document: JsonObject) => void, string]>([
    [
      '0 이하의 환율',
      (document) => {
        at(document, 'exchangeRates', 0).rate = '0'
      },
      'exchangeRates.0.rate',
    ],
    [
      '릴리스 통화와 같은 통화의 환율',
      (document) => {
        at(document, 'exchangeRates', 0).currency = 'USD'
      },
      'exchangeRates.0.currency',
    ],
    [
      '같은 통화의 환율 중복',
      (document) => {
        const rates = document.exchangeRates as JsonObject[]
        rates.push({ ...rates[0] })
      },
      'exchangeRates.1.currency',
    ],
    [
      '날짜 형식이 아닌 기준일',
      (document) => {
        at(document, 'exchangeRates', 0).asOf = '2026/09/25'
      },
      'exchangeRates.0.asOf',
    ],
    [
      '없는 날짜의 기준일',
      (document) => {
        at(document, 'exchangeRates', 0).asOf = '2026-13-45'
      },
      'exchangeRates.0.asOf',
    ],
  ])('환율 규칙을 위반하면 경로와 함께 거부한다: %s', (_label, change, path) => {
    expect(issuesOf(() => parseReferenceRelease(releaseWith(change))).map((i) => i.path)).toEqual([
      path,
    ])
  })
})
