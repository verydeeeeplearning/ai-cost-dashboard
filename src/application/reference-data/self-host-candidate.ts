import type { QualityTier } from '@/domain/value-objects/quality-tier'

/**
 * 자체 운영 후보 모델이다(D3). 공개 벤치마크의 모델 키로 측정 곡선을 찾고, 모델 목록과는 catalogModelId가 정확히
 * 같을 때만 연결한다. 이름이 비슷한 모델(예를 들어 DeepSeek-V4-Flash와 DeepSeek-V4.1-Flash)은 연결하지 않는다.
 */
export interface SelfHostCandidate {
  readonly benchmarkModelKey: string
  readonly benchmarkModelName: string
  readonly company: string
  readonly qualityTier: QualityTier
  /** 품질 등급을 정한 근거다. */
  readonly qualityBasis: string
  readonly catalogModelId?: string
}
