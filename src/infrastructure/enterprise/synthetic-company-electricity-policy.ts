import type {
  SyntheticElectricityProfile,
  PublicElectricityCaseSelection,
} from '@/application/enterprise/dtos/public-electricity-profile'
import type { EnterprisePeriod } from '@/domain/enterprise/context'
import {
  historicalKepcoReference,
  historicalKepcoTariff,
} from './historical-kepco-public-reference'
import { PlatformError } from '@/application/platform/platform-errors'

/** 이 명시 합성 설정은 고객 설비·전력 계약을 발견하거나 추론한 결과가 아닙니다. */
export function syntheticCompanyElectricityProfile(
  input: PublicElectricityCaseSelection & {
    caseRevisionId: string
    serviceId: string
    serviceRevisionId: string
    period: EnterprisePeriod
  },
): SyntheticElectricityProfile {
  const start = new Date(input.period.start),
    end = new Date(input.period.end)
  if (
    start.getUTCDate() !== 1 ||
    start.getUTCHours() !== 0 ||
    start.getUTCMinutes() !== 0 ||
    start.getUTCSeconds() !== 0 ||
    start.getUTCMilliseconds() !== 0 ||
    end.getTime() !== Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1)
  )
    throw new PlatformError('VALIDATION_REQUIRED', 'SYNTHETIC_PROFILE_MONTH_NOT_SUPPORTED')
  const fixed = historicalKepcoReference(),
    tariff = historicalKepcoTariff()
  return {
    ...input,
    format: 'ai-cost-dashboard/synthetic-electricity-profile',
    version: 1,
    policyVersion: 'synthetic-company-electricity/1',
    syntheticDependency: true,
    billingCycle: { kind: 'synthetic_utc_calendar_month', period: input.period },
    tariffReference: {
      revisionId: fixed.revisionId,
      itemId: fixed.itemId,
      normalizedHash: fixed.normalizedHash,
    },
    adoption: {
      temporalPolicy: 'historical_snapshot_reference',
      reason:
        '합성 기업의 UTC 달력 한 달 청구주기·자체 설비 전력 시나리오에 2024-07-01 공개 참고 요금을 명시적으로 채택합니다. 현재 요금·지역 계약·실제 계량·현금 지급을 확정하지 않습니다.',
    },
    dataReferences: [
      { kind: 'public' },
      {
        kind: 'organization',
        organizationId: input.organizationId,
        dataKind: 'organization_reference',
      },
    ],
    input: {
      period: input.period,
      powerInSupplierPrice: 'excluded',
      supply: 'kepco_reference',
      syntheticDependency: true,
      profile: { ...tariff.profile, applicability: 'assumed' },
      // 전 계절의 평일·주말·공휴일 단가가 같으며 시간대 차등이 없는 고정 참고입니다.
      calendar: {
        id: 'synthetic-company-all-days-equal-rate/1',
        contentHash: fixed.normalizedHash,
        period: input.period,
        holidays: [],
      },
      energy: [
        {
          id: 'synthetic-company-it-energy/1',
          period: input.period,
          sourceRef: 'document:synthetic-company-energy:1',
          boundary: 'it',
          pue: '1.5',
          reading: { kind: 'average_kw', value: '20', basis: 'load_curve_estimate' },
          distribution: 'uniform_assumption',
        },
      ],
      basicCharges: [
        {
          id: 'synthetic-company-basic-allocation/1',
          period: input.period,
          tariffId: tariff.id,
          billingDemandKw: '100',
          contractPowerKw: '200',
          billedMonths: '1',
          allocationShare: '0.25',
          sourceRef: 'document:synthetic-company-power-contract:1',
        },
      ],
      invoicePolicy: null,
    },
  }
}
