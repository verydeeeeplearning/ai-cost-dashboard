import type {
  EnvironmentVariables,
  PlatformConfigResult,
} from '@/infrastructure/config/platform-config'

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
 * 배포 절차(pnpm db:deploy)의 판단 함수다. 먼저 설정 해석 결과를 확인하고, 다음으로 실행 환경을 확인한다. VERCEL_ENV가
 * 없으면(로컬), 실수로 원격 DB에 적용하지 않도록 --local 인자가 있을 때만 실행한다. 마지막으로 DB 설정이 없고 필수가
 * 아니면, 건너뛴다. 출력 문구는 대상 호스트 이름만 포함하고, 사용자 이름과 비밀번호를 포함하지 않는다.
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
      message: `VERCEL_ENV가 없다. 로컬 DB에 적용하려면, ${LOCAL_FLAG} 인자를 지정한다.`,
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
      message: `DATABASE_URL_UNPOOLED 값이 없다. 마이그레이션은 직접 연결 주소로 적용한다(environment=${environment}).`,
    }
  }
  const host = new URL(url).hostname
  return {
    action: 'migrate',
    message: `마이그레이션을 적용한다(environment=${environment}, host=${host}).`,
    target: { url, host, environment },
  }
}
