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
