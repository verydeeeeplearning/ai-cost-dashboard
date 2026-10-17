import { lstat, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const execute = promisify(execFile)
const GiB = 1024 ** 3
export const enterpriseDiskLimits = {
  maxFixtures: 8,
  minFreeBytes: 16 * GiB,
  maxFixtureBytes: 512 * 1024 ** 2,
  maxTotalBytes: 120_000_000_000,
}

/** 누적 자료를 삭제하거나 링크를 따라가지 않고 실제 파일 크기를 읽는다. */
export async function enterpriseTestStorageBytes(root = resolve('.data/enterprise-test-runs')) {
  // Windows의 전역 루트는 디렉터리 메타데이터를 16개씩 전량 읽습니다.
  // 작은 fixture와 다른 OS는 기존 경로를 유지하며 Python 미설치만 기존 검사로 돌아갑니다.
  if (process.platform === 'win32' && resolve(root) === resolve('.data/enterprise-test-runs')) {
    try {
      const { stdout } = await execute(
        'python',
        [
          '-X',
          'utf8',
          resolve('test/support/enterprise-test-storage-scan-parallel.py'),
          resolve(root),
        ],
        { windowsHide: true, timeout: 25_000, maxBuffer: 64 * 1024, encoding: 'utf8' },
      )
      const value = JSON.parse(stdout)
      if (
        value.format !== 'enterprise-storage-scan/1' ||
        value.root !== resolve(root) ||
        !Number.isSafeInteger(value.logicalBytes) ||
        value.logicalBytes < 0
      )
        throw new Error('TEST_STORAGE_SCAN: 전량 검사 결과가 유효하지 않습니다.')
      return value.logicalBytes
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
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
