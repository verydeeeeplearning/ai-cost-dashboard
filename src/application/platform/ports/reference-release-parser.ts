/** DB에 기록할 릴리스 열이다. 파서는 2A 기준정보의 구조와 교차 항목 규칙을 검증한다. */
export interface ParsedReferenceRelease {
  readonly releaseId: string
  readonly title: string
  readonly currency: string
  readonly priceAsOf: string
  readonly verification: 'unverified' | 'verified'
}

/** 번들 JSON을 검증하는 포트다. 검증에 실패하면, REFERENCE_DATA_INVALID 오류를 발생시킨다. */
export interface ReferenceReleaseParser {
  parseRelease(raw: unknown): ParsedReferenceRelease
  parseCatalog(releaseId: string, raw: unknown, releaseDocument: unknown): Promise<void>
}
