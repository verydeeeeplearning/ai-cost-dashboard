import { PlatformError } from '@/application/platform/platform-errors'
export const PUBLIC_GPU_PROFILE_LINE_PREFIX = 'public-gpu-profile:'
export function publicGpuProfileLineKey(pin: { id: string; payloadHash: string }) {
  return `${PUBLIC_GPU_PROFILE_LINE_PREFIX}${pin.id}:${pin.payloadHash}`
}
export function readPublicGpuProfileLineKey(value: string) {
  if (!value.startsWith(PUBLIC_GPU_PROFILE_LINE_PREFIX)) return null
  const p =
    /^public-gpu-profile:([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}):([a-f0-9]{64})$/.exec(
      value,
    )
  if (!p) throw new PlatformError('INTEGRITY_VIOLATION')
  return { id: p[1]!, payloadHash: p[2]! }
}
