import { describe, expect, it } from 'vitest'
import {
  evaluateSupplyChainFollowup,
  projectUnobservedSupplyChainFollowup,
  type SupplyChainFollowupInput,
  type SupplyChainFollowupProvidedCosts,
} from '@/domain/enterprise/supply-chain-followup'
import type {
  RegisteredWorkloadResultPacket,
  WorkloadResultBinding,
} from '@/domain/enterprise/workload-result-binding'
import { decisionFollowupFixture, followupId } from '../../../support/decision-followup-fixture'
import { operatingRecordFixture } from '../../../support/enterprise-operations-fixtures'

type FixtureInput = {
  -readonly [K in keyof SupplyChainFollowupInput]: SupplyChainFollowupInput[K]
} & {
  followup: ReturnType<typeof decisionFollowupFixture>
  expected: {
    result: RegisteredWorkloadResultPacket | null
    providedCosts: SupplyChainFollowupProvidedCosts | null
  }
}
function fixture(): FixtureInput {
  const followup = decisionFollowupFixture()
  followup.originalPlan.period = followup.basis.period
  followup.originalPlan.cost = { ...followup.basis, amount: '1000', complete: true }
  followup.execution.coverage.appliedCount = '100'
  followup.execution.observation = { ...followup.execution.observation, outcome: 'applied' }
  const target = {
    configurationKey: 'registered/api/v1',
    configurationHash: 'a'.repeat(64),
    packRevisionId: 'pack/1',
    packHash: 'b'.repeat(64),
    cohortId: followup.basis.cohortId,
    split: 'test',
    holdout: true,
  }
  const binding: WorkloadResultBinding = {
    ...followup.scope,
    format: 'workload-result-binding',
    version: 1,
    serviceId: followup.basis.serviceId,
    period: followup.basis.period,
    populationId: followup.basis.populationId,
    unit: 'item',
    definitionRevisionId: followup.basis.definitionRevisionIds[0]!,
    definitionHash: 'c'.repeat(64),
    requirementRevisionId: followupId(70),
    requirementHash: 'd'.repeat(64),
    result: { kind: 'dataset', revisionId: followupId(71), payloadHash: 'e'.repeat(64) },
    sourceRevisionId: followupId(72),
    sourceContext: { scope: 'organization', ...followup.scope },
    sourceHash: 'f'.repeat(64),
    target,
    targetHash: '1'.repeat(64),
    metadataHash: '2'.repeat(64),
    rightsRevisionId: followupId(73),
    rightsHash: '3'.repeat(64),
    sourceStateRevisionId: followupId(74),
    checkedAt: '2026-11-01T00:00:00Z',
    applicability: 'direct',
    reasonCodes: [],
  }
  const packet: RegisteredWorkloadResultPacket = {
    binding,
    applicability: 'direct',
    quality: {
      status: 'calculated',
      value: '0.5',
      metric: 'joint_quality_slo_pass_rate',
      scope: 'measured_subset',
      confidence: 'assumed',
    },
    metadata: {
      ...target,
      format: 'registered-workload-result-metadata',
      version: 1,
      sourceHash: binding.sourceHash,
      sampleMethod: 'full_population',
      sampleCount: '2',
      missingCount: '0',
      languages: ['ko'],
      capabilities: [],
      contextTokens: null,
      maximumE2eMs: '1000',
      qualityScoreThreshold: '0.9',
      basis: 'synthetic',
    },
    counts: { evaluated: '2', jointPassed: '1', missing: '0' },
    checks: [],
    missingConditions: [],
    reasonCodes: [],
    provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
  }
  const providedCosts: SupplyChainFollowupProvidedCosts = {
    context: {
      ...followup.scope,
      serviceKey: followup.basis.serviceId,
      period: binding.period,
      populationId: binding.populationId,
      cohortId: target.cohortId,
      configurationKey: target.configurationKey,
      definitionKey: binding.definitionRevisionId,
      unit: binding.unit,
    },
    costScope: 'provided_records_and_declared_components',
    currency: 'KRW',
    costBasis: 'period_cost',
    valueStatus: 'calculated',
    knownSubtotal: '10',
    totalCost: '10',
    nativeSubtotals: [{ currency: 'KRW', amount: '10' }],
    jointAccepted: '1',
    unitCost: '10',
    denominatorReason: null,
    reasons: [],
    reconciliationDelta: null,
    attribution: 'partial',
    evidenceKind: 'synthetic',
    syntheticDependency: true,
    sourceRefs: [
      {
        sourceId: 'fixed-invoice',
        sourceRecordKey: 'invoice',
        sourceRevision: '1',
        payloadHash: '4'.repeat(64),
      },
    ],
    requiresCurrentAccessCheck: true,
  }
  return structuredClone({
    followup,
    expected: {
      result: structuredClone(packet),
      providedCosts: { ...providedCosts, totalCost: '12', unitCost: '12', knownSubtotal: '12' },
    },
    actualResult: packet,
    actualProvidedCosts: providedCosts,
    appliedConfiguration: {
      observationRevisionId: followup.execution.observation.id,
      observationHash: followup.execution.observation.payloadHash,
      configurationKey: target.configurationKey,
      configurationHash: target.configurationHash,
      evidenceRevisionId: followupId(75),
      evidenceHash: '5'.repeat(64),
    },
    billing: { closed: true, allPaidAttemptsConfirmed: true, observedAt: '2026-11-01T00:00:00Z' },
    cash: {
      expected: {
        ...followup.basis,
        recognitionBasis: 'cash',
        scopeKey: 'future-cash',
        amount: '100',
        complete: true,
      },
      actuals: [
        {
          ...followup.basis,
          recognitionBasis: 'cash',
          scopeKey: 'future-cash',
          amount: '80',
          complete: true,
          representation: 'invoiced_cost',
          economicEventId: 'paid-1',
        },
      ],
    },
  })
}

describe('공급망 고정 예상과 실제 적용의 동등 관측', () => {
  it('등록 재배치의 단계와 확보 시간을 전달하되 기간 원가·현금과 합산하지 않습니다', () => {
    const f = fixture()
    const raw = operatingRecordFixture()
    const operating = {
      ...raw,
      ...f.followup.scope,
      serviceId: f.followup.basis.serviceId,
      laborDatasetRevisionId: f.followup.actualLabor.dataset.id,
      model: {
        ...raw.model,
        scope: f.followup.scope,
        period: f.followup.basis.period,
        populationId: f.followup.basis.populationId,
        steps: [
          {
            ...raw.model.steps[0]!,
            roleId: 'reviewer',
            humanMinutesPerItem: '0.9',
            retryPolicyId: null,
          },
        ],
        retryPolicies: [],
        capacities: [
          {
            id: 'capacity',
            capacitySourceId: 'released-review',
            roleId: 'reviewer',
            availableMinutes: '120',
          },
        ],
        assignments: [{ stepId: 'review', capacityId: 'capacity', minutes: '90' }],
      },
      assisted: {
        ...raw.assisted,
        scope: f.followup.scope,
        demand: {
          value: '100',
          unit: 'item' as const,
          period: f.followup.basis.period,
          populationId: f.followup.basis.populationId,
        },
        baselineMinutesPerItem: '1.2',
        reviewMinutesPerItem: '0.9',
        acceptedAdjustmentMinutesPerItem: '0',
        fallbackMinutesPerItem: '1.2',
        acceptedFraction: '1',
        retryPolicy: { id: 'none', maxAdditionalAttempts: 0, retryFraction: '0' },
        operationsMinutes: '0',
      },
    }
    const input: SupplyChainFollowupInput = {
      ...f,
      followup: {
        ...f.followup,
        redeployment: {
          operating,
          plan: {
            ...f.followup.scope,
            id: followupId(720),
            entityId: followupId(721),
            revisionNo: 1,
            parentRevisionId: null,
            schemaVersion: 1,
            payloadHash: 'a'.repeat(64),
            createdAt: operating.createdAt,
            createdBy: operating.createdBy,
            serviceId: operating.serviceId,
            serviceRevisionId: operating.serviceRevisionId,
            name: '고정 재배치 계획',
            evidenceRefs: [],
            kind: 'redeployment_plan',
            operatingRevisionId: operating.id,
            plan: {
              scope: f.followup.scope,
              period: f.followup.basis.period,
              sources: [
                {
                  capacitySourceId: 'released-review',
                  roleId: 'reviewer',
                  availableMinutes: '30',
                  evidenceState: 'observed',
                },
              ],
              events: [
                {
                  id: 'planned',
                  capacitySourceId: 'released-review',
                  targetServiceId: f.followup.basis.serviceId,
                  roleId: 'reviewer',
                  minutes: '20',
                  stage: 'planned',
                  previousEventId: null,
                  evidenceRevisionId: null,
                },
              ],
            },
            eventBindings: [
              {
                eventId: 'planned',
                targetServiceRevisionId: operating.serviceRevisionId,
                evidenceRef: null,
                execution: null,
                laborDatasetRevisionId: null,
                claimBasis: 'planned',
              },
            ],
          },
        },
      },
    }
    const before = JSON.stringify(input)
    expect(evaluateSupplyChainFollowup(input)).toMatchObject({
      redeployment: {
        status: 'calculated',
        availableMinutes: '30',
        stageMinutes: { planned: '20', assignment_confirmed: '0', executed: '0', observed: '0' },
        syntheticDependency: true,
      },
      labor: { status: 'calculated', saved: '30', cashSaving: null },
      periodCost: { actual: '10', unit: 'KRW' },
      cash: { actual: '80', unit: 'KRW' },
      claimEligibility: { causalEffect: false, realizedSavings: false, financeConfirmed: false },
    })
    expect(JSON.stringify(input)).toBe(before)
  })
  it('재배치 등록이 없으면 시간을 0으로 채우지 않고 명시 미확인으로 전달합니다', () => {
    expect(evaluateSupplyChainFollowup(fixture())).toMatchObject({
      redeployment: { status: 'unknown', reasonCode: 'REDEPLOYMENT_PLAN_UNPINNED' },
      cash: { status: 'calculated', actual: '80' },
    })
  })
  it('관측 미등록 fallback은 원 예상값을 보존하고 재배치·현금·매출을 만들지 않습니다', () => {
    const f = fixture()
    expect(projectUnobservedSupplyChainFollowup(f.expected, true)).toMatchObject({
      expected: f.expected,
      labor: { status: 'unknown', reasonCode: 'APPLICATION_OBSERVATION_MISSING' },
      redeployment: { status: 'unknown', reasonCode: 'APPLICATION_OBSERVATION_MISSING' },
      cash: { status: 'unknown', reasonCode: 'APPLICATION_OBSERVATION_MISSING' },
      claimEligibility: { causalEffect: false, realizedSavings: false, financeConfirmed: false },
    })
  })
  it.each([
    ['currentLaborRestrictions', 'ACTUAL_LABOR_REPLACED'],
    ['applicationRestrictions', 'APPLICATION_COVERAGE_UNFIXED'],
  ] as const)(
    '%s 제한은 재배치에도 적용하고 현금·매출로 역산하지 않습니다',
    (field, reasonCode) => {
      expect(evaluateSupplyChainFollowup({ ...fixture(), [field]: [reasonCode] })).toMatchObject({
        labor: { status: 'unknown', reasonCode },
        redeployment: { status: 'unknown', reasonCode },
        claimEligibility: { causalEffect: false, realizedSavings: false, financeConfirmed: false },
      })
    },
  )
  it('trace attribution이 partial이어도 확인된 전체 유료 시도와 direct joint는 원가를 계산합니다', () => {
    const result = evaluateSupplyChainFollowup(fixture())
    expect(result).toMatchObject({
      periodCost: { status: 'calculated', expected: '12', actual: '10', delta: '-2', unit: 'KRW' },
      unitCost: { status: 'calculated', actual: '10', delta: '-2', unit: 'KRW/item' },
      directJoint: { status: 'calculated', actual: '1', unit: 'item' },
      labor: { status: 'calculated', saved: '30', cashSaving: null },
      cash: { status: 'calculated', expected: '100', actual: '80', delta: '-20' },
      requiresCurrentAccessCheck: true,
      claimEligibility: { causalEffect: false, realizedSavings: false, financeConfirmed: false },
    })
    expect(result.actualSourceRefs).toEqual(fixture().actualProvidedCosts!.sourceRefs)
  })
  it.each([
    ['closed', false, 'BILLING_OPEN'],
    ['closed', null, 'BILLING_CLOSURE_UNKNOWN'],
    ['allPaidAttemptsConfirmed', false, 'PAID_ATTEMPTS_INCOMPLETE'],
    ['allPaidAttemptsConfirmed', null, 'PAID_ATTEMPTS_UNKNOWN'],
  ] as const)(
    '%s=%s를 실제 비용 0으로 채우지 않고 공수·joint는 별도로 남깁니다',
    (key, value, reasonCode) => {
      const f = fixture()
      f.billing = { ...f.billing, [key]: value }
      expect(evaluateSupplyChainFollowup(f)).toMatchObject({
        periodCost: { status: 'unknown', reasonCode },
        unitCost: { status: 'unknown' },
        directJoint: { status: 'calculated', actual: '1' },
        labor: { status: 'calculated' },
      })
    },
  )
  it('기간 종료 전 관측 청구와 관측 시각 누락을 분리합니다', () => {
    const f = fixture()
    f.billing = { ...f.billing, observedAt: f.followup.basis.period.start }
    expect(evaluateSupplyChainFollowup(f).periodCost).toMatchObject({
      status: 'unknown',
      reasonCode: 'BILLING_OBSERVATION_INCOMPLETE',
    })
    f.billing = { ...f.billing, observedAt: null }
    expect(evaluateSupplyChainFollowup(f).periodCost).toMatchObject({
      status: 'unknown',
      reasonCode: 'BILLING_OBSERVATION_UNKNOWN',
    })
  })
  it('승인이나 일반 observed 기록은 적용 증거를 대신하지 않습니다', () => {
    const f = fixture()
    f.followup.execution.observation = { ...f.followup.execution.observation, outcome: 'observed' }
    expect(evaluateSupplyChainFollowup(f).periodCost).toMatchObject({
      status: 'unknown',
      reasonCode: 'EXECUTION_NOT_APPLIED',
    })
  })
  it('등록 구성 적용 pin이 없거나 다른 관측 개정이면 비교를 막습니다', () => {
    const f = fixture()
    f.appliedConfiguration = null
    expect(evaluateSupplyChainFollowup(f).periodCost).toMatchObject({
      status: 'unknown',
      reasonCode: 'APPLIED_CONFIGURATION_UNFIXED',
    })
    const other = fixture()
    other.appliedConfiguration = { ...other.appliedConfiguration!, observationHash: '9'.repeat(64) }
    expect(evaluateSupplyChainFollowup(other).periodCost).toMatchObject({
      status: 'unknown',
      reasonCode: 'APPLIED_CONFIGURATION_MISMATCH',
    })
  })
  it.each(['configurationHash', 'cohortId'] as const)(
    '다른 %s의 direct 결과는 같은 관측이 아닙니다',
    (key) => {
      const f = fixture()
      f.actualResult = {
        ...f.actualResult!,
        binding: {
          ...f.actualResult!.binding!,
          target: {
            ...f.actualResult!.binding!.target,
            [key]: key === 'configurationHash' ? '8'.repeat(64) : 'other',
          },
        },
      }
      expect(evaluateSupplyChainFollowup(f).periodCost).toMatchObject({
        status: 'unknown',
        reasonCode: 'RESULT_BINDING_MISMATCH',
      })
    },
  )
  it('다른 조직·모드의 binding을 조용히 섞지 않습니다', () => {
    const f = fixture()
    f.actualResult = {
      ...f.actualResult!,
      binding: {
        ...f.actualResult!.binding!,
        dataMode: 'customer',
        sourceContext: { scope: 'organization', ...f.followup.scope, dataMode: 'customer' },
      },
    }
    expect(() => evaluateSupplyChainFollowup(f)).toThrow()
  })
  it('부분 적용은 고정 전체 예상에 확대하지 않고 명시 관측 공수만 남깁니다', () => {
    const f = fixture()
    f.followup.execution.coverage!.appliedCount = '60'
    f.followup.execution.observation = { ...f.followup.execution.observation, outcome: 'partial' }
    expect(evaluateSupplyChainFollowup(f)).toMatchObject({
      periodCost: { status: 'unknown', reasonCode: 'PARTIAL_APPLICATION' },
      labor: { status: 'calculated', saved: '30' },
      actualCounts: { evaluated: '2', jointPassed: '1' },
    })
  })
  it('sampled·누락 집계는 전체 joint 단위원가가 아니지만 확인된 총비용은 보존합니다', () => {
    const f = fixture()
    f.actualResult = {
      ...f.actualResult!,
      metadata: { ...f.actualResult!.metadata!, sampleMethod: 'sampled' },
      counts: { evaluated: '2', jointPassed: '1', missing: '1' },
    }
    expect(evaluateSupplyChainFollowup(f)).toMatchObject({
      periodCost: { status: 'calculated', actual: '10' },
      unitCost: { status: 'unknown', reasonCode: 'DIRECT_JOINT_COVERAGE_INCOMPLETE' },
      directJoint: { status: 'unknown' },
      actualCounts: { missing: '1' },
    })
  })
  it('실제 joint 0은 보존하고 분모만 미확인으로 둡니다', () => {
    const f = fixture()
    f.actualResult = {
      ...f.actualResult!,
      counts: { evaluated: '2', jointPassed: '0', missing: '0' },
    }
    f.actualProvidedCosts = {
      ...f.actualProvidedCosts!,
      jointAccepted: '0',
      unitCost: null,
      denominatorReason: 'ZERO_ACCEPTED_DENOMINATOR',
    }
    expect(evaluateSupplyChainFollowup(f)).toMatchObject({
      periodCost: { status: 'calculated' },
      directJoint: { status: 'calculated', actual: '0' },
      unitCost: { status: 'unknown', reasonCode: 'ZERO_ACCEPTED_DENOMINATOR' },
    })
  })
  it('미선언 합격률 목표·endpoint 정책은 확인된 직접 joint 관측 수를 지우지 않습니다', () => {
    const f = fixture()
    f.actualResult = {
      ...f.actualResult!,
      missingConditions: [
        'ENDPOINT_POLICY_NOT_CHECKED',
        'QUALITY_PASS_RATE_CRITERION_UNDECLARED',
        'SLO_PASS_RATE_CRITERION_UNDECLARED',
      ],
    }
    expect(evaluateSupplyChainFollowup(f)).toMatchObject({
      directJoint: { status: 'calculated', actual: '1' },
      unitCost: { status: 'calculated', actual: '10' },
    })
  })
  it('집계 청구와 별도 등록한 동일 cohort direct joint도 trace 없이 단위원가를 대사합니다', () => {
    const f = fixture()
    f.expected.providedCosts = {
      ...f.expected.providedCosts!,
      jointAccepted: null,
      unitCost: null,
      denominatorReason: 'OUTCOME_SCOPE_UNCONFIRMED',
    }
    f.actualProvidedCosts = {
      ...f.actualProvidedCosts!,
      jointAccepted: null,
      unitCost: null,
      denominatorReason: 'OUTCOME_SCOPE_UNCONFIRMED',
    }
    const result = evaluateSupplyChainFollowup(f)
    expect(result.unitCost).toMatchObject({
      status: 'calculated',
      expected: '12',
      actual: '10',
      delta: '-2',
    })
    expect(result.expected.providedCosts?.unitCost).toBeNull()
  })
  it('비용 packet의 다른 구성과 다른 직접 joint 분모를 채택하지 않습니다', () => {
    const f = fixture()
    f.actualProvidedCosts = {
      ...f.actualProvidedCosts!,
      context: { ...f.actualProvidedCosts!.context, configurationKey: 'other' },
    }
    expect(evaluateSupplyChainFollowup(f).periodCost).toMatchObject({
      status: 'unknown',
      reasonCode: 'PROVIDED_COST_SCOPE_MISMATCH',
    })
    const other = fixture()
    other.actualProvidedCosts = { ...other.actualProvidedCosts!, jointAccepted: '2' }
    expect(evaluateSupplyChainFollowup(other).unitCost).toMatchObject({
      status: 'unknown',
      reasonCode: 'DIRECT_JOINT_DENOMINATOR_MISMATCH',
    })
  })
  it('기간 원가를 현금 입력으로 전달해도 현금 절감으로 표시하지 않습니다', () => {
    const f = fixture()
    f.cash = { ...f.cash!, expected: { ...f.cash!.expected, recognitionBasis: 'period_cost' } }
    expect(evaluateSupplyChainFollowup(f).cash).toMatchObject({
      status: 'unknown',
      reasonCode: 'CASH_BASIS_REQUIRED',
    })
  })
  it('정정 입력과 원값을 분리하고 원본 expected를 참조로 유지하지 않습니다', () => {
    const f = fixture()
    const result = evaluateSupplyChainFollowup(f)
    Object.assign(f.expected.result!, {
      counts: { evaluated: '2', jointPassed: '0', missing: '0' },
    })
    expect(result.expected.result!.counts!.jointPassed).toBe('1')
    const correction = fixture()
    correction.followup.execution.observation = {
      ...correction.followup.execution.observation,
      correctsObservationRevisionId: followupId(99),
    }
    correction.actualProvidedCosts = {
      ...correction.actualProvidedCosts!,
      totalCost: '8',
      unitCost: '8',
      sourceRefs: [{ ...correction.actualProvidedCosts!.sourceRefs[0]!, sourceRevision: '2' }],
    }
    expect(evaluateSupplyChainFollowup(correction).periodCost).toMatchObject({
      expected: '12',
      actual: '8',
    })
    expect(result.periodCost).toMatchObject({ actual: '10' })
  })
})
