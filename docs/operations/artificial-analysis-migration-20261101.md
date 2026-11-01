# Artificial Analysis 내부 교차 확인 API 이행

기준일은 2026-11-01이다. 범위는 `pnpm models:cross-check`의 구형 API 제거와 입력 호환성이다. 기존 Enterprise 작업, StoreManager, 운영 DB와 배포 설정은 변경하지 않는다.

## 확인한 제공자 계약

- [이행 안내](https://artificialanalysis.ai/data-api/migrate-v2-data): `/api/v2/data/llms/models`는 2026-11-04 23:59 UTC 이후 410을 반환한다.
- [Free API 명세](https://artificialanalysis.ai/data-api/docs/reference): `/api/v2/language/models/free?page=N`은 `x-api-key`를 사용한다. Free·Pro·Commercial 키 모두 Free 응답 형식을 받으며 `tier`는 실제 계정 등급이다. 목록에는 페이지 정보와 지수 버전이 포함된다.
- [지수 설명](https://artificialanalysis.ai/data-api/docs#intelligence-index-versioning): 지수 버전은 해석에 필요한 조건이다. null은 0으로 대체하지 않는다.

## 변경과 완료 기준

- [x] Free 커넥터의 페이지 해석 함수를 공통으로 사용한다. 기존 수집기의 행 변환 계약은 유지한다.
- [x] 공통 HTTP 클라이언트의 인증·시간·크기 제한과 비밀 값 반사 방지를 사용한다.
- [x] 모든 페이지를 수집한다. 페이지 간 tier·지수 버전·페이지 크기·총 페이지 수 변경, 중복 ID·slug와 100페이지 초과를 거부한다. 후속 페이지 실패 시 부분 성공을 반환하지 않는다.
- [x] 원래 응답은 `{ pages: [...] }`로 내부 `.data/artificial-analysis/<날짜>-models.json`에만 저장한다. 파일 이름은 기존과 같고 내용은 여러 페이지를 보존하는 봉투로 바뀐다.
- [x] 형식 1·2와 형식 3의 원천 ECI를 비교한다. 형식 3은 Epoch 출처의 `index` 단위·`model_quality`·`source_score`인 ECI만 허용한다. 시간 지표를 ECI로 변환하지 않는다. 검토된 catalog/self-host 매핑이 없는 출처 전용 모델은 비교에서 제외한다.
- [x] CLI에 `react-server` 조건을 추가하고 AA 지수 버전을 출력한다.

## 검증

집중 회귀 시험은 `test/unit/infrastructure/ingestion/artificial-analysis-cross-check.test.ts`, `artificial-analysis-free.test.ts`, `test/unit/infrastructure/model-cross-check-command.test.ts`다. 페이지 수집·실패·버전·중복·null/0, 형식 1·2·3과 파일 저장 전 거부를 검증한다.

실제 CLI는 `.data/aa-cli-fixture/preload.cjs`의 합성 fetch/DNS 응답으로 실행했다. 외부 요청을 허용하지 않는 stub이며 실제 키를 읽지 않는다. 2페이지가 보존됐고 `epoch-2026-10-15`, AA v5, 비교 1개를 출력했다. `.data`의 합성 검증 파일은 커밋하지 않는다.

최종 집중 회귀 시험은 3파일·28개가 통과했다. 저장소 전체 TypeScript(`tsc --noEmit --incremental false`), 변경 파일 ESLint·Prettier와 `git diff --check`가 통과했다. 전체 계층 검사는 2,666개 모듈·15,584개 의존 관계에서 위반이 없었다. 실제 CLI의 명시적 형식 2·3 경로도 같은 stub으로 실행해 각각 비교 1개와 AA v5 출력을 확인했다. 전체 coverage/E2E/빌드·운영 인증·실제 API 호출은 이번 범위에서 실행하지 않는다. 따라서 전체 제품 품질 게이트나 운영 반영 완료를 의미하지 않는다.

## 실행과 반영

기존 명령은 `pnpm models:cross-check [스냅숏 JSON 경로]`다. 실제 호출 시 기존 `ARTIFICIAL_ANALYSIS_API_KEY`가 필요하다. 키 생성·추가 결제·유료 경로 전환은 없다.

별도 복제본의 `fix/aa-cross-check-v2`에서 작업한다. 기존 Windows 체크아웃의 미커밋 작업은 보존한다. 원격 push·PR 생성·main 병합·배포는 실행하지 않는다.


## 제안하는 PR

제목: `fix: Artificial Analysis 내부 교차 확인을 V2 Free API로 이행`

본문: 구형 `/api/v2/data/llms/models` 종료 전에 내부 교차 확인 명령을 Free API로 전환한다. 공통 파서·HTTP 클라이언트로 모든 페이지를 읽고 목록·버전의 불일치를 거부하며, 형식 1·2와 형식 3의 ECI를 지원한다. 집중 회귀 28개, 전체 타입, 변경 파일 lint/format, 계층 검사와 합성 CLI 검증을 통과했다. 실제 API·전체 제품 게이트·배포는 실행하지 않았다.
