import 'server-only'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'

/** 로컬 시연 조회만 지문 대사를 사용하며 실제 값은 원래 드라이버로 읽습니다. */
export function createPresentationReadUnitOfWork(database: PlatformDatabase) {
  return new DrizzleEnterpriseUnitOfWork(database, undefined, undefined, { enabled: true })
}
