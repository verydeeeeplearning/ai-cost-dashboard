import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/** 발행·수집 자료의 테이블이다. 저장한 행은 트리거가 수정·삭제를 거부하고, 코드에도 삭제 경로를 두지 않는다. */
const CATALOG_TABLES = [
  'reference_releases',
  'reference_revisions',
  'reference_revision_evidence',
  'model_catalogs',
  'catalog_release_manifests',
  'catalog_release_items',
  'catalog_release_heads',
  'catalog_release_withdrawals',
  'catalog_change_sets',
  'catalog_change_set_revisions',
  'catalog_change_set_candidates',
  'catalog_approvals',
  'source_evidence',
  'staged_records',
  'ingestion_runs',
]

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    // 디자인 도구의 작업 사본(.design-autopilot 등)은 앱 코드가 아니므로 검사하지 않는다.
    if (name.startsWith('.')) return []
    const path = join(directory, name)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.(ts|tsx)$/.test(name) ? [path] : []
  })
}

describe('가격 발행 자료의 삭제 경로', () => {
  it('앱 코드는 검사하고 디자인 도구의 작업 사본 같은 점(.) 폴더는 검사하지 않는다', () => {
    // Act
    const files = sourceFiles('src')

    // Assert
    expect(files.some((path) => /[\\/]infrastructure[\\/]db[\\/]/.test(path))).toBe(true)
    expect(files.filter((path) => /[\\/]\.[^\\/]/.test(path))).toEqual([])
  })

  it('애플리케이션 코드에 발행·수집 테이블을 삭제하거나 비우는 SQL이 없다', () => {
    // Arrange
    const pattern = new RegExp(
      `(delete\\s+from|truncate(\\s+table)?)\\s+"?(${CATALOG_TABLES.join('|')})\\b`,
      'i',
    )

    // Act
    const offenders = sourceFiles('src').filter((path) => pattern.test(readFileSync(path, 'utf8')))

    // Assert
    expect(offenders).toEqual([])
  })
})
