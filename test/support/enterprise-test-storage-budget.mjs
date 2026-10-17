import { lstat, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
const GiB = 1024 ** 3
export const enterpriseDiskLimits = {
  maxFixtures: 8,
  minFreeBytes: 16 * GiB,
  maxFixtureBytes: 512 * 1024 ** 2,
  maxTotalBytes: 120_000_000_000,
}

/** 누적 자료를 삭제하거나 링크를 따라가지 않고 실제 파일 크기를 읽는다. */
export async function enterpriseTestStorageBytes(root = resolve('.data/enterprise-test-runs')) {
  const work = [root]
  let bytes = 0
  while (work.length) {
    const sizes = await Promise.all(
      work.splice(-32).map(async (path) => {
        let info
        try {
          info = await lstat(path)
        } catch (error) {
          if (error.code === 'ENOENT') return 0
          throw error
        }
        if (info.isSymbolicLink())
          throw new Error('TEST_STORAGE_LINK: 시험 저장 링크는 따라가지 않습니다')
        if (!info.isDirectory()) return info.size
        for (const name of await readdir(path)) work.push(join(path, name))
        return 0
      }),
    )
    for (const size of sizes) bytes += size
  }
  return bytes
}
export async function assertEnterpriseTestStorageBudget(
  root = resolve('.data/enterprise-test-runs'),
  additionalBytes = 0,
  maxBytes = enterpriseDiskLimits.maxTotalBytes,
) {
  const bytes = await enterpriseTestStorageBytes(root)
  if (bytes + additionalBytes > maxBytes)
    throw new Error(
      `TEST_STORAGE_TOTAL: 누적 ${bytes}B + 예약 ${additionalBytes}B가 ${maxBytes}B 상한을 넘습니다. 삭제 없이 실행을 중단합니다. root=${root}`,
    )
  return { root, logicalBytes: bytes, maxTotalBytes: maxBytes, additionalBytes }
}
