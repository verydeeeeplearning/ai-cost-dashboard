export function verifyLegacyProjectionArchive(archive: unknown, bundle: string): number
export function recoverLegacyProjectionSource(
  entry: { readonly path: string; readonly sha256: string; readonly bytes: number },
  currentText: string,
  originalArchive: unknown,
): string
