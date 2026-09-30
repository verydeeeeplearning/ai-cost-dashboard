import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/** 본문과 보조 문구의 최소 글자 크기(px)다(UX-29). */
const MINIMUM_FONT_SIZE = 13
const ROOT = join(process.cwd(), 'src')

function filesUnder(directory: string, extensions: readonly string[]): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return filesUnder(path, extensions)
    return extensions.some((extension) => entry.name.endsWith(extension)) ? [path] : []
  })
}

/** 파일에서 최소 글자 크기보다 작은 선언을 '파일:줄 값' 형식으로 찾는다. */
function smallDeclarations(files: readonly string[], pattern: RegExp): string[] {
  return files.flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('\n')
      .flatMap((line, index) =>
        [...line.matchAll(pattern)]
          .filter((match) => Number(match[1]) < MINIMUM_FONT_SIZE)
          .map((match) => `${relative(ROOT, file)}:${index + 1} ${match[0]}`),
      ),
  )
}

describe('최소 글자 크기', () => {
  it('스타일 파일의 글자 크기는 13px 이상이다', () => {
    // Act
    const small = smallDeclarations(filesUnder(ROOT, ['.css']), /font-size:\s*([0-9.]+)px/g)

    // Assert
    expect(small).toEqual([])
  })

  it('차트 설정의 글자 크기는 13px 이상이다', () => {
    // Act
    const small = smallDeclarations(filesUnder(ROOT, ['.ts', '.tsx']), /fontSize:\s*([0-9.]+)/g)

    // Assert
    expect(small).toEqual([])
  })
})
