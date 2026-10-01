/** DB 보관과 외부 수집의 기본 원문 한도다. */
export const MAX_SOURCE_EVIDENCE_BYTES = 5 * 1024 * 1024
export const EPOCH_ZIP_EVIDENCE_URL = 'https://epoch.ai/data/benchmark_data.zip'
export const MODELS_DEV_EVIDENCE_URL = 'https://models.dev/api.json'
export const MODELS_DEV_EVIDENCE_MAX_BYTES = 8 * 1024 * 1024

/** 기존 8MiB HTTP 등록 한도를 해당 모델 JSON의 원문 보관에도 적용한다. 다른 출처는 기본 5MiB다. */
export function sourceEvidenceLimit(
  kind: string,
  connectorType: string,
  url: string,
  contentType: string,
): number {
  return kind === 'model' &&
    connectorType === 'models-dev-api' &&
    url === MODELS_DEV_EVIDENCE_URL &&
    contentType === 'application/json'
    ? MODELS_DEV_EVIDENCE_MAX_BYTES
    : MAX_SOURCE_EVIDENCE_BYTES
}

/** 등록한 Epoch 성능 출처의 정확한 ZIP 주소만 허용한다. */
export function allowsZipEvidence(kind: string, connectorType: string, url: string): boolean {
  return (
    kind === 'model_performance' &&
    connectorType === 'epoch-model-performance' &&
    url === EPOCH_ZIP_EVIDENCE_URL
  )
}
