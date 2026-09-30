/** fx 개정 1개의 응답이다(2C 6-3). rate는 1 from 통화당 to 통화 금액의 10진 문자열이다. */
export interface FxRevisionDto {
  readonly revisionId: string
  readonly from: string
  readonly to: string
  readonly rate: string
  /** 제공자의 기준일(YYYY-MM-DD)이다. */
  readonly asOf: string
  readonly provider: string
  readonly scope: 'public' | 'organization'
  /** 개정을 저장한 시각(ISO 8601)이다. */
  readonly createdAt: string
  /** 기준일이 요청일보다 7일 넘게 오래되었으면 true다. */
  readonly stale: boolean
}

/** L1 공개 환율 목록이다. 개정이 없으면 status는 no_data이고 items는 비어 있다. */
export interface PublicFxRevisionsDto {
  readonly from: string
  readonly to: string
  readonly status: 'available' | 'no_data'
  readonly items: readonly FxRevisionDto[]
}

/** L2 조직 환율이다. items는 조직 수동 기준이고, defaultRevision은 기본 정책이 가리키는 개정이다. */
export interface OrganizationFxDto {
  readonly policy: { readonly revisionId: string | null; readonly generation: number }
  readonly defaultRevision: FxRevisionDto | null
  readonly items: readonly FxRevisionDto[]
}

/** L3 결과다. 같은 값의 수동 기준이 이미 있으면 created는 false이고 기존 개정을 반환한다. */
export interface CreatedFxRevisionDto {
  readonly revision: FxRevisionDto
  readonly created: boolean
}

/** L4 결과다. */
export interface FxPolicyDto {
  readonly revisionId: string | null
  readonly generation: number
}
