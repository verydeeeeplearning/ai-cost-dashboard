# TC 소스 아티팩트 고정

TC엔진 `tca-1.0.0`과 정책 `tca-recognition/1`의 신규 결과는 `engineArtifactHash`를 결과와 입력 manifest에 기록합니다. 이 값은 inputHash·fingerprint에도 포함됩니다. 신규 writer는 현재 고정 artifact만 허용합니다. strict parser와 과거 재현은 아래의 유한 registry에 등록된 artifact만 허용합니다. 자체 inputHash/fingerprint를 다시 계산한 위조도 거부됩니다. 구형1.3.0/2.0.0으로 fallback하지 않습니다.

아티팩트는 배포 바이너리가 아니라 **순수 엔진의 실제 소스 묶음**입니다. `scripts/tca-engine-artifact.mjs`는 evaluate-tca entry의 runtime import/export 의존성49개를 추적하고 LF정규화 UTF-8바이트·경로·SHA256·generatorHash를 순서고정 manifest로 해시합니다. 외부 runtime package와 동적 import/require는 거부합니다. 해시를 담는 generated identity 파일은 자기참조를 피하기 위해 제외하며 그 제외경로를 manifest에 기록합니다. `src/application/tca/engine-artifact.json`과 `engine-artifact.ts`를 함께 생성합니다. 최초 고정hash는 `a57e3c1473717a42e4fb4e4ff3adcac48d598530960df32ed2523a3f136146c1`이며 아래 절차로 보관했습니다. 현재 source identity는 `95fe799e6dd1df97f220770cea85ada3b581120b59c059346b5ce0127b5a7968`입니다.

`pnpm tca:artifact:check` 또는 정적품질게이트 `pnpm check:static`에 포함된 검사는 실제 소스와 committed manifest/hash 불일치를 실패시킵니다. Windows CRLF체크아웃 차이는 LF정규화로 재현성에 영향을 주지 않습니다. 엔진 의미 변경 때 소스 artifact 재생성과 검토가 필요합니다.

이전에 artifact를 기록하지 않은 Result3는 원래 manifest/inputHash/fingerprint 규칙으로 검증·복원합니다. 저장한 문서와 DBrow를 재작성하지 않습니다. 신규 writer가 이 구형 경로로 저장하는 것은 ENGINE_VERSION_UNAVAILABLE로 차단합니다. 기존Result1/2의문자열·해시 계약에는 필드를 주입하지 않습니다.

최종 artifact 생성 뒤 `pnpm test -- test/unit/application/tca/evaluate-tca.test.ts test/integration/db/tca-evaluation-repository.test.ts test/integration/enterprise/lineage-fixed-records.test.ts test/integration/http/enterprise-tca.test.ts`는4파일34시험PASS, exit0,102.67초입니다(Vitest22:33:12 KST=13:33:12UTC). 고정rawBytesHash 전체chain/권리회수/철회/만료/이전문서불변13diskDB, 서버preview/freeze/read/CSV/현재접근6HTTP, 신규artifact위조와기존미기록복원/새write거부를포함합니다. typecheck/변경ESLint warning0/arch1423modules7072deps/db:check131tables/실제source manifest검사가통과했습니다.

순수 소스 artifact와 로컬합성fixture 검증 범위입니다. 배포번들 해시·독립PG경쟁·고객인증/관측·11화면인수는 이 보고서에서 주장하지 않습니다.


## 유한 보관 엔진과 규모 성능 교정

현재95fe는 유효 IANA 시간대 확인과 달력 formatter를 각각 최대128개 재사용하는 최적화 및 과거 아티팩트를 표현하는 직렬화 타입을 포함합니다. engine `tca-1.0.0`·policy `tca-recognition/1`·입력7·결과3의 계산 의미는 유지하며 바뀐 source identity를 새 문서의 해시와 지문에 고정합니다.

변경 전에 a57의49개 원문·생성기·고정 identity·금액 복원 bridge와 독립 컴파일 묶음을 `src/infrastructure/tca/archives/tca-a57e3c.json`/`.mjs`에 보관했습니다. 로컬 설치된 esbuild0.28.2를 사용했고 신규 설치·네트워크 호출은 없었습니다. bundle의 독립 고정 SHA256은 `7985770cb857737fec16477793df808be8a39fa56896741ad4699ae64c9df172`입니다. 원문 manifest/source/생성기 SHA와 bundle SHA 및 bridge를 `scripts/archive-tca-engine.mjs`가 대사합니다. 자체 metadata의 bundleHash/sourceHash/bridgeHash까지 함께 위조한 반례도 거부합니다. 기존 archive를 덮어쓰는 명령은 거부합니다.

`engine-artifact-registry.ts`는 정확 engine/policy/schema와 current95fe 또는 archiveda57만 선택하며 경로·임의 모듈을 요청에서 해석하지 않습니다. artifact 미기록 구형 문서는 a57 계산 경로의 원래 manifest 규칙으로 재현합니다. 보관 엔진은 JSON 원문에서 비용행의 금액·단가만 해당 엔진의 Money/Decimal로 명시 복원하며 다른 객체를 금액으로 추측하지 않습니다. 구형 독립 클래스의 예외는 현재 경계의 INTEGRITY_VIOLATION으로 변환합니다.

실제 격리 SQL에 보관 아티팩트가 이미 저장된 상황을 seed해 strict UoW 조회와 신규 저장 거부를 시험했습니다. SQL JSONB text/inputHash/resultHash/fingerprint와 행 수는 그대로이고 새 쓰기는 ENGINE_VERSION_UNAVAILABLE입니다. 최적화 전 골든 전체 JSON·지문도 보관 엔진으로 복원합니다. 현재 역할/이용권은 기존 유스케이스 경계에서 별도로 재검사하며 저장한 과거 문서는 재작성하지 않습니다. 운영 DB를 변경하지 않았습니다.

5파일65개 날짜·원가·정식 저장·골든/미등록버전 회귀, 추가 archive 자체일치 위조4개, 최종95fe의6파일61개 현재권리/CSV/해시/권한 그래프 회귀가 통과했습니다. lineage/FX/Portfolio actual PGlite5파일28개도 통과했고 final production build·타입·static·137table drift 검증을 실행했습니다. [규모 성능](performance/README.md)은 순수 평가 범위와 미검증 DB/HTTP/UI 성능을 구분합니다. 전체55작업/180제품수용 완료로 환산하지 않습니다.
