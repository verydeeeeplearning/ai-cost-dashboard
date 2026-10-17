import { existsSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve } from 'node:path'

/** 실행 runner는 작업 workspace를 cwd로 사용합니다. 환경 값은 그 하위만 허용합니다. */
function withinWorkspace(value: string): string {
  const workspace = resolve(process.cwd()),
    target = resolve(workspace, value)
  const inside = (base: string, candidate: string) => {
    const path = relative(base, candidate)
    return (
      path !== '' &&
      path !== '..' &&
      !path.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) &&
      !isAbsolute(path)
    )
  }
  if (!inside(workspace, target)) throw new Error('UI 시험 출력 경로는 workspace 하위여야 합니다.')
  let ancestor = target
  while (!existsSync(ancestor)) ancestor = dirname(ancestor)
  const realWorkspace = realpathSync(workspace),
    realAncestor = realpathSync(ancestor)
  if (realAncestor !== realWorkspace && !inside(realWorkspace, realAncestor))
    throw new Error('UI 시험 출력 경로가 workspace 밖으로 연결됩니다.')
  return target
}

export function enterpriseUiPort(defaultPort: number): number {
  const value = process.env.ENTERPRISE_UI_SERVER_PORT
  const port = value === undefined ? defaultPort : /^\d+$/.test(value) ? Number(value) : NaN
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error('합성 UI 시험 포트 범위가 유효하지 않습니다.')
  if (process.env.ENTERPRISE_UI_RUN_ROOT !== undefined) {
    withinWorkspace(process.env.ENTERPRISE_UI_RUN_ROOT)
    if ([3192, 3193].includes(port))
      throw new Error('새 UI 실행은 사용자 보존 포트 3192·3193을 사용할 수 없습니다.')
  }
  return port
}
/** 관리된 stage의 hostname은 모든 config/helper가 계승합니다. 미설정 실행의 명시 host는 유지합니다. */
export function enterpriseUiHostname(fallback?: string): 'localhost' | '127.0.0.1' {
  const configured = process.env.ENTERPRISE_UI_SERVER_HOSTNAME
  const expected = process.env.ENTERPRISE_UI_NEXT_HTTP === 'true' ? 'localhost' : '127.0.0.1'
  if (fallback !== undefined && fallback !== 'localhost' && fallback !== '127.0.0.1')
    throw new Error('합성 UI 시험 hostname은 승인된 loopback만 허용합니다.')
  if (configured !== undefined && configured !== 'localhost' && configured !== '127.0.0.1')
    throw new Error('합성 UI 시험 hostname은 승인된 loopback만 허용합니다.')
  if (
    (configured !== undefined || process.env.TSC_FIXTURE_STAGE !== undefined) &&
    configured !== expected
  )
    throw new Error('합성 UI stage와 hostname 계약이 다릅니다.')
  return configured ?? fallback ?? expected
}
export const enterpriseUiOrigin = (defaultPort: number, hostname?: string) =>
  `http://${enterpriseUiHostname(hostname)}:${enterpriseUiPort(defaultPort)}`

/** 기본 상대 분류를 새 실행 root 아래에 유지합니다. env가 없으면 기존 경로를 반환합니다. */
export function enterpriseUiArtifactPath(
  defaultPath: string,
  classificationPath = defaultPath,
): string {
  const configured = process.env.ENTERPRISE_UI_RUN_ROOT
  if (configured === undefined) return defaultPath
  const runRoot = withinWorkspace(configured)
  if (isAbsolute(defaultPath)) {
    const existing = withinWorkspace(defaultPath),
      suffix = relative(runRoot, existing)
    if (
      suffix === '' ||
      (suffix !== '..' &&
        !suffix.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) &&
        !isAbsolute(suffix))
    )
      return existing
  }
  const classification = isAbsolute(classificationPath)
    ? relative(resolve(process.cwd()), withinWorkspace(classificationPath))
    : classificationPath
  const destination = withinWorkspace(resolve(runRoot, classification))
  const suffix = relative(runRoot, destination)
  if (
    suffix === '..' ||
    suffix.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) ||
    isAbsolute(suffix)
  )
    throw new Error('UI 증거 분류 경로가 실행 root를 벗어납니다.')
  return destination
}

/** 기존 override를 우선 사용하며 같은 workspace 제한을 적용합니다. */
export function enterpriseUiOutputRoot(
  fallback: string,
  variable:
    | 'ENTERPRISE_UI_REPAIR_OUTPUT'
    | 'ENTERPRISE_UI_OUTPUT_DIRECTORY' = 'ENTERPRISE_UI_REPAIR_OUTPUT',
): string {
  const configured = process.env[variable]
  return configured === undefined ? enterpriseUiArtifactPath(fallback) : withinWorkspace(configured)
}
