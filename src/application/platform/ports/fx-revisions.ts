import type { ReferenceScope } from '@/domain/platform/catalog/price-revision'

/** 환율 개정의 제공자다. ECB는 공개 수집 자료이고, organization은 조직이 입력한 수동 기준이다(2C 6-3). */
export type FxProvider = 'ECB' | 'organization'

/**
 * fx 개정의 원문이다. 1 from 통화에 해당하는 to 통화 금액(rate)과 제공자의 기준일(asOf)이다. from, to, rate는 발행
 * 검증(conversionRates)이 읽는 기존 형식과 같다.
 */
export interface FxRevisionPayload {
  readonly from: string
  readonly to: string
  readonly rate: string
  readonly asOf: string
  readonly provider: FxProvider
}

/** 개정을 만든 주체다. 수동 수집은 사용자이고, 예약 수집은 catalog_cron이다. */
export type FxRevisionCreator =
  | { readonly kind: 'user'; readonly userId: string }
  | { readonly kind: 'system'; readonly source: 'catalog_cron' }

export interface NewFxRevision {
  readonly id: string
  readonly scope: ReferenceScope
  readonly logicalKey: string
  readonly payload: FxRevisionPayload
  /** 원문(payload)의 내용 해시다. 같은 범위·논리 키·내용 해시의 개정은 1개만 저장한다. */
  readonly contentHash: string
  readonly evidenceIds: readonly string[]
  readonly createdBy: FxRevisionCreator
  readonly createdAt: Date
}

/**
 * 검증한 참고 fx 개정을 저장한다(UC28). 개정은 가격 발행과 달리 현재 포인터를 바꾸지 않으며, 저장한 개정은 수정하거나
 * 삭제하지 않는다.
 */
export interface FxRevisionStore {
  /** 같은 범위·논리 키·내용의 개정이 없는 항목만 원문 근거 연결과 함께 저장하고, 새로 저장한 개수를 반환한다. */
  addVerified(revisions: readonly NewFxRevision[]): Promise<number>
}

/** 저장한 fx 개정 1개다(2C 6-3). */
export interface FxRevisionRecord {
  readonly revisionId: string
  readonly scope: ReferenceScope
  readonly from: string
  readonly to: string
  readonly rate: string
  readonly asOf: string
  readonly provider: string
  readonly createdAt: Date
}

/** fx 개정 목록의 조건이다. organizationId가 있으면 공개 개정과 그 조직의 개정을 함께 반환한다. */
export interface FxRevisionQuery {
  readonly organizationId: string | null
  readonly from: string
  readonly to: string
  /** 이 날짜(YYYY-MM-DD) 이전의 기준일만 반환한다. */
  readonly asOfUntil?: string
  readonly limit: number
}

/** fx 개정의 조회를 포함한 저장소다. 목록은 기준일, 저장 시각의 역순이다. */
export interface FxRevisionRepository extends FxRevisionStore {
  list(query: FxRevisionQuery): Promise<readonly FxRevisionRecord[]>
  /** 없거나 fx가 아니거나 UUID가 아닌 ID는 null이다. 범위 권한은 호출하는 유스케이스가 확인한다. */
  find(revisionId: string): Promise<FxRevisionRecord | null>
  /** 같은 범위·논리 키·내용 해시의 개정이다. 없으면 null이다. */
  findByContent(
    scope: ReferenceScope,
    logicalKey: string,
    contentHash: string,
  ): Promise<FxRevisionRecord | null>
}

/** 조직의 기본 환율 정책이다. 정책을 바꾼 적이 없으면 revisionId는 null이고 generation은 0이다. */
export interface FxPolicy {
  readonly revisionId: string | null
  readonly generation: number
}

export type FxPolicyReplaceResult =
  | { readonly ok: true; readonly generation: number }
  | { readonly ok: false; readonly currentRevisionId: string | null }

/**
 * 조직의 기본 환율 포인터다(2C 6-3). 새 입력의 기본값만 정하며, 저장한 입력과 승인에는 적용하지 않는다. DB는 공개 개정 또는
 * 같은 조직의 fx 개정만 저장한다.
 */
export interface FxPolicyStore {
  get(organizationId: string): Promise<FxPolicy>
  /** 현재 기본 환율이 expectedRevisionId와 같을 때만 바꾸고 generation을 1 올린다. 다르면 현재 값을 반환한다. */
  replace(
    organizationId: string,
    expectedRevisionId: string | null,
    revisionId: string | null,
    updatedBy: string,
    now: Date,
  ): Promise<FxPolicyReplaceResult>
}
