import type { IngestionTransactionalPorts } from './unit-of-work'
import type { CatalogSourceRecord } from './ingestion'

/** 서버가 검증한 단일 고정 source만 등록합니다. 기존 중지·설정은 변경하지 않습니다. */
export interface FixedPublicFxTransactionalPorts extends IngestionTransactionalPorts {
  readonly fixedPublicFxSource: { ensure(): Promise<CatalogSourceRecord> }
}
