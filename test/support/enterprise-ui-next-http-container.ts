import { PlatformError } from '@/application/platform/platform-errors'
import type { ServerContainer } from '@/infrastructure/config/server-container'
import { readUiNextHttpRuntime } from './enterprise-ui-next-http-runtime'
export function getServerContainer(): ServerContainer {
  const runtime = readUiNextHttpRuntime()
  runtime.containerReads++
  return {
    ...runtime.container,
    identity: (...args: Parameters<ServerContainer['identity']>) => ({
      ...runtime.container.identity(...args),
      currentActor: {
        current: async () => {
          const actor = readUiNextHttpRuntime().actor
          // 오류도 route와 같은 webpack graph에서 만든다. TSX fixture의 클래스 인스턴스를 넘기지 않는다.
          if (!actor) throw new PlatformError('UNAUTHENTICATED')
          return actor
        },
      },
    }),
  }
}
export function getEnterpriseCapabilities() {
  return readUiNextHttpRuntime().capabilities
}
