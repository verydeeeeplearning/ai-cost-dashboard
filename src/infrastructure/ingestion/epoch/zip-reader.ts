import { crc32, inflateRawSync } from 'node:zlib'

// ZIP 형식(APPNOTE 6.3)의 중앙 디렉터리를 읽어, 지정한 항목만 압축을 푼다. 저장 방식(0)과 deflate 방식(8)만
// 지원하고, ZIP64와 암호화 항목은 거부한다. 새 패키지를 추가하지 않도록 Node의 zlib만 사용한다.

const END_OF_CENTRAL_DIRECTORY = 0x06054b50
const CENTRAL_DIRECTORY_HEADER = 0x02014b50
const LOCAL_FILE_HEADER = 0x04034b50
const END_RECORD_SIZE = 22
const MAX_COMMENT_SIZE = 0xffff
const METHOD_STORED = 0
const METHOD_DEFLATE = 8
const FLAG_ENCRYPTED = 0x1
const ZIP64_MARKER = 0xffffffff
/** 항목 1개의 압축 해제 크기 기본 한도(64MiB)다. */
const DEFAULT_MAX_ENTRY_BYTES = 64 * 1024 * 1024
const MAX_ZIP_ENTRIES = 1_024

/** 압축 파일의 구조가 잘못되었거나, 지정한 항목을 읽을 수 없음을 나타낸다. */
export class ZipFormatError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ZipFormatError'
  }
}

interface CentralEntry {
  readonly name: string
  readonly method: number
  readonly flags: number
  readonly crc: number
  readonly compressedSize: number
  readonly size: number
  readonly localHeaderOffset: number
}

export interface ReadZipOptions {
  /** 항목 1개의 압축 해제 크기 한도(바이트)다. */
  readonly maxEntryBytes?: number
}

/** 압축 파일의 항목 이름을 중앙 디렉터리 순서로 반환한다. */
export function listZipEntryNames(archive: Uint8Array): readonly string[] {
  return centralEntries(archive).map(({ name }) => name)
}

/**
 * 지정한 항목의 압축을 풀어 UTF-8 문자열로 반환한다. 항목이 없거나, 압축 해제 크기가 한도를 넘거나, CRC가 맞지
 * 않으면 ZipFormatError로 거부한다.
 */
export function readZipEntries(
  archive: Uint8Array,
  names: readonly string[],
  { maxEntryBytes = DEFAULT_MAX_ENTRY_BYTES }: ReadZipOptions = {},
): ReadonlyMap<string, string> {
  const entries = new Map(centralEntries(archive).map((entry) => [entry.name, entry]))
  const result = new Map<string, string>()
  for (const name of names) {
    const entry = entries.get(name)
    if (entry === undefined) {
      throw new ZipFormatError(`압축 파일에 항목이 없다: ${name}`)
    }
    result.set(
      name,
      new TextDecoder('utf-8', { fatal: true }).decode(extract(archive, entry, maxEntryBytes)),
    )
  }
  return result
}

function centralEntries(archive: Uint8Array): CentralEntry[] {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength)
  const end = findEndRecord(view)
  const count = view.getUint16(end + 10, true)
  if (count > MAX_ZIP_ENTRIES) throw new ZipFormatError('압축 파일의 항목 수가 한도를 넘는다.')
  const directorySize = view.getUint32(end + 12, true)
  const directoryOffset = view.getUint32(end + 16, true)
  if (directoryOffset === ZIP64_MARKER || directoryOffset + directorySize > end) {
    throw new ZipFormatError('중앙 디렉터리의 위치가 잘못되었다.')
  }
  const entries: CentralEntry[] = []
  let offset = directoryOffset
  for (let index = 0; index < count; index += 1) {
    requireRange(view, offset, 46)
    if (view.getUint32(offset, true) !== CENTRAL_DIRECTORY_HEADER) {
      throw new ZipFormatError('중앙 디렉터리 항목의 서명이 잘못되었다.')
    }
    const nameLength = view.getUint16(offset + 28, true)
    const extraLength = view.getUint16(offset + 30, true)
    const commentLength = view.getUint16(offset + 32, true)
    requireRange(view, offset + 46, nameLength)
    entries.push({
      flags: view.getUint16(offset + 8, true),
      method: view.getUint16(offset + 10, true),
      crc: view.getUint32(offset + 16, true),
      compressedSize: view.getUint32(offset + 20, true),
      size: view.getUint32(offset + 24, true),
      localHeaderOffset: view.getUint32(offset + 42, true),
      name: new TextDecoder().decode(archive.subarray(offset + 46, offset + 46 + nameLength)),
    })
    offset += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

/** 파일 끝에서 주석 길이만큼 거슬러 올라가며 중앙 디렉터리 끝 레코드를 찾는다. */
function findEndRecord(view: DataView): number {
  const lowest = Math.max(0, view.byteLength - END_RECORD_SIZE - MAX_COMMENT_SIZE)
  for (let offset = view.byteLength - END_RECORD_SIZE; offset >= lowest; offset -= 1) {
    if (view.getUint32(offset, true) === END_OF_CENTRAL_DIRECTORY) {
      return offset
    }
  }
  throw new ZipFormatError('중앙 디렉터리 끝 레코드가 없다. 압축 파일이 아니거나 잘린 파일이다.')
}

function extract(archive: Uint8Array, entry: CentralEntry, maxEntryBytes: number): Uint8Array {
  if ((entry.flags & FLAG_ENCRYPTED) !== 0) {
    throw new ZipFormatError(`암호화 항목은 지원하지 않는다: ${entry.name}`)
  }
  if (entry.size === ZIP64_MARKER || entry.compressedSize === ZIP64_MARKER) {
    throw new ZipFormatError(`ZIP64 항목은 지원하지 않는다: ${entry.name}`)
  }
  if (entry.size > maxEntryBytes) {
    throw new ZipFormatError(
      `항목의 압축 해제 크기가 크기 한도(${maxEntryBytes}바이트)를 넘는다: ${entry.name}`,
    )
  }
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength)
  const local = entry.localHeaderOffset
  requireRange(view, local, 30)
  if (view.getUint32(local, true) !== LOCAL_FILE_HEADER) {
    throw new ZipFormatError(`로컬 파일 헤더의 서명이 잘못되었다: ${entry.name}`)
  }
  const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true)
  requireRange(view, start, entry.compressedSize)
  const compressed = archive.subarray(start, start + entry.compressedSize)
  const data = inflate(entry, compressed, maxEntryBytes)
  if (data.length !== entry.size || crc32(data) !== entry.crc) {
    throw new ZipFormatError(`항목의 크기나 CRC가 중앙 디렉터리와 다르다: ${entry.name}`)
  }
  return data
}

function inflate(entry: CentralEntry, compressed: Uint8Array, maxEntryBytes: number): Uint8Array {
  if (entry.method === METHOD_STORED) {
    return compressed
  }
  if (entry.method === METHOD_DEFLATE) {
    try {
      return inflateRawSync(compressed, { maxOutputLength: maxEntryBytes })
    } catch (cause) {
      throw new ZipFormatError(
        `항목의 압축을 풀 수 없다: ${entry.name}(${cause instanceof Error ? cause.message : String(cause)})`,
      )
    }
  }
  throw new ZipFormatError(`지원하지 않는 압축 방식(${entry.method})이다: ${entry.name}`)
}

function requireRange(view: DataView, offset: number, length: number): void {
  if (offset < 0 || offset + length > view.byteLength) {
    throw new ZipFormatError('압축 파일이 잘렸다.')
  }
}
