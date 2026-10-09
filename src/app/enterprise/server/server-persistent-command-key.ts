import { canonicalJson } from '@/application/mappers/canonical-json'
/** 재방문에도 같은 요청을 재사용하며 저장소에는 body 대신 hash·UUID만 보관한다. */
export async function serverPersistentCommandKey(name: string, body: unknown) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(canonicalJson(body)),
  )
  const hash = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('')
  const ref = `enterprise-server-intent:${name}:${hash}`
  const previous = sessionStorage.getItem(ref)
  if (previous) return previous
  const key = crypto.randomUUID()
  sessionStorage.setItem(ref, key)
  return key
}
