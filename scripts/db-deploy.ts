/**
 * 배포 절차(pnpm db:deploy)다. Vercel 빌드 명령이 next build 전에 배포 절차를 실행한다. 먼저 플랫폼 설정을 해석하고,
 * PLATFORM_REQUIRED를 확인한다. 다음으로 실행 환경과 대상 호스트 이름을 출력하고, 직접 연결 주소로 접속해 Postgres 주
 * 버전을 출력한다. 마지막으로 마이그레이션을 적용하고, 적용 기록을 마이그레이션 파일과 대조한 뒤, 새로 적용한 마이그레이션
 * 파일을 출력하고, 번들 기준정보를 적재한다. 배포 스크립트는 Next.js 밖에서 tsx로 실행되므로,
 * server-only를 가져오지 않는 모듈만 사용해야 한다.
 */
import type { Pool } from 'pg'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import {
  checkAppliedMigrations,
  describeDeployFailure,
  MIGRATION_LOCK_TIMEOUT,
  newlyAppliedTags,
  planDeploy,
} from '@/infrastructure/db/deploy'
import { runDatabaseSetup } from '@/infrastructure/db/deploy-run'
import {
  APPLIED_MIGRATIONS_QUERY,
  expectedMigrations,
  migrateNodePostgres,
  toAppliedMigrations,
  type AppliedMigration,
  type AppliedMigrationRow,
} from '@/infrastructure/db/migrate'
import { createDatabase, createPool, logPoolErrors } from '@/infrastructure/db/pool'

async function appliedMigrations(pool: Pool): Promise<AppliedMigration[]> {
  const exists = await pool.query<{ name: string | null }>(
    "select to_regclass('drizzle.__drizzle_migrations')::text as name",
  )
  if (exists.rows[0]?.name === null) {
    return []
  }
  const result = await pool.query<AppliedMigrationRow>(APPLIED_MIGRATIONS_QUERY)
  return toAppliedMigrations(result.rows)
}

async function main(): Promise<void> {
  const plan = planDeploy(parsePlatformConfig(process.env), process.env, process.argv.slice(2))
  console.log(`[db:deploy] ${plan.message}`)
  if (plan.action === 'fail') {
    process.exitCode = 1
    return
  }
  if (plan.action === 'skip') {
    return
  }
  const pool = createPool({ url: plan.target.url, poolMax: 1 })
  logPoolErrors(pool, (line) => console.error(`[db:deploy] ${line}`))
  try {
    const version = await pool.query<{ version: string }>('select current_setting($1) as version', [
      'server_version_num',
    ])
    const versionNumber = Number(version.rows[0]?.version ?? '0')
    console.log(`[db:deploy] Postgres 주 버전: ${Math.floor(versionNumber / 10_000)}`)
    const expected = expectedMigrations()
    const before = await appliedMigrations(pool)
    // 연결 풀의 연결은 1개이므로, 세션에 지정한 잠금 대기 제한 시간이 마이그레이션 트랜잭션에도 적용된다.
    await pool.query(`set lock_timeout = '${MIGRATION_LOCK_TIMEOUT}'`)
    const database = createDatabase(pool)
    const seed = await runDatabaseSetup(
      database,
      () => migrateNodePostgres(database),
      async () => {
        const after = await appliedMigrations(pool)
        const applied = newlyAppliedTags(expected, before, after)
        console.log(
          applied.length === 0
            ? '[db:deploy] 새로 적용한 마이그레이션이 없다.'
            : `[db:deploy] 새로 적용한 마이그레이션: ${applied.join(', ')}`,
        )
        const problems = checkAppliedMigrations(expected, after)
        for (const problem of problems) {
          console.error(`[db:deploy] 적용 기록 대조 실패: ${problem}`)
        }
        if (problems.length > 0) {
          throw new Error('적용 기록 대조에 실패했다.')
        }
      },
    )
    console.log(`[db:deploy] 기준정보 적재: ${seed.status}`)
    console.log(
      seed.initialPointerCreated
        ? '[db:deploy] 초기 공개 포인터를 추가했다.'
        : '[db:deploy] 기존 공개 포인터를 유지했다.',
    )
    if (seed.auditAction !== null) {
      console.log(`[db:deploy] 감사 동작: ${seed.auditAction}`)
    }
  } finally {
    await pool.end()
  }
}

main().catch((error: unknown) => {
  console.error(`[db:deploy] ${describeDeployFailure(error)}`)
  process.exitCode = 1
})
