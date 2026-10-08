import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import archive from '@/infrastructure/tca/archives/legacy-projection-92e21d.json'
import { verifyLegacyProjectionArchive } from '../../../../scripts/archive-legacy-projection-92e21d.mjs'

const bundle = readFileSync(
  'src/infrastructure/tca/archives/legacy-projection-92e21d.mjs',
  'utf8',
).replace(/\r\n?/g, '\n')
const sha = (value: string) => createHash('sha256').update(value).digest('hex')

describe('92e21d 계획 보관 엔진 원문·실행 묶음의 독립 SHA 대사', () => {
  it('원래105개 source와 독립적으로 고정한 bundle SHA를 대사한다', () => {
    expect(verifyLegacyProjectionArchive(archive, bundle)).toBe(105)
  })

  it('자체 metadata의 bundleHash까지 함께 위조해도 실행 묶음을 거부한다', () => {
    const forged = bundle + '\nvoid "FORGED_ARCHIVE";\n'
    expect(() =>
      verifyLegacyProjectionArchive({ ...archive, bundleHash: sha(forged) }, forged),
    ).toThrow()
  })

  it('source text와 해당 파일 hash를 함께 바꿔도 원래 artifact로 승인하지 않는다', () => {
    const forged = structuredClone(archive)
    forged.sources[0]!.text += '\n// FORGED_SOURCE\n'
    forged.manifest.files[0]!.sha256 = sha(forged.sources[0]!.text)
    forged.manifest.files[0]!.bytes = Buffer.byteLength(forged.sources[0]!.text)
    expect(() => verifyLegacyProjectionArchive(forged, bundle)).toThrow()
  })

  it('입력 금액을 복원하는 bridge metadata의 자체 해시 위조를 거부한다', () => {
    const bridge = archive.bridge + '\n// FORGED_BRIDGE\n'
    expect(() =>
      verifyLegacyProjectionArchive({ ...archive, bridge, bridgeHash: sha(bridge) }, bundle),
    ).toThrow()
  })
})
