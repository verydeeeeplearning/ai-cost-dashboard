import { describe, expect, it } from 'vitest'
import {
  evaluateSupplyChainCapacity,
  type DeclaredSupplyChainAlternative,
  type SupplyChainCapacityBasis,
  type SupplyChainCapacityInput,
} from '@/domain/enterprise/supply-chain-capacity'

const basis: SupplyChainCapacityBasis = {
  organizationId: '11111111-1111-4111-8111-111111111111',
  dataMode: 'demo',
  serviceKey: 'support',
  period: { start: '2026-10-01T00:00:00Z', end: '2026-10-02T00:00:00Z', timeZone: 'UTC' },
  populationId: 'roots',
  cohortId: 'daily',
  configurationKey: 'recipe-a',
  definitionKey: 'joint',
  unit: 'item',
  definitionRevisionId: '66666666-6666-4666-8666-666666666666',
  definitionHash: 'f'.repeat(64),
  requirementRevisionId: '22222222-2222-4222-8222-222222222222',
  requirementHash: 'a'.repeat(64),
  resultBinding: {
    result: {
      kind: 'dataset',
      revisionId: '33333333-3333-4333-8333-333333333333',
      payloadHash: 'b'.repeat(64),
    },
    metadataHash: 'c'.repeat(64),
    targetHash: 'd'.repeat(64),
    applicability: 'direct',
  },
  modelKey: 'model-a',
  engineKey: 'engine-a',
  precisionKey: 'fp8',
  inputTokens: 1000,
  outputTokens: 100,
  concurrency: 16,
}
const evidenceRef = {
  scope: 'organization' as const,
  organizationId: basis.organizationId,
  dataMode: basis.dataMode,
  dataType: 'synthetic_fixture' as const,
  revisionId: '44444444-4444-4444-8444-444444444444',
  applicabilityRevisionId: '55555555-5555-4555-8555-555555555555',
}
const alternative = (): DeclaredSupplyChainAlternative => ({
  id: 'registered-a',
  mode: 'realtime',
  checks: (['quality', 'slo', 'capability', 'policy'] as const).map((condition) => ({
    condition,
    state: 'pass',
    basis: 'synthetic',
    reason: '고정 합성 조건을 확인했습니다.',
  })),
  capacity: {
    goodput: {
      basis,
      evidenceRef,
      quantity: '100',
      representation: 'per_replica_period',
      jointBasis: 'direct_joint',
      includedLossDimensions: ['quality_rejection', 'SLO_rejection'],
      additionalLosses: [],
    },
    physicalChipsPerReplica: 1,
    topologyEvidenceRef: evidenceRef,
    recipeFits: true,
    rentalChipBundle: 4,
    minimumCommittedChips: 0,
    minimumRentalHours: '3',
    allocatedPhysicalChips: 4,
    allocationEvidenceRef: evidenceRef,
    allocationContext: basis,
  },
  deadline: {
    basis,
    evidenceRef,
    statistic: 'p95',
    valueMs: '12000',
    coverage: 'complete_lifecycle',
  },
  technicalTail: null,
  failureDomainKeys: [],
  reserveFailureDomainKeys: [],
})
const input = (alt = alternative(), demand = '201'): SupplyChainCapacityInput => ({
  basis,
  demand,
  hours: '3',
  deadlineRequirement: { statistic: 'p95', limitMs: '12000' },
  alternatives: [alt],
})
// 공개 응답 DTO 연결 전의 도메인 반례입니다. 고정 권리와 현재 접근은 consumer가 확인합니다.
const evaluate = evaluateSupplyChainCapacity

describe('등록 유리수 용량의 정수 경계', () => {
  const exact = () => {
    const alt = alternative()
    return {
      ...alt,
      capacity: {
        ...alt.capacity!,
        rentalChipBundle: 1,
        goodput: {
          ...alt.capacity!.goodput,
          quantity: '0.333333333333',
          exactQuantity: { numerator: '1', denominator: '3' },
        },
      },
    }
  }
  it.each([
    ['1', '3'],
    ['1.000000000001', '4'],
  ])('수요 %s는 표시 반올림 전 비율로 %s개를 확보합니다', (demand, expected) => {
    expect(evaluate(input(exact(), demand)).alternatives[0]?.sizing.requiredReplicas).toBe(expected)
  })
  it.each([
    { numerator: '1', denominator: '0' },
    { numerator: '-1', denominator: '3' },
    { numerator: '2', denominator: '3' },
    { numerator: '01', denominator: '3' },
  ])('유효하지 않거나 표시 원값과 다른 유리수 %o는 거부합니다', (ratio) => {
    const alt = exact()
    expect(() =>
      evaluate(
        input(
          {
            ...alt,
            capacity: {
              ...alt.capacity,
              goodput: { ...alt.capacity.goodput, exactQuantity: ratio },
            },
          },
          '1',
        ),
      ),
    ).toThrow()
  })
  it('유리수에 미등록 추가 손실을 섞어 정확한 용량으로 처리하지 않습니다', () => {
    const alt = exact()
    expect(() =>
      evaluate(
        input(
          {
            ...alt,
            capacity: {
              ...alt.capacity,
              goodput: {
                ...alt.capacity.goodput,
                additionalLosses: [{ value: '0.9', dimensions: ['outage'] }],
              },
            },
          },
          '1',
        ),
      ),
    ).toThrow()
  })
})

describe('등록 goodput과 선언 공급안의 정수 용량', () => {
  it('등록 recipe·확보·지연 근거를 고정 manifest로 보존하고 입력 변경을 따라가지 않습니다', () => {
    const original = structuredClone(input())
    const result = evaluate(original)
    expect(result).toHaveProperty('inputManifest', original)
    expect(JSON.parse(JSON.stringify(result))).toEqual(result)
    const manifest = (result as typeof result & { inputManifest: SupplyChainCapacityInput })
      .inputManifest
    expect(manifest).not.toBe(original)
    Reflect.set(original.alternatives[0]!.capacity!, 'allocatedPhysicalChips', 99)
    expect(manifest.alternatives[0]!.capacity!.allocatedPhysicalChips).toBe(4)
  })
  it.each([
    ['201', '3', '4'],
    ['401', '5', '8'],
    ['0', '0', '4'],
  ])('E04 수요 %s의 필요 칩 %s와 확보 제안 %s를 보존합니다', (demand, required, provisioned) => {
    const alt = alternative()
    const result = evaluate(
      input({ ...alt, capacity: { ...alt.capacity!, minimumCommittedChips: 4 } }, demand),
    ).alternatives[0]!
    expect(result.sizing).toMatchObject({
      status: 'calculated',
      requiredReplicas: required,
      requiredPhysicalChips: required,
      provisionedPhysicalChips: provisioned,
      billableHours: '3',
    })
  })
  it('V04 replica 8칩의 160업무/시간은 2 replica·16칩입니다', () => {
    const alt = alternative()
    const result = evaluate({
      ...input(
        {
          ...alt,
          capacity: {
            ...alt.capacity!,
            physicalChipIds: Array.from({ length: 8 }, (_, i) => `chip-${i}`),
            physicalChipsPerReplica: null,
            rentalChipBundle: 8,
            allocatedPhysicalChips: 16,
            minimumRentalHours: '1',
            goodput: { ...alt.capacity!.goodput, representation: 'per_replica_hour' },
          },
        },
        '160',
      ),
      hours: '1',
    }).alternatives[0]!
    expect(result.sizing).toMatchObject({
      requiredReplicas: '2',
      requiredPhysicalChips: '16',
      provisionedPhysicalChips: '16',
    })
  })
  it('같은 물리 칩의 MIG 7 slice를 7개 칩으로 세지 않습니다', () => {
    const alt = alternative()
    const result = evaluate(
      input({
        ...alt,
        capacity: {
          ...alt.capacity!,
          physicalChipIds: ['chip-a', 'chip-a'],
          physicalChipsPerReplica: null,
          migSlices: Array.from({ length: 7 }, (_, i) => ({
            physicalChipId: 'chip-a',
            sliceId: `slice-${i}`,
            profileKey: '1g',
          })),
        },
      }),
    ).alternatives[0]!
    expect(result.sizing.requiredPhysicalChips).toBe('3')
    expect(result.sizing.physicalChipsPerReplica).toBe('1')
  })
  it('올림 직전 소수 경계와 replica·임대 묶음을 따로 적용합니다', () => {
    const alt = alternative()
    const result = evaluate(
      input(
        {
          ...alt,
          capacity: {
            ...alt.capacity!,
            physicalChipIds: Array.from({ length: 8 }, (_, i) => `chip-${i}`),
            rentalChipBundle: 10,
            physicalChipsPerReplica: null,
            goodput: { ...alt.capacity!.goodput, quantity: '1.999999999999' },
          },
        },
        '2',
      ),
    ).alternatives[0]!
    expect(result.sizing).toMatchObject({
      requiredReplicas: '2',
      requiredPhysicalChips: '16',
      provisionedPhysicalChips: '20',
    })
  })
  it('고정 recipe의 물리 칩 집계만으로 inventory 연결 없이 판정합니다', () => {
    const result = evaluate(input()).alternatives[0]!
    expect(result.sizing.physicalChipsPerReplica).toBe('1')
    expect(result.executionEligible).toBe(true)
  })
  it('MIG slice 수만 있는 자료는 물리 칩 수 미확인입니다', () => {
    const alt = alternative()
    const result = evaluate(
      input({
        ...alt,
        capacity: { ...alt.capacity!, physicalChipsPerReplica: null, migSliceCount: 7 },
      }),
    ).alternatives[0]!
    expect(result.sizing.status).toBe('unknown')
  })
  it.each(['marginal_only', 'unknown'] as const)(
    '공동 근거 %s는 주변 비율로 메우지 않습니다',
    (jointBasis) => {
      const alt = alternative()
      expect(
        evaluate(
          input({
            ...alt,
            capacity: { ...alt.capacity!, goodput: { ...alt.capacity!.goodput, jointBasis } },
          }),
        ).alternatives[0]!.sizing.status,
      ).toBe('unknown')
    },
  )
  it.each(['0', null])('양수 수요의 용량 %s는 unknown입니다', (quantity) => {
    const alt = alternative()
    expect(
      evaluate(
        input({
          ...alt,
          capacity: { ...alt.capacity!, goodput: { ...alt.capacity!.goodput, quantity } },
        }),
      ).alternatives[0]!.sizing.status,
    ).toBe('unknown')
  })
  it('전체 관측량을 replica와 시간으로 다시 확대하지 않습니다', () => {
    const alt = alternative()
    expect(
      evaluate(
        input({
          ...alt,
          capacity: {
            ...alt.capacity!,
            goodput: { ...alt.capacity!.goodput, representation: 'observed_total' },
          },
        }),
      ).alternatives[0]!.sizing.status,
    ).toBe('unknown')
  })
  it('등록 결과가 related 또는 metadata 미확인이면 직접 용량으로 쓰지 않습니다', () => {
    const alt = alternative()
    for (const patch of [{ applicability: 'related' as const }, { metadataHash: null }]) {
      const candidate = {
        ...alt,
        capacity: {
          ...alt.capacity!,
          goodput: {
            ...alt.capacity!.goodput,
            basis: { ...basis, resultBinding: { ...basis.resultBinding, ...patch } },
          },
        },
      }
      expect(evaluate(input(candidate)).alternatives[0]!.sizing.status).toBe('unknown')
    }
  })
  it('등록된 추가 network 손실은 한 번만 반영합니다', () => {
    const alt = alternative()
    const candidate = {
      ...alt,
      capacity: {
        ...alt.capacity!,
        goodput: {
          ...alt.capacity!.goodput,
          additionalLosses: [{ value: '0.5', dimensions: ['network' as const] }],
        },
      },
    }
    expect(evaluate(input(candidate)).alternatives[0]!.sizing.requiredReplicas).toBe('5')
  })
  it('길이·동시성·권한 scope·기간이 다른 측정을 사용하지 않습니다', () => {
    const alt = alternative()
    for (const patch of [
      { inputTokens: 2000 },
      { concurrency: 32 },
      { dataMode: 'customer' as const },
      { requirementHash: 'c'.repeat(64) },
      { period: { ...basis.period, end: '2026-10-03T00:00:00Z' } },
    ]) {
      const candidate = {
        ...alt,
        capacity: {
          ...alt.capacity!,
          goodput: { ...alt.capacity!.goodput, basis: { ...basis, ...patch } },
        },
      }
      expect(evaluate(input(candidate)).alternatives[0]!.sizing.status).toBe('unknown')
    }
  })
  it('이미 적용한 손실을 다시 곱하지 않습니다', () => {
    const alt = alternative()
    const candidate = {
      ...alt,
      capacity: {
        ...alt.capacity!,
        goodput: {
          ...alt.capacity!.goodput,
          additionalLosses: [{ value: '0.9', dimensions: ['SLO_rejection' as const] }],
        },
      },
    }
    expect(() => evaluate(input(candidate))).toThrow()
  })
  it('공개 성능이 있어도 tenant 확보량 미확인은 unknown입니다', () => {
    const alt = alternative()
    const result = evaluate(
      input({ ...alt, capacity: { ...alt.capacity!, allocatedPhysicalChips: null } }),
    ).alternatives[0]!
    expect(result.sizing.status).toBe('calculated')
    expect(result.allocation).toMatchObject({
      state: 'unknown',
      allocatedPhysicalChips: null,
      shortfallPhysicalChips: null,
    })
    expect(result.executionEligible).toBe(false)
  })
  it.each([
    {
      scope: 'public' as const,
      dataType: 'official_price' as const,
      revisionId: 'public-quota-v1',
      applicabilityRevisionId: 'public-quota-scope-v1',
    },
    { ...evidenceRef, dataType: 'user_assumption' as const },
  ])('공개 quota·가정의 숫자를 tenant 확보량으로 승격하지 않습니다', (allocationEvidenceRef) => {
    const alt = alternative()
    const result = evaluate(
      input({ ...alt, capacity: { ...alt.capacity!, allocationEvidenceRef } }),
    ).alternatives[0]!
    expect(result.allocation.state).toBe('unknown')
    expect(result.executionEligible).toBe(false)
  })
  it.each([
    { ...basis, serviceKey: 'another-service' },
    { ...basis, period: { ...basis.period, end: '2026-10-03T00:00:00Z' } },
  ])('같은 조직의 다른 업무·기간 할당은 확보 unknown입니다', (allocationContext) => {
    const alt = alternative()
    const result = evaluate(input({ ...alt, capacity: { ...alt.capacity!, allocationContext } }))
      .alternatives[0]!
    expect(result.allocation.state).toBe('unknown')
    expect(result.allocation.shortfallPhysicalChips).toBeNull()
    expect(result.executionEligible).toBe(false)
  })
  it('확인된 확보 0과 집계 맥락을 모르는 0을 구분합니다', () => {
    const alt = alternative()
    const known = evaluate(
      input({ ...alt, capacity: { ...alt.capacity!, allocatedPhysicalChips: 0 } }),
    ).alternatives[0]!
    expect(known.allocation).toMatchObject({
      state: 'fail',
      allocatedPhysicalChips: '0',
      shortfallPhysicalChips: '3',
    })
    const unknown = evaluate(
      input({
        ...alt,
        capacity: { ...alt.capacity!, allocatedPhysicalChips: 0, allocationContext: null },
      }),
    ).alternatives[0]!
    expect(unknown.allocation.state).toBe('unknown')
    expect(unknown.allocation.shortfallPhysicalChips).toBeNull()
  })
  it('실제 확보량 부족과 메모리 탑재 불가를 적격으로 선택하지 않습니다', () => {
    const alt = alternative()
    const shortage = evaluate(
      input({ ...alt, capacity: { ...alt.capacity!, allocatedPhysicalChips: 2 } }),
    ).alternatives[0]!
    expect(shortage.allocation).toMatchObject({ state: 'fail', shortfallPhysicalChips: '1' })
    expect(shortage.executionEligible).toBe(false)
    expect(
      evaluate(input({ ...alt, capacity: { ...alt.capacity!, recipeFits: false } }))
        .alternatives[0]!.eligibility,
    ).toBe('excluded')
  })
  it.each(['batch', 'flex', 'reserve', 'fallback'] as const)(
    '저렴한 %s도 종단 마감 위반이면 제외합니다',
    (mode) => {
      const alt = alternative()
      const result = evaluate(
        input({ ...alt, mode, deadline: { ...alt.deadline!, valueMs: '12001' } }),
      ).alternatives[0]!
      expect(result.deadline.state).toBe('fail')
      expect(result.executionEligible).toBe(false)
    },
  )
  it.each(['median', 'mean', 'p99', 'maximum'] as const)(
    '%s를 요구 p95로 바꾸지 않습니다',
    (statistic) => {
      const alt = alternative()
      expect(
        evaluate(input({ ...alt, deadline: { ...alt.deadline!, statistic, valueMs: '1' } }))
          .alternatives[0]!.deadline.state,
      ).toBe('unknown')
    },
  )
  it('fallback 다음 호출 1초는 첫 실패와 대기 포함 종단 p95 12초를 보증하지 않습니다', () => {
    const alt = alternative()
    const result = evaluate(
      input({
        ...alt,
        mode: 'fallback',
        deadline: { ...alt.deadline!, valueMs: '1000', coverage: 'next_attempt_only' },
      }),
    ).alternatives[0]!
    expect(result.deadline.state).toBe('unknown')
    expect(result.executionEligible).toBe(false)
  })
  it('공개 p99 parser가 있어도 실제 p99 값이 없으면 기술 SLO는 unknown입니다', () => {
    const result = evaluate(
      input({
        ...alternative(),
        technicalTail: {
          basis,
          row: { rowId: 'registered-row', rawRowHash: 'e'.repeat(64), ttftP99: null, itlP99: null },
          limits: { ttft: { value: '1', unit: 's' }, itl: { value: '100', unit: 'ms' } },
        },
      }),
    ).alternatives[0]!
    expect(result.technicalTail?.status).toBe('undetermined')
    expect(result.deadline.state).toBe('pass')
    expect(result.executionEligible).toBe(false)
  })
  it('칩이 없는 API 경로에 가짜 GPU 용량을 만들지 않습니다', () => {
    const result = evaluate(input({ ...alternative(), capacity: null })).alternatives[0]!
    expect(result.sizing.status).toBe('not_applicable')
    expect(result.allocation.state).toBe('not_applicable')
    expect(result.executionEligible).toBe(true)
  })
  it('E08 직접 종단 p95 12초는 trace 없이도 유효하며 최대 조건으로 승격하지 않습니다', () => {
    const result = evaluate(input()).alternatives[0]!
    expect(result.deadline.state).toBe('pass')
    expect(result.executionEligible).toBe(true)
    expect(
      evaluate({ ...input(), deadlineRequirement: { statistic: 'maximum', limitMs: '12000' } })
        .alternatives[0]!.deadline.state,
    ).toBe('unknown')
  })
  it('브랜드가 달라도 같은 failure domain을 독립 복구로 보장하지 않습니다', () => {
    const result = evaluate(
      input({
        ...alternative(),
        mode: 'reserve',
        failureDomainKeys: ['region-a'],
        reserveFailureDomainKeys: ['region-a'],
      }),
    ).alternatives[0]!
    expect(result.recovery).toEqual({
      independence: 'not_established',
      commonFailureDomains: ['region-a'],
    })
    expect(result).not.toHaveProperty('failureProbability')
  })
  it('0 수요에서도 minimum 약정·최소 임대 시간을 유지합니다', () => {
    const alt = alternative()
    const result = evaluate({
      ...input(
        {
          ...alt,
          capacity: {
            ...alt.capacity!,
            minimumCommittedChips: 4,
            goodput: { ...alt.capacity!.goodput, quantity: null },
          },
        },
        '0',
      ),
      hours: '1',
    }).alternatives[0]!
    expect(result.sizing).toMatchObject({
      status: 'calculated',
      requiredReplicas: '0',
      provisionedPhysicalChips: '4',
      billableHours: '3',
    })
  })
})
