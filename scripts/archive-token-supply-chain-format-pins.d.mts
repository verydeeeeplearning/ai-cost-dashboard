export interface FormatPinArchiveProfile {
  readonly name: string
  readonly family: string
  readonly artifactHash: string
  readonly manifest: string
  readonly generator: string
}
export const formatPinArchiveProfiles: readonly FormatPinArchiveProfile[]
export function verifyFormatPinArchive(
  name: string,
  archive: unknown,
  bundle: string,
  declaration: string,
): number
