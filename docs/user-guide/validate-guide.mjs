import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const directory = dirname(fileURLToPath(import.meta.url))
const guide = JSON.parse(readFileSync(resolve(directory, 'guide-manifest.json'), 'utf8'))
const html = readFileSync(resolve(directory, 'AI_비용_대시보드_사용_가이드.html'), 'utf8')
assert.equal(guide.chapters.length, 8, '장 8개를 제공해야 한다.')
assert.equal(guide.screenshots.length, 24, '촬영 화면 24개를 제공해야 한다.')
assert.equal(guide.diagrams.length, 6, '도식 6개를 제공해야 한다.')
assert.equal(guide.style.selected, 'application', '승인한 앱 스타일을 사용해야 한다.')
for (const shot of guide.screenshots) {
  assert.equal(shot.status, 'captured', `${shot.id}의 실제 화면을 준비해야 한다.`)
  const image = readFileSync(resolve(directory, shot.capture.image))
  assert.equal(image.readUInt32BE(16), shot.capture.width, `${shot.id}의 너비가 다르다.`)
  assert.equal(image.readUInt32BE(20), shot.capture.height, `${shot.id}의 높이가 다르다.`)
  assert(shot.annotations.length >= 1 && shot.annotations.length <= 5)
  assert(shot.purpose && shot.prerequisites)
  assert(guide.chapters.some((chapter) => chapter.id === shot.chapterId))
  shot.annotations.forEach((annotation, index) => {
    const { bounds, badge } = annotation
    assert.equal(annotation.number, index + 1, `${shot.id}의 번호 순서를 확인해야 한다.`)
    assert(annotation.action && annotation.expectedResult && annotation.label)
    assert(Object.values(bounds).every(Number.isFinite))
    assert(bounds.x >= 0 && bounds.y >= 0 && bounds.width > 0 && bounds.height > 0)
    assert(
      bounds.x + bounds.width <= shot.capture.width + 1,
      `${shot.id}의 영역이 오른쪽에서 잘린다.`,
    )
    assert(
      bounds.y + bounds.height <= shot.capture.height + 1,
      `${shot.id}의 영역이 하단에서 잘린다.`,
    )
    assert(badge.x - 17 >= 0 && badge.y - 17 >= 0)
    assert(badge.x + 17 <= shot.capture.width && badge.y + 17 <= shot.capture.height)
  })
}
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1])
assert.equal(new Set(ids).size, ids.length, 'HTML의 ID가 중복된다.')
for (const [, target] of html.matchAll(/href="#([^"]+)"/g))
  assert(ids.includes(target), `${target}의 링크 대상이 없다.`)
assert.equal([...html.matchAll(/class="sample step-card"/g)].length, 24)
assert.equal([...html.matchAll(/<svg\s+class="(?:workflow-svg|guide-diagram)"/g)].length, 6)
assert.equal([...html.matchAll(/data:image\/png;base64,/g)].length, 24)
assert(
  !/<(?:img|script)\b[^>]*\bsrc="(?:https?:)?\/\//.test(html),
  '외부 이미지·스크립트가 필요하다.',
)
assert(!/<link\b[^>]*\bhref="https?:/.test(html), '외부 글꼴·스타일이 필요하다.')
assert(!/[\u3040-\u30ff]/.test(html), '의도하지 않은 다른 언어가 있다.')
assert(!html.includes('촬영 예정') && !html.includes('상세 제작 예정'), '미작성 상태가 남아 있다.')
console.log(
  '사용 가이드 구조 확인 통과: 8개 장·24개 PNG·6개 SVG·번호·좌표·내부 링크·외부 자료 의존 없음',
)
