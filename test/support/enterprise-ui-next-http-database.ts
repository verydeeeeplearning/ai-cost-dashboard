import { readUiNextHttpRuntime } from './enterprise-ui-next-http-runtime'
/** 같은 프로세스의 번호 migration 완료 PGlite에 실제 Next route.ts를 연결한다. */
export function getDatabase() {
  const runtime = readUiNextHttpRuntime()
  runtime.databaseReads++
  return { ok: true as const, db: runtime.database }
}
