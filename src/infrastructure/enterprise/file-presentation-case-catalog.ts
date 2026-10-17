import 'server-only'
import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, open, readFile, realpath, rename, unlink } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { PresentationCaseCatalog } from '@/application/enterprise/ports/presentation-case-catalog'
import type { PresentationSeedReceipt } from '@/application/enterprise/dtos/presentation-cases'
import { assertEnterpriseUuid } from '@/domain/enterprise/context'
import { parsePresentationSeedReceipt } from './presentation-case-catalog'

type CatalogKey = Parameters<PresentationCaseCatalog['get']>[0]
const envelopeSchema = z.strictObject({
  format: z.literal('presentation-receipt-file/1'),
  generation: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  payloadHash: z.string().regex(/^[a-f0-9]{64}$/),
  receipt: z.unknown(),
})
export interface PresentationReceiptFile {
  readonly format: 'presentation-receipt-file/1'
  readonly generation: number
  readonly payloadHash: string
  readonly receipt: PresentationSeedReceipt
}
const digest = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
const isMissing = (error: unknown) => (error as NodeJS.ErrnoException)?.code === 'ENOENT'
const inside = (base: string, target: string) => {
  const suffix = relative(base, target)
  return (
    suffix !== '' &&
    suffix !== '..' &&
    !suffix.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) &&
    !isAbsolute(suffix)
  )
}

/** 준비 진행을 디스크에 보존합니다. 사례 데이터와 DB가 준비됐다는 판정은 기존 reader가 담당합니다. */
export class FilePresentationCaseCatalog implements PresentationCaseCatalog {
  private readonly workspace = resolve(process.cwd())
  private readonly root: string
  constructor(root: string) {
    this.root = resolve(root)
    if (!inside(this.workspace, this.root)) throw new PlatformError('MALFORMED_REQUEST')
  }
  private canonicalKey(value: CatalogKey) {
    assertEnterpriseUuid(value.organizationId)
    assertEnterpriseUuid(value.sessionId)
    if (
      value.dataMode !== 'demo' ||
      !/^enterprise-presentation\/[a-z0-9][a-z0-9-]{0,79}$/.test(value.datasetVersion)
    )
      throw new PlatformError('MALFORMED_REQUEST')
    return {
      organizationId: value.organizationId.toLowerCase(),
      dataMode: 'demo' as const,
      sessionId: value.sessionId.toLowerCase(),
      datasetVersion: value.datasetVersion,
    }
  }
  filePath(value: CatalogKey) {
    const key = this.canonicalKey(value)
    return join(
      this.root,
      `${key.organizationId}-${key.dataMode}-${key.sessionId}-${key.datasetVersion.split('/')[1]}.json`,
    )
  }
  private async directory(create: boolean) {
    let ancestor = this.root
    while (true) {
      try {
        await lstat(ancestor)
        break
      } catch (error) {
        if (!isMissing(error)) throw error
        ancestor = dirname(ancestor)
      }
    }
    const realWorkspace = await realpath(this.workspace),
      realAncestor = await realpath(ancestor)
    if (realAncestor !== realWorkspace && !inside(realWorkspace, realAncestor))
      throw new PlatformError('MALFORMED_REQUEST')
    if (create) await mkdir(this.root, { recursive: true })
    else {
      try {
        await lstat(this.root)
      } catch (error) {
        if (isMissing(error)) return false
        throw error
      }
    }
    const actual = await realpath(this.root)
    if (!inside(realWorkspace, actual)) throw new PlatformError('MALFORMED_REQUEST')
    return true
  }
  async inspect(key: CatalogKey): Promise<PresentationReceiptFile | null> {
    const target = this.filePath(key),
      canonical = this.canonicalKey(key)
    if (!(await this.directory(false))) return null
    let text: string
    try {
      const info = await lstat(target)
      if (!info.isFile() || info.isSymbolicLink() || info.size > 1048576)
        throw new PlatformError('INTEGRITY_VIOLATION')
      text = await readFile(target, 'utf8')
    } catch (error) {
      if (isMissing(error)) return null
      throw error
    }
    try {
      const raw: unknown = JSON.parse(text)
      if (
        !raw ||
        typeof raw !== 'object' ||
        !('format' in raw) ||
        raw.format !== 'presentation-receipt-file/1'
      )
        throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const envelope = envelopeSchema.parse(raw),
        receipt = parsePresentationSeedReceipt(envelope.receipt)
      if (
        canonicalJson(this.canonicalKey(receipt)) !== canonicalJson(canonical) ||
        digest(receipt) !== envelope.payloadHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      return { ...envelope, receipt }
    } catch (error) {
      if (error instanceof PlatformError) throw error
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
  }
  async get(key: CatalogKey) {
    return (await this.inspect(key))?.receipt ?? null
  }
  async save(
    input: PresentationSeedReceipt,
    expectedGeneration: number,
  ): Promise<PresentationReceiptFile> {
    const receipt = parsePresentationSeedReceipt(input),
      target = this.filePath(receipt)
    if (!Number.isSafeInteger(expectedGeneration) || expectedGeneration < 0)
      throw new PlatformError('MALFORMED_REQUEST')
    await this.directory(true)
    const lockPath = target + '.lock'
    let lock
    try {
      lock = await open(lockPath, 'wx', 0o600)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST')
        throw new PlatformError('REVISION_CONFLICT')
      throw error
    }
    try {
      await lock.writeFile(
        JSON.stringify({
          format: 'presentation-receipt-lock/1',
          pid: process.pid,
          token: randomUUID(),
          createdAt: new Date().toISOString(),
        }),
      )
      const current = await this.inspect(receipt),
        generation = current?.generation ?? 0
      if (generation !== expectedGeneration) throw new PlatformError('REVISION_CONFLICT')
      const payloadHash = digest(receipt)
      if (current?.payloadHash === payloadHash) return current
      if (generation === Number.MAX_SAFE_INTEGER) throw new PlatformError('REVISION_CONFLICT')
      const value: PresentationReceiptFile = {
        format: 'presentation-receipt-file/1',
        generation: generation + 1,
        payloadHash,
        receipt,
      }
      const text = JSON.stringify(value, null, 2) + '\n'
      if (Buffer.byteLength(text) > 1048576) throw new PlatformError('VALIDATION_FAILED')
      const pending = target + `.${randomUUID()}.pending`,
        writer = await open(pending, 'wx', 0o600)
      try {
        await writer.writeFile(text, 'utf8')
        await writer.sync()
      } finally {
        await writer.close()
      }
      // 검증한 같은 폴더의 파일만 원자적으로 바꿉니다. 실패한 임시 원문은 보존합니다.
      await rename(pending, target)
      return structuredClone(value)
    } finally {
      await lock.close()
      await unlink(lockPath)
    }
  }
}
