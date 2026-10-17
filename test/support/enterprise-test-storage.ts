import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { link, mkdir, open, readFile, statfs, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'

import {
  enterpriseDiskLimits,
  enterpriseTestStorageBytes,
  assertEnterpriseTestStorageBudget,
} from './enterprise-test-storage-budget.mjs'
const executePostflight = promisify(execFile)
export {
  enterpriseDiskLimits,
  enterpriseTestStorageBytes,
  assertEnterpriseTestStorageBudget,
} from './enterprise-test-storage-budget.mjs'

/** Vitest coordinator가 설정한 ID를 모든 worker가 공유한다. standalone 실행은 새 ID다. */
export function enterpriseTestRunId() {
  const id = (process.env.ENTERPRISE_TEST_STORAGE_RUN_ID ??= randomUUID())
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error('시험 저장 run ID는 UUID여야 합니다')
  }
  return id
}

/** 보고서/PDF도 과거 산출물 대신 실행별 새 경로에 기록한다. DB 슬롯은 소비하지 않는다. */
export function enterpriseTestArtifactDirectory(purpose: string) {
  if (!/^[a-z][a-z0-9-]{0,79}$/.test(purpose)) throw new Error('고정 artifact purpose가 필요합니다')
  return resolve(
    '.data/enterprise-test-runs',
    enterpriseTestRunId(),
    `artifacts-${purpose}-${randomUUID()}`,
  )
}

export class EnterpriseDiskFixtureBudget {
  readonly directory: string
  private ready: Promise<void> | undefined
  constructor(
    readonly runId: string,
    root = resolve('.data/enterprise-test-runs'),
    private readonly freeBytes = async () => {
      const info = await statfs(resolve('.'))
      return info.bavail * info.bsize
    },
    private readonly maxTotalBytes: number = enterpriseDiskLimits.maxTotalBytes,
  ) {
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(runId)) {
      throw new Error('시험 저장 run ID는 UUID여야 합니다')
    }
    this.directory = join(root, runId)
    this.root = root
  }
  private readonly root: string
  preflight(additionalBytes = 0) {
    return assertEnterpriseTestStorageBudget(this.root, additionalBytes, this.maxTotalBytes)
  }

  async record(kind: string, details: Record<string, unknown>) {
    await this.initialize()
    await writeFile(
      join(this.directory, `${kind}-${randomUUID()}.json`),
      JSON.stringify({ kind, utc: new Date().toISOString(), ...details }, null, 2) + '\n',
      { flag: 'wx' },
    )
  }

  private initialize() {
    return (this.ready ??= this.publishHeader())
  }

  private async publishHeader() {
    await this.preflight()
    await mkdir(this.directory, { recursive: true })
    const header = {
      format: 'enterprise-test-storage/1',
      runId: this.runId,
      limits: enterpriseDiskLimits,
      policy: '새 디스크 fixture만 제한한다. 기존 DB·증거를 정리하거나 덮어쓰지 않는다.',
    }
    const candidate = join(this.directory, `manifest-candidate-${randomUUID()}.json`)
    await writeFile(candidate, JSON.stringify(header, null, 2) + '\n', { flag: 'wx' })
    try {
      // 닫힌 완성 파일을 원자적으로 공개한다. 경쟁 worker가 빈/부분 JSON을 읽지 않는다.
      await link(candidate, join(this.directory, 'manifest.json'))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      const existing = JSON.parse(await readFile(join(this.directory, 'manifest.json'), 'utf8'))
      if (JSON.stringify(existing) !== JSON.stringify(header)) {
        throw new Error('기존 시험 저장 manifest와 실행 계약이 다릅니다')
      }
    }
  }

  async reserve(purpose: string) {
    if (!/^[a-z][a-z0-9-]{0,79}$/.test(purpose)) throw new Error('고정 시험 purpose가 필요합니다')
    await this.preflight(enterpriseDiskLimits.maxFixtureBytes)
    await this.initialize()
    const available = await this.freeBytes()
    if (available < enterpriseDiskLimits.minFreeBytes) {
      await this.record('blocked-space', { purpose, availableBytes: available })
      throw new Error('TEST_STORAGE_SPACE: 디스크 DB 생성 전 16GiB 여유가 필요합니다')
    }
    // wx 슬롯은 worker/process 간에도 원자적이다. 실패/종료 뒤에도 슬롯을 회수하지 않는다.
    for (let slot = 1; slot <= enterpriseDiskLimits.maxFixtures; slot++) {
      const file = join(this.directory, `disk-slot-${slot}.json`)
      let handle
      try {
        handle = await open(file, 'wx')
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') continue
        throw error
      }
      const directory = join(this.directory, `disk-${slot}-${purpose}`)
      try {
        await handle.writeFile(
          JSON.stringify(
            { slot, purpose, directory, availableBytes: available, utc: new Date().toISOString() },
            null,
            2,
          ) + '\n',
        )
      } finally {
        await handle.close()
      }
      await mkdir(directory) // 기존 경로에 loadDataDir로 덮어쓰지 않는다.
      return directory
    }
    await this.record('blocked-count', { purpose })
    throw new Error('TEST_STORAGE_COUNT: 실행당 새 디스크 DB는 최대 8개입니다')
  }

  async closed(directory: string, purpose: string) {
    const bytes = await enterpriseTestStorageBytes(directory)
    await this.record('disk-closed', { directory, purpose, logicalBytes: bytes })
    if (bytes > enterpriseDiskLimits.maxFixtureBytes) {
      throw new Error(
        'TEST_STORAGE_SIZE: 단일 fixture 512MiB 상한을 초과했습니다. 자료는 보존합니다.',
      )
    }
    // Next 종료 처리와 분리하되 동일한 전량 검사·루트·상한을 유지합니다.
    const { stdout } = await executePostflight(
      process.execPath,
      [
        // 시험 명령의 저장소 cwd를 사용해 ESM·CommonJS 수집 경로를 함께 지원합니다.
        resolve('test/support/enterprise-test-storage-postflight.mjs'),
        resolve(this.root),
        String(this.maxTotalBytes),
      ],
      { windowsHide: true, timeout: 25_000, maxBuffer: 64 * 1024, encoding: 'utf8' },
    )
    const receipt: unknown = JSON.parse(stdout)
    if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt))
      throw new Error('TEST_STORAGE_POSTFLIGHT: 전량 검사 결과가 없습니다.')
    const checked = receipt as Record<string, unknown>
    if (
      checked.root !== resolve(this.root) ||
      checked.maxTotalBytes !== this.maxTotalBytes ||
      checked.additionalBytes !== 0 ||
      typeof checked.logicalBytes !== 'number' ||
      !Number.isSafeInteger(checked.logicalBytes) ||
      checked.logicalBytes < 0 ||
      checked.logicalBytes > this.maxTotalBytes ||
      typeof checked.guardPid !== 'number' ||
      !Number.isSafeInteger(checked.guardPid) ||
      checked.guardPid <= 0 ||
      checked.guardPid === process.pid ||
      checked.guardParentPid !== process.pid ||
      typeof checked.durationMs !== 'number' ||
      !Number.isFinite(checked.durationMs) ||
      checked.durationMs < 0
    )
      throw new Error('TEST_STORAGE_POSTFLIGHT: 같은 루트·상한·부모의 전량 검사가 아닙니다.')
    await this.record('postflight-closed', { ...checked, directory, purpose })
  }
}

/** 새 실행 경로에만 기록한다. 과거 findings/공식 native 보고서를 덮어쓰지 않는다. */
export async function writeEnterpriseTestEvidence(purpose: string, contents: string) {
  if (!/^[a-z][a-z0-9-]{0,79}$/.test(purpose)) throw new Error('고정 evidence purpose가 필요합니다')
  const budget = new EnterpriseDiskFixtureBudget(enterpriseTestRunId())
  const path = join(budget.directory, `evidence-${purpose}-${randomUUID()}.json`)
  await budget.record('evidence', { purpose, path })
  await writeFile(path, contents, { flag: 'wx' })
  return path
}

type StorageFixture = { client: PGlite; close(): Promise<void>; runId: string }
type MemoryFixture = StorageFixture & { directory: null; storage: 'memory' }
type DiskFixture = StorageFixture & { directory: string; storage: 'disk' }
// 생성 때의 전량 preflight는 매번 실행하고, 같은 실행의 manifest 초기화만 공유합니다.
const fixtureBudgets = new Map<string, EnterpriseDiskFixtureBudget>()
export async function createEnterpriseTestPglite(
  purpose: string,
  options: { durable: true; loadDataDir?: Blob },
): Promise<DiskFixture>
export async function createEnterpriseTestPglite(
  purpose: string,
  options?: { durable?: false; loadDataDir?: Blob },
): Promise<MemoryFixture>
export async function createEnterpriseTestPglite(
  purpose: string,
  options: { durable?: boolean; loadDataDir?: Blob } = {},
): Promise<MemoryFixture | DiskFixture> {
  const runId = enterpriseTestRunId()
  let budget = fixtureBudgets.get(runId)
  if (!budget) {
    budget = new EnterpriseDiskFixtureBudget(runId)
    fixtureBudgets.set(runId, budget)
  }
  await budget.preflight()
  const directory = options.durable ? await budget.reserve(purpose) : null
  const client = directory
    ? new PGlite(directory, { loadDataDir: options.loadDataDir })
    : new PGlite({ loadDataDir: options.loadDataDir })
  await client.waitReady
  await budget.record(options.durable ? 'disk-opened' : 'memory-opened', { purpose, directory })
  let closing: Promise<void> | undefined
  const close = () =>
    (closing ??= (async () => {
      await client.close()
      if (directory) await budget.closed(directory, purpose)
    })())
  return directory
    ? { client, directory, storage: 'disk', runId, close }
    : { client, directory: null, storage: 'memory', runId, close }
}
