/** DB 보관과 외부 수집의 원문 한도를 통일한다. */
export const MAX_SOURCE_EVIDENCE_BYTES = 5 * 1024 * 1024
export const EPOCH_ZIP_EVIDENCE_URL = 'https://epoch.ai/data/benchmark_data.zip'

/** 등록한 Epoch 성능 출처의 정확한 ZIP 주소만 허용한다. */
export function allowsZipEvidence(kind: string, connectorType: string, url: string): boolean {
  return (
    kind === 'model_performance' &&
    connectorType === 'epoch-model-performance' &&
    url === EPOCH_ZIP_EVIDENCE_URL
  )
}
