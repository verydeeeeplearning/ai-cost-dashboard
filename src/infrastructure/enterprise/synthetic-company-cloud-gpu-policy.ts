import 'server-only'
import { PlatformError } from '@/application/platform/platform-errors'
import { projectPublicGpuProfile } from '@/application/enterprise/project-public-gpu-profile'
import type {
  PublicGpuProfileCandidateDto,
  PublicGpuSelection,
} from '@/application/enterprise/dtos/public-gpu-profile'
import type { EnterprisePeriod } from '@/domain/enterprise/context'
import { awsPriceListGpuDocument } from './aws-price-list-gpu-registry'

/** 명시한 회사 설정입니다. 기존 resource fact의 시간·이름에서 offering이나 GPU 수를 추론하지 않습니다. */
export function syntheticCompanyCloudGpuCandidates(
  input: PublicGpuSelection & { period: EnterprisePeriod },
): readonly PublicGpuProfileCandidateDto[] {
  const start = new Date(input.period.start),
    end = new Date(input.period.end)
  if (
    input.dataMode !== 'demo' ||
    start.getUTCDate() !== 1 ||
    start.getUTCHours() !== 0 ||
    start.getUTCMinutes() !== 0 ||
    start.getUTCSeconds() !== 0 ||
    start.getUTCMilliseconds() !== 0 ||
    end.getTime() !== Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1)
  )
    throw new PlatformError('VALIDATION_REQUIRED', 'SYNTHETIC_GPU_PROFILE_MONTH_NOT_SUPPORTED')
  const doc = awsPriceListGpuDocument()
  return doc.configurations.map((row) => {
    const frame = {
      instanceCount: '1',
      billedHoursPerInstance: '120',
      gpusPerInstance: row.gpusPerUnit,
      billingUnit: 'instance_hour' as const,
      electricityPricing: 'not_separately_priced' as const,
    }
    const cost = projectPublicGpuProfile(frame, row.rawRate)
    return {
      id: `synthetic-company-cloud-gpu/1:${row.instanceType}`,
      title: `AWS ${row.instanceType} 합성 임대 계획`,
      hosting: 'cloud_rental' as const,
      provider: 'AWS' as const,
      instanceType: row.instanceType,
      ...frame,
      period: input.period,
      reference: {
        revisionId: doc.revisionId,
        itemId: row.itemId,
        normalizedHash: doc.normalizedHash,
        sourceLocation: doc.sourceLocation,
        rawBytesHash: doc.rawBytesHash,
        publishedAt: doc.publishedAt,
        retrievedAt: doc.retrievedAt,
      },
      available: true,
      reasonCode: null,
      cost: {
        status: 'unknown' as const,
        knownPartial: { amount: cost.subtotal.amount.toString(), currency: 'USD' },
        reasonCode: 'PROVIDER_PRICE_SUBTOTAL_ONLY',
        missingFields: ['support', 'taxes', 'networkTransfer', 'ebsStorage', 'actualCustomerPrice'],
      },
      assumptions: [
        '회사 시스템의 고정 계획: 인스턴스 1대, 인스턴스당 청구시간 120시간. 실제 사용량·처리 용량이 아닙니다.',
        '고정 공개 가격의 명시 snapshot 참고입니다. 안건 기간의 실제 고객 적용가격·재고·예약 용량은 미확인입니다.',
        'GPU 수는 구성 설명이며 instance_hour 단가에 다시 곱하지 않습니다.',
        '같은 임대 대안에 별도 전력 추정을 더하지 않습니다.',
      ],
      syntheticDependency: true as const,
    }
  })
}
