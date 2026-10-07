/** 기본 환율 포인터를 읽지 않고 선택한 불변 개정의 원문을 대사한다. */
export interface FixedTcaFxReference {
  readonly revisionId: string
  readonly scope: 'public' | 'organization'
  readonly organizationId: string | null
  readonly contentHash: string
  readonly createdAt: string
  readonly from: string
  readonly to: string
  readonly rate: string
  readonly asOf: string
  readonly provider: 'ECB' | 'organization'
}
