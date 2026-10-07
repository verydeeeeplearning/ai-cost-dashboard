# TC 소스 아티팩트 고정

TC엔진 `tca-1.0.0`과 정책 `tca-recognition/1`의 신규 결과는 `engineArtifactHash`를 결과와 입력 manifest에 기록합니다. 이 값은 inputHash·fingerprint에도 포함됩니다. 신규 writer는 현재 고정 artifact만 허용하며 다른 artifact는 strict parser에서 거부합니다. 자체 inputHash/fingerprint를 다시 계산한 위조도 거부됩니다. 구형1.3.0/2.0.0으로 fallback하지 않습니다.

아티팩트는 배포 바이너리가 아니라 **순수 엔진의 실제 소스 묶음**입니다. `scripts/tca-engine-artifact.mjs`는 evaluate-tca entry의 runtime import/export 의존성49개를 추적하고 LF정규화 UTF-8바이트·경로·SHA256·generatorHash를 순서고정 manifest로 해시합니다. 외부 runtime package와 동적 import/require는 거부합니다. 해시를 담는 generated identity 파일은 자기참조를 피하기 위해 제외하며 그 제외경로를 manifest에 기록합니다. `src/application/tca/engine-artifact.json`과 `engine-artifact.ts`를 함께 생성합니다. 최종hash는 `a57e3c1473717a42e4fb4e4ff3adcac48d598530960df32ed2523a3f136146c1`입니다.

`pnpm tca:artifact:check` 또는 정적품질게이트 `pnpm check:static`에 포함된 검사는 실제 소스와 committed manifest/hash 불일치를 실패시킵니다. Windows CRLF체크아웃 차이는 LF정규화로 재현성에 영향을 주지 않습니다. 엔진 의미 변경 때 소스 artifact 재생성과 검토가 필요합니다.

이전에 artifact를 기록하지 않은 Result3는 원래 manifest/inputHash/fingerprint 규칙으로 검증·복원합니다. 저장한 문서와 DBrow를 재작성하지 않습니다. 신규 writer가 이 구형 경로로 저장하는 것은 ENGINE_VERSION_UNAVAILABLE로 차단합니다. 기존Result1/2의문자열·해시 계약에는 필드를 주입하지 않습니다.

최종 artifact 생성 뒤 `pnpm test -- test/unit/application/tca/evaluate-tca.test.ts test/integration/db/tca-evaluation-repository.test.ts test/integration/enterprise/lineage-fixed-records.test.ts test/integration/http/enterprise-tca.test.ts`는4파일34시험PASS, exit0,102.67초입니다(Vitest22:33:12 KST=13:33:12UTC). 고정rawBytesHash 전체chain/권리회수/철회/만료/이전문서불변13diskDB, 서버preview/freeze/read/CSV/현재접근6HTTP, 신규artifact위조와기존미기록복원/새write거부를포함합니다. typecheck/변경ESLint warning0/arch1423modules7072deps/db:check131tables/실제source manifest검사가통과했습니다.

순수 소스 artifact와 로컬합성fixture 검증 범위입니다. 배포번들 해시·독립PG경쟁·고객인증/관측·11화면인수는 이 보고서에서 주장하지 않습니다.
