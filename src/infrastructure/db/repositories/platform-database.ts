import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { PgliteDatabase } from 'drizzle-orm/pglite'

/** 운영 Postgres와 PGlite 통합 테스트에서 사용하는 공통 질의 표면이다. */
export type PlatformDatabase = NodePgDatabase | PgliteDatabase
