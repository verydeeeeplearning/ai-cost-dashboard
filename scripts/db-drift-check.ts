/**
 * 스키마 변경 누락 확인(pnpm db:check의 두 번째 단계)이다. drizzle-kit check는 마이그레이션 기록의 충돌만 확인하므로,
 * 스키마를 바꾸고, pnpm db:generate를 실행하지 않은 경우를 검출하지 못한다. 따라서 마이그레이션 폴더를 복사한 작업 폴더에
 * drizzle-kit generate를 실행하고, 새 SQL 파일이 생기면, 실패한다.
 */
import { execFileSync } from 'node:child_process'
import { cpSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

// drizzle-kit은 Windows에서 절대 경로의 --out을 작업 폴더 경로와 연결하므로, 저장소 안의 상대 경로를 사용한다.
const WORK_DIR = 'node_modules/.cache/drizzle-drift'
const OUT = `${WORK_DIR}/drizzle`
const SCHEMA = './src/infrastructure/db/schema/index.ts'

function sqlFiles(folder: string): string[] {
  return readdirSync(folder)
    .filter((name) => name.endsWith('.sql'))
    .sort()
}

rmSync(WORK_DIR, { recursive: true, force: true })
cpSync('drizzle', OUT, { recursive: true })
const before = sqlFiles(OUT)
try {
  execFileSync(
    process.execPath,
    [
      join('node_modules', 'drizzle-kit', 'bin.cjs'),
      'generate',
      '--dialect=postgresql',
      `--schema=${SCHEMA}`,
      `--out=${OUT}`,
    ],
    { stdio: 'inherit' },
  )
  const added = sqlFiles(OUT).filter((name) => !before.includes(name))
  if (added.length > 0) {
    console.error(
      `스키마 변경을 반영한 마이그레이션이 없다(새로 생성된 파일: ${added.join(', ')}). pnpm db:generate로 마이그레이션을 추가해야 한다.`,
    )
    process.exitCode = 1
  } else {
    console.log('스키마와 마이그레이션 파일이 일치한다.')
  }
} finally {
  rmSync(WORK_DIR, { recursive: true, force: true })
}
