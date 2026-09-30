import 'server-only'
import { z } from 'zod'
import {
  BILLING_API_PROVIDERS,
  type BillingConnectionRegistry,
  type RegisteredBillingConnection,
} from '@/application/platform/ports/billing-connections'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** 키 환경 변수는 BILLING_ 접두어만 허용한다. DB 주소, Clerk 키 같은 다른 비밀 값을 등록부로 읽지 않기 위해서다. */
const CREDENTIAL_ENV = /^BILLING_[A-Z0-9_]{1,80}$/

const entrySchema = z.strictObject({
  alias: z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/),
  organizationId: z.string().regex(UUID),
  provider: z.enum(BILLING_API_PROVIDERS),
  externalAccountId: z.string().min(1).max(200),
  credentialEnv: z.string().regex(CREDENTIAL_ENV),
  allowedDimensions: z
    .array(z.string().regex(/^[a-z_]{1,40}$/))
    .max(10)
    .default([]),
})
type Entry = z.infer<typeof entrySchema>

/**
 * 환경 변수 BILLING_CONNECTION_REGISTRY(JSON 배열)로 청구 연결을 등록하는 서버 등록부다(2C 7-5, D7). 운영자만 배포
 * 환경 변수로 alias·조직·계정·허용 차원·키 환경 변수 이름을 등록하고, 앱과 DB는 키 원문을 저장하거나 반환하지 않는다.
 * 형식이 틀린 항목과 같은 alias가 두 번 이상 있는 항목은 등록하지 않는다.
 */
export class EnvBillingConnectionRegistry implements BillingConnectionRegistry {
  private readonly entries: ReadonlyMap<string, Entry>

  constructor(private readonly env: Readonly<Record<string, string | undefined>>) {
    this.entries = parseEntries(env.BILLING_CONNECTION_REGISTRY)
  }

  find(alias: string): RegisteredBillingConnection | null {
    const entry = this.entries.get(alias)
    if (entry === undefined) return null
    return {
      alias: entry.alias,
      organizationId: entry.organizationId.toLowerCase(),
      provider: entry.provider,
      externalAccountId: entry.externalAccountId,
      allowedDimensions: entry.allowedDimensions,
      credentialConfigured: this.credential(alias) !== null,
    }
  }

  /** 서버 어댑터만 사용하는 키 원문이다. 애플리케이션 포트에는 없다. */
  credential(alias: string): string | null {
    const entry = this.entries.get(alias)
    const value = entry === undefined ? undefined : this.env[entry.credentialEnv]
    return value === undefined || value.trim() === '' ? null : value
  }

  liveSyncAllowed(): boolean {
    return this.env.VERCEL_ENV !== 'preview'
  }
}

function parseEntries(text: string | undefined): ReadonlyMap<string, Entry> {
  if (text === undefined || text.trim() === '') return new Map()
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return new Map()
  }
  if (!Array.isArray(value)) return new Map()
  const parsed = value.flatMap((item) => {
    const result = entrySchema.safeParse(item)
    return result.success ? [result.data] : []
  })
  const counts = new Map<string, number>()
  for (const entry of parsed) counts.set(entry.alias, (counts.get(entry.alias) ?? 0) + 1)
  return new Map(
    parsed.filter((entry) => counts.get(entry.alias) === 1).map((entry) => [entry.alias, entry]),
  )
}
