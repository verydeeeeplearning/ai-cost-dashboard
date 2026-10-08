import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import tcArchive from '@/infrastructure/tca/archives/tca-953320.json'
import projectionArchive from '@/infrastructure/tca/archives/legacy-projection-aaa49a.json'
import { verifyTcaArchive } from '../../../../scripts/archive-tca-953320-engine.mjs'
import { verifyLegacyProjectionArchive } from '../../../../scripts/archive-legacy-projection-aaa49a.mjs'
const sha = (text: string) => createHash('sha256').update(text).digest('hex')

describe.each([
  {
    name: 'TC953',
    archive: tcArchive,
    path: 'tca-953320.mjs',
    verify: verifyTcaArchive,
    count: 57,
  },
  {
    name: '계획aaa',
    archive: projectionArchive,
    path: 'legacy-projection-aaa49a.mjs',
    verify: verifyLegacyProjectionArchive,
    count: 105,
  },
])('$name 독립 SHA와 원문 대사', ({ archive, path, verify, count }) => {
  const bundle = readFileSync('src/infrastructure/tca/archives/' + path, 'utf8').replace(
    /\r\n?/g,
    '\n',
  )
  it('고정 원문 목록과 독립 bundle SHA를 대사한다', () =>
    expect(verify(archive, bundle)).toBe(count))
  it('bundle과 자체 metadata SHA를 함께 위조해도 거부한다', () => {
    const forged = bundle + '\nvoid "FORGED_ARCHIVE";\n'
    expect(() => verify({ ...archive, bundleHash: sha(forged) }, forged)).toThrow()
  })
  it('원문과 해당 hash·bytes를 함께 위조해도 원래 identity로 인정하지 않는다', () => {
    const forged = structuredClone(archive)
    forged.sources[0]!.text += '\n// FORGED_SOURCE\n'
    forged.manifest.files[0]!.sha256 = sha(forged.sources[0]!.text)
    forged.manifest.files[0]!.bytes = Buffer.byteLength(forged.sources[0]!.text)
    expect(() => verify(forged, bundle)).toThrow()
  })
  it('금액 복원 bridge와 자체 bridgeHash를 함께 변경해도 거부한다', () => {
    const bridge = archive.bridge + '\n// FORGED_BRIDGE\n'
    expect(() => verify({ ...archive, bridge, bridgeHash: sha(bridge) }, bundle)).toThrow()
  })
})
