import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const MIGRATIONS = join(process.cwd(), 'drizzle')

interface JournalEntry {
  readonly idx: number
  readonly when: number
  readonly tag: string
}

function sqlFiles(): string[] {
  return readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith('.sql'))
    .sort()
}

function journalEntries(): JournalEntry[] {
  const journal = JSON.parse(readFileSync(join(MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as {
    entries: JournalEntry[]
  }
  return journal.entries
}

describe('마이그레이션 파일 순서', () => {
  it('파일 이름은 NNNN_snake_case.sql 형식이고, 번호가 0부터 1씩 증가한다', () => {
    // Act
    const files = sqlFiles()

    // Assert
    expect(files.length).toBeGreaterThan(0)
    expect(files.filter((name) => !/^\d{4}_[a-z0-9]+(?:_[a-z0-9]+)*\.sql$/.test(name))).toEqual([])
    expect(files.map((name) => Number(name.slice(0, 4)))).toEqual(files.map((_, index) => index))
  })

  it('journal의 항목 순서와 시각이 파일 번호 순으로 증가한다', () => {
    // Arrange: drizzle-orm의 마이그레이션 적용 함수는 마지막 적용 시각보다 늦은 항목만 적용한다. 따라서 시각이
    // 마지막 적용 시각보다 이른 항목은 오류를 발생시키지 않고, 적용 대상에서 제외된다.
    const files = sqlFiles()

    // Act
    const entries = journalEntries()

    // Assert
    expect(entries.map((entry) => entry.idx)).toEqual(files.map((_, index) => index))
    expect(entries.map((entry) => `${entry.tag}.sql`)).toEqual(files)
    const times = entries.map((entry) => entry.when)
    expect(times.every((time, index) => index === 0 || time > (times[index - 1] ?? 0))).toBe(true)
  })
})
