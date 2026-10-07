import { PlatformError } from '@/application/platform/platform-errors'
import type {
  EnterprisePublicEvidenceReader,
  EnterprisePublicReferenceRequest,
} from '../ports/public-evidence-reader'
export type EnterprisePublicReferencePurpose =
  | 'cost_reference'
  | 'throughput_reference'
  | 'exchange_reference'
  | 'customer_quality'
  | 'provider_availability'
/** 저장한 공개 고정자료를 수동 참고로 연결하며 미확인 재배포 권리를 허용으로 바꾸지 않습니다. */
export class ReviewEnterprisePublicReference {
  constructor(private readonly reader: EnterprisePublicEvidenceReader) {}
  async execute(
    request: EnterprisePublicReferenceRequest,
    purpose: EnterprisePublicReferencePurpose,
  ) {
    if (['customer_quality', 'provider_availability'].includes(purpose))
      throw new PlatformError('VALIDATION_BLOCKED')
    const expected =
      request.kind === 'gpu_price'
        ? 'cost_reference'
        : request.kind === 'benchmark'
          ? 'throughput_reference'
          : 'exchange_reference'
    if (purpose !== expected || /^(latest|current|head)$/i.test(request.revisionId))
      throw new PlatformError('VALIDATION_FAILED')
    const reference = await this.reader.readFixed(request)
    if (reference === null) throw new PlatformError('NOT_FOUND')
    return {
      reference,
      adoption: 'manual_reference_only' as const,
      publicationAllowed: false as const,
      reason: '공개 참고 자료입니다. 신규 발행에는 현재 이용권과 대상 적용 검토가 필요합니다.',
    }
  }
}
