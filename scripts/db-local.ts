/**
 * 로컬 개발과 플랫폼 E2E의 DB 서버(pnpm db:local)다. PGlite(WASM Postgres)를 Postgres 프로토콜을 지원하는 소켓 서버로
 * 실행하므로, 앱은 운영 환경과 같은 pg 연결 풀로 접속한다. 또한 DB 서버는 시작할 때 운영 환경과 같은 마이그레이션 파일을
 * 적용하고, 번들 기준정보를 적재한다.
 *
 * 명령줄 인자는 `--memory`, `--port`, `--max-connections`의 3개다.
 * - `--memory`: 메모리 DB를 사용한다. `--memory` 인자가 없으면, DB를 `.pglite/dev` 폴더에 저장한다.
 * - `--port <번호>`: 소켓 서버 포트다. 기본값은 5433이다.
 * - `--max-connections <수>`: 동시에 허용할 연결 수다. 기본값은 1이다.
 * 예를 들어 플랫폼 E2E는 `--memory --port 5434 --max-connections 2`로 실행한다.
 */
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { drizzle } from 'drizzle-orm/pglite'
import { runDatabaseSetup } from '@/infrastructure/db/deploy-run'
import { migratePglite } from '@/infrastructure/db/migrate'

const DEFAULT_PORT = 5433
const DATA_DIR = '.pglite/dev'

function option(name: string): string | null {
  const index = process.argv.indexOf(name)
  return index === -1 ? null : (process.argv[index + 1] ?? null)
}

function integerOption(name: string, fallback: number): number {
  const value = option(name)
  if (value === null) {
    return fallback
  }
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${name} 값은 1 이상의 정수여야 한다.`)
  }
  return parsed
}

async function main(): Promise<void> {
  const memory = process.argv.includes('--memory')
  const port = integerOption('--port', DEFAULT_PORT)
  const maxConnections = integerOption('--max-connections', 1)
  const db = memory ? new PGlite() : new PGlite(DATA_DIR)
  await db.waitReady
  const database = drizzle({ client: db })
  const seed = await runDatabaseSetup(database, () => migratePglite(database))
  console.log(`[db:local] 기준정보 적재: ${seed.status}`)
  const server = new PGLiteSocketServer({ db, port, host: '127.0.0.1', maxConnections })
  await server.start()
  console.log(
    `[db:local] PGlite 소켓 서버를 시작했다(${memory ? '메모리 DB' : DATA_DIR}). ` +
      `연결 주소: postgresql://postgres@127.0.0.1:${port}/postgres?sslmode=disable`,
  )
  // 소켓 서버의 종료가 실패해도, 파일 저장 DB(.pglite/dev)를 정상 종료하도록 DB를 닫는다. 또한 두 번째 종료 신호는
  // 종료 처리를 다시 실행하지 않는다.
  let stopping = false
  const stop = async () => {
    if (stopping) {
      return
    }
    stopping = true
    let exitCode = 0
    try {
      await server.stop()
    } catch {
      exitCode = 1
    } finally {
      await db.close().catch(() => {
        exitCode = 1
      })
    }
    process.exit(exitCode)
  }
  process.on('SIGINT', () => void stop())
  process.on('SIGTERM', () => void stop())
}

main().catch((error: unknown) => {
  console.error(
    `[db:local] PGlite 소켓 서버를 시작하지 못했다: ${error instanceof Error ? error.message : String(error)}`,
  )
  process.exitCode = 1
})
