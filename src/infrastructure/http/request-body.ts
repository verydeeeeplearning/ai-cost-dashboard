import { PlatformError } from '@/application/platform/platform-errors'
import { parseJsonStrict } from '@/infrastructure/persistence/scenario-schema'

export const DEFAULT_BODY_LIMIT = 512 * 1024
export const IMPORT_BODY_LIMIT = 2 * 1024 * 1024

/** 본문이 없는 DELETE 요청은 빈 객체로 처리하고, 본문이 있으면 크기와 JSON 형식을 확인한다. */
export async function readMutationBody(
  request: Request,
  maxBytes = DEFAULT_BODY_LIMIT,
): Promise<unknown> {
  if (request.body === null) return {}
  if (
    !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('content-type') ?? '')
  ) {
    throw new PlatformError('UNSUPPORTED_MEDIA_TYPE')
  }
  const declaredLength = Number(request.headers.get('content-length'))
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new PlatformError('PAYLOAD_TOO_LARGE')
  }
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel()
      throw new PlatformError('PAYLOAD_TOO_LARGE')
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  try {
    return parseJsonStrict(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new PlatformError('MALFORMED_REQUEST')
  }
}
