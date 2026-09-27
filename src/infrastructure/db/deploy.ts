import { ApplicationError } from '@/application/errors'
import type {
  EnvironmentVariables,
  PlatformConfigResult,
} from '@/infrastructure/config/platform-config'
import { databaseErrorLogFields } from '@/infrastructure/db/errors'
import type { AppliedMigration, ExpectedMigration } from '@/infrastructure/db/migrate'

/** 마이그레이션을 적용할 대상이다. url은 연결에만 사용하고, 출력에는 host만 사용한다. */
export interface DeployTarget {
  readonly url: string
  readonly host: string
  /** Vercel 환경(production, preview) 또는 local이다. */
  readonly environment: string
}

export type DeployPlan =
  | { readonly action: 'skip'; readonly message: string }
  | { readonly action: 'fail'; readonly message: string }
  | { readonly action: 'migrate'; readonly message: string; readonly target: DeployTarget }

const LOCAL_FLAG = '--local'

/**
 * 마이그레이션의 잠금 대기 제한 시간이다. 테이블을 바꾸는 마이그레이션이 운영 트랜잭션의 잠금을 기다리는 동안 같은
 * 테이블의 다른 질의도 대기하므로, 제한 시간을 넘으면 적용을 실패시키고, 배포를 중단한다.
 */
export const MIGRATION_LOCK_TIMEOUT = '5s'

/**
 * 배포 절차(pnpm db:deploy)의 판단 함수다. 먼저 설정 해석 결과를 확인하고, 다음으로 실행 환경을 확인한다. VERCEL_ENV가
 * 없으면(로컬), 원격 DB에 마이그레이션을 실수로 적용하지 않도록, --local 인자가 있을 때만 마이그레이션을 실행한다.
 * 마지막으로 DB 설정이 없고, database가 필수 구성 요소가 아니면, 마이그레이션을 건너뛴다. 출력 문구는 대상 호스트 이름만
 * 포함하고, 사용자 이름과 비밀번호를 포함하지 않는다.
 */
export function planDeploy(
  result: PlatformConfigResult,
  env: EnvironmentVariables,
  args: readonly string[],
): DeployPlan {
  if (!result.ok) {
    const variables = result.issues.map((issue) => issue.variable).join(', ')
    return { action: 'fail', message: `플랫폼 설정 오류로 배포를 중단한다: ${variables}` }
  }
  const vercelEnv = env.VERCEL_ENV?.trim() || null
  const local = args.includes(LOCAL_FLAG)
  if (vercelEnv === null && !local) {
    return {
      action: 'fail',
      message: `VERCEL_ENV가 없다. 로컬 DB에 마이그레이션을 적용하려면, ${LOCAL_FLAG} 인자를 지정해야 한다.`,
    }
  }
  const environment = vercelEnv ?? 'local'
  const database = result.config.database
  if (database === null) {
    return {
      action: 'skip',
      message: `DB 설정이 없으므로, 마이그레이션을 건너뛴다(environment=${environment}).`,
    }
  }
  const url = database.unpooledUrl ?? (vercelEnv === null ? database.url : null)
  if (url === null) {
    return {
      action: 'fail',
      message: `DATABASE_URL_UNPOOLED 값이 없다. 마이그레이션은 직접 연결 주소로 적용해야 한다(environment=${environment}).`,
    }
  }
  const host = new URL(url).hostname
  return {
    action: 'migrate',
    message: `마이그레이션을 적용한다(environment=${environment}, host=${host}).`,
    target: { url, host, environment },
  }
}

/**
 * 배포 절차가 실패했을 때 출력하는 문구다. 오류 메시지는 연결 주소, 사용자 이름, SQL, 질의 인자를 포함할 수 있으므로,
 * 오류 클래스 이름과 cause 연쇄의 오류 코드, 제약 이름, 테이블 이름만 포함한다.
 */
export function describeDeployFailure(error: unknown): string {
  const fields = databaseErrorLogFields(error)
  const name = error instanceof Error ? error.constructor.name : typeof error
  const code = error instanceof ApplicationError ? error.code : (fields.code ?? 'none')
  return (
    `마이그레이션 또는 기준정보 적재에 실패했다(error=${name}, code=${code}, ` +
    `constraint=${fields.constraint ?? 'none'}, table=${fields.table ?? 'none'}).`
  )
}

/**
 * 적용 기록을 마이그레이션 파일과 대조한다. drizzle-orm의 적용 함수는 마지막 적용 시각보다 늦은 파일만 적용하고, 적용한
 * 파일의 해시를 다시 비교하지 않는다. 따라서 적용 뒤 바뀐 파일, 병합 순서 때문에 건너뛴 파일, 파일이 없는 적용 기록을
 * 적용 뒤에 대조해, 문제 목록으로 반환한다.
 */
export function checkAppliedMigrations(
  expected: readonly ExpectedMigration[],
  applied: readonly AppliedMigration[],
): string[] {
  const appliedByTime = new Map(applied.map((record) => [record.createdAt, record]))
  const problems: string[] = []
  for (const migration of expected) {
    const record = appliedByTime.get(migration.when)
    if (record === undefined) {
      problems.push(`적용 기록이 없다: ${migration.tag}`)
    } else if (record.hash !== migration.hash) {
      problems.push(`적용한 내용과 파일 내용이 다르다: ${migration.tag}`)
    }
  }
  const expectedTimes = new Set(expected.map((migration) => migration.when))
  for (const record of applied) {
    if (!expectedTimes.has(record.createdAt)) {
      problems.push(`마이그레이션 파일이 없는 적용 기록이 있다(created_at=${record.createdAt})`)
    }
  }
  return problems
}

/** 적용 전 기록에 없고, 적용 뒤 기록에 있는 마이그레이션 파일의 태그를 journal 순서로 반환한다. */
export function newlyAppliedTags(
  expected: readonly ExpectedMigration[],
  before: readonly AppliedMigration[],
  after: readonly AppliedMigration[],
): string[] {
  const beforeTimes = new Set(before.map((record) => record.createdAt))
  const afterTimes = new Set(after.map((record) => record.createdAt))
  return expected
    .filter((migration) => afterTimes.has(migration.when) && !beforeTimes.has(migration.when))
    .map((migration) => migration.tag)
}
