export const frozenHash: string
export interface TcaArchiveSourceProof {
  format: string
  version: number
  engineVersion: string
  policyVersion: string
  documentVersion: number
  artifactHash: string
  manifest: {
    artifactHash: string
    files: { path: string; sha256: string; bytes: number }[]
    [key: string]: unknown
  }
  generatorSource: string
  identitySource: string
  bridge: string
  bridgeHash: string
  sources: { path: string; text: string }[]
  bundleHash?: string
}
export function prepareTcaArchiveSourceProof(): Promise<TcaArchiveSourceProof>
export function verifyTcaArchiveSourceProof(archive: unknown): number
export function verifyTcaArchive(archive: unknown, bundle: string): number
