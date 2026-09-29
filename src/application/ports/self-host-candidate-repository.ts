import type { SelfHostCandidate } from '@/application/reference-data/self-host-candidate'

/** 자체 운영 후보 모델 목록을 조회한다. */
export interface SelfHostCandidateRepository {
  /** 형식이 잘못되었으면, REFERENCE_DATA_INVALID, 파일을 불러오지 못하면, REFERENCE_DATA_UNAVAILABLE 오류로 거부한다. */
  listCandidates(): Promise<readonly SelfHostCandidate[]>
}
