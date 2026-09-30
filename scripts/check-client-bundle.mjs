import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

// ai-cost-dashboard-benchmark-snapshot은 InferenceX 조회 도구의 식별 문자열이다. 조회 코드는 Node 전용이므로, 번들에 없어야 한다.
// ai-cost-dashboard-model-snapshot은 Epoch AI 조회 도구의 식별 문자열이고, Artificial Analysis의 키 이름과 API 주소는 내부 교차
// 확인 도구에만 있어야 한다.
const forbidden =
  /CLERK_SECRET_KEY|CLERK_WEBHOOK_SIGNING_SECRET|DATABASE_URL|BACKUP_[A-Z0-9_]*|ARTIFICIAL_ANALYSIS_API_KEY|artificialanalysis\.ai\/api|ai-cost-dashboard-benchmark-snapshot|ai-cost-dashboard-model-snapshot/g
const clientEnvReference =
  /process\.env\.(CLERK_SECRET_KEY|CLERK_WEBHOOK_SIGNING_SECRET|DATABASE_URL\w*|BACKUP_\w*)/g
const staticDir = resolve(process.env.NEXT_DIST_DIR ?? '.next', 'static')
const sourceDir = resolve(process.env.CHECK_CLIENT_SOURCE_DIR ?? 'src')
// Clerk SDK 7.9.7이 클라이언트 런타임에 포함하는 환경 변수 이름이다. 값은 들어 있지 않다.
// 앱의 Client Component가 같은 이름을 참조하면, 아래 소스 검사에서 따로 거부한다.
const clerkSdkName = /\b[A-Za-z_$][\w$]*\.default\.env\.CLERK_SECRET_KEY\b/g
const secretValues = [
  process.env.CLERK_SECRET_KEY,
  process.env.CLERK_WEBHOOK_SIGNING_SECRET,
  process.env.DATABASE_URL,
  process.env.BACKUP_DATABASE_URL,
  process.env.BACKUP_PASSPHRASE,
].filter((value) => typeof value === 'string' && value.length >= 16)

function files(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    return entry.isDirectory() ? files(path) : [path]
  })
}

try {
  if (!existsSync(staticDir)) throw new Error('클라이언트 번들 디렉터리가 없다.')
  const violations = []
  for (const path of files(staticDir)) {
    const text = readFileSync(path, 'utf8')
    const names = [...new Set(text.replace(clerkSdkName, '').match(forbidden) ?? [])]
    if (names.length > 0) violations.push(`${relative(process.cwd(), path)}: ${names.join(', ')}`)
    if (secretValues.some((value) => text.includes(value))) {
      violations.push(`${relative(process.cwd(), path)}: 서버 비밀 값`)
    }
  }
  if (existsSync(sourceDir)) {
    for (const path of files(sourceDir).filter((path) => /\.[cm]?[jt]sx?$/.test(path))) {
      const text = readFileSync(path, 'utf8')
      if (!/^\s*['"]use client['"]/.test(text)) continue
      const names = [...new Set([...text.matchAll(clientEnvReference)].map((match) => match[1]))]
      if (names.length > 0) violations.push(`${relative(process.cwd(), path)}: ${names.join(', ')}`)
    }
  }
  if (violations.length > 0) {
    throw new Error(
      `클라이언트 코드에 서버 비밀 값 또는 허용하지 않은 변수 이름이 있다.\n${violations.join('\n')}`,
    )
  }
  console.log('클라이언트 코드에 서버 비밀 값과 허용하지 않은 변수 이름이 없다.')
} catch (error) {
  console.error(error instanceof Error ? error.message : '클라이언트 번들을 확인하지 못했다.')
  process.exitCode = 1
}
