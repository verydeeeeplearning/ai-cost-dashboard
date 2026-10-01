import workbookRelease from './releases/2026-06-workbook.json'
import sample from './catalogs/2026-10-01-model-identity-sample.json'

const note =
  '2026-10-01 OpenRouter 무료 목록에서 확인한 모델 정체성 표본이다. 원문 canonical_slug의 버전을 구분하며, created를 출시일로 해석하지 않는다. 신규 모델의 등급·가중치 공개 여부·가격·성능은 미확인이다. 기존 계산 조건과 가격은 2026-06 워크북 기준을 유지한다.'

/** 모델 발견을 확인하는 지정 버전이다. 새 견적의 기본 릴리스와 운영 현재 포인터는 옮기지 않는다. */
export const modelSampleRelease = {
  ...workbookRelease,
  releaseId: sample.releaseId,
  title: '신모델 정체성 표본 2026년 10월 1일',
  sourceNote: `${workbookRelease.sourceNote} ${note}`,
}

/** 원래 파일을 보존하고 새 버전에서만 신모델과 정보용 과거 가격을 구성한다. */
export async function loadModelSampleCatalog() {
  const { default: workbook } = await import('./catalogs/2026-06-workbook-models.json')
  return {
    ...workbook,
    schemaVersion: 3,
    releaseId: sample.releaseId,
    sourceNote: `${workbook.sourceNote} ${note}`,
    models: [...workbook.models, ...sample.models],
    priceRecords: workbook.priceRecords.map((record) => ({
      ...record,
      recordPurpose: 'historical',
      priceRevisionId: null,
    })),
  }
}
