/**
 * 배포 절차(pnpm db:deploy)다. Vercel 빌드 명령이 next build 전에 실행한다. 순서는 다음과 같다. 먼저 플랫폼 설정을
 * 해석하고, PLATFORM_REQUIRED를 확인한다. 다음으로 실행 환경과 대상 호스트 이름을 출력하고, 직접 연결 주소로
 * 마이그레이션을 적용한다. 마지막으로 Postgres 주 버전과 새로 적용한 마이그레이션 파일을 출력한다. 번들 기준정보의
 * 적재는 2B 단계 2에서 추가한다. 이 스크립트는 server-only를 가져오지 않는 모듈만 사용한다.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Pool } from 'pg'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { planDeploy } from '@/infrastructure/db/deploy'
import { defaultMigrationsFolder, migrateNodePostgres } from '@/infrastructure/db/migrate'
import { createDatabase, createPool } from '@/infrastructure/db/pool'

interface JournalEntry {
  readonly tag: string
}

async function appliedCount(pool: Pool): Promise<number> {
  const exists = await pool.query<{ name: string | null }>(
    "select to_regclass('drizzle.__drizzle_migrations')::text as name",
  )
  if (exists.rows[0]?.name === null) {
    return 0
  }
  const result = await pool.query<{ count: number }>(
    'select count(*)::int as count from drizzle.__drizzle_migrations',
  )
  return result.rows[0]?.count ?? 0
}

function journalTags(): string[] {
  const journal = JSON.parse(
    readFileSync(join(defaultMigrationsFolder(), 'meta', '_journal.json'), 'utf8'),
  ) as { entries: JournalEntry[] }
  return journal.entries.map((entry) => entry.tag)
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
  try {
    const version = await pool.query<{ version: string }>('select current_setting($1) as version', [
      'server_version_num',
    ])
    const versionNumber = Number(version.rows[0]?.version ?? '0')
    console.log(`[db:deploy] Postgres 주 버전: ${Math.floor(versionNumber / 10_000)}`)
    const before = await appliedCount(pool)
    await migrateNodePostgres(createDatabase(pool))
    const after = await appliedCount(pool)
    const applied = journalTags().slice(before, after)
    console.log(
      applied.length === 0
        ? '[db:deploy] 새로 적용한 마이그레이션이 없다.'
        : `[db:deploy] 새로 적용한 마이그레이션: ${applied.join(', ')}`,
    )
  } finally {
    await pool.end()
  }
}

main().catch((error: unknown) => {
  // 오류 메시지는 연결 주소를 포함할 수 있으므로, 오류 이름과 코드만 출력한다.
  const record = error as { name?: unknown; code?: unknown }
  console.error(
    `[db:deploy] 마이그레이션 적용에 실패했다(name=${String(record.name)}, code=${String(record.code)}).`,
  )
  process.exitCode = 1
})
