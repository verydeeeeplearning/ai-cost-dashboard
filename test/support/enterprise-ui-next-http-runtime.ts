import type { ServerContainer } from '@/infrastructure/config/server-container'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { EnterpriseCapabilities } from '@/application/enterprise/capabilities'
import type { Actor } from '@/domain/platform/access/authorize'
export interface UiNextHttpRuntime {
  readonly container: ServerContainer
  readonly database: PlatformDatabase
  readonly capabilities: EnterpriseCapabilities
  containerReads: number
  databaseReads: number
  actor: Actor | null
}
const key = Symbol.for('enterprise-ui-isolated-next-http-runtime')
export function installUiNextHttpRuntime(runtime: UiNextHttpRuntime) {
  Object.defineProperty(globalThis, key, { value: runtime, configurable: true })
}
export function readUiNextHttpRuntime(): UiNextHttpRuntime {
  const runtime = Reflect.get(globalThis, key) as UiNextHttpRuntime | undefined
  if (!runtime) throw new Error('실제 Next HTTP 시험의 격리 DB·합성 actor 주입이 필요합니다.')
  return runtime
}
