import { PlatformError } from '@/application/platform/platform-errors'

/** 변경 요청의 출처는 요청을 받은 서비스 주소와 정확히 같아야 한다. */
export function requireSameOrigin(request: Request): void {
  const origin = request.headers.get('origin')
  if (origin === null || origin !== new URL(request.url).origin) {
    throw new PlatformError('ORIGIN_MISMATCH')
  }
}
