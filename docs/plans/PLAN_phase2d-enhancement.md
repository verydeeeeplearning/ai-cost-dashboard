# Implementation Plan: 데이터 자동 반영, 공급업체별 가격, 모델 성능 비교와 화면 개선(2D)

**Status**: In Progress(2026-09-30 승인, F1~F4 권장안 채택. 단계 1~4 완료(운영 확인과 태그), 단계 5 구현 완료와 운영 DB 확인 대기, 단계 6 시작 전)
**Started**: 2026-09-30
**Last Updated**: 2026-10-01
**관련 계획**: [2C 데이터 연동](PLAN_phase2c-data-integration.md)의 수집·검토·발행 기반 위에서 동작하고, 2C의 결정 일부를 변경한다(변경 목록은 'Scope'의 '2C 계획에서 변경하는 결정'). [2C-H 요약 화면 정리와 GPU 하드웨어 비교](PLAN_phase2c-hardware-summary.md)의 하드웨어 비교 화면과 스냅숏 방식을 재사용한다.
**검토 근거**: [AI 비용 대시보드 고도화 검토](https://claude.ai/artifact/YLEWZaSyGvuqF5TeZCgq7o)(2026-09-30, main 742cb40 기준, 버전 2)

2026-09-30 사용자는 대시보드의 고도화 방향 3가지를 요청했다. 먼저 외부 정보가 계속 바뀌므로, 배치로 자료를 가져와 반영하고, 자료가 바뀌면 화면이 동적으로 맞춰지는 파이프라인이 필요하다. 다음으로 추론 서비스 기업, Neocloud, CSP의 가격이 서로 다르므로, 공급업체별 가격을 반영해 비교해야 하며, 자료를 안정적으로 가져올 수 있는지부터 점검해야 한다. 마지막으로 다른 관점에서 기능과 UI/UX의 개선점을 도출해야 한다. 또한 같은 날 모델 성능 지표(Intelligence per cost 등)를 비교하는 별도 화면을 추가로 제안했다. 조사 4건의 결과와 결정 항목 E1~E14는 검토 문서에 정리했고, 사용자는 권장안 전체를 채택했으며, 계획 형식으로 새 계획 문서(2D)를 선택했다.

**CRITICAL INSTRUCTIONS**: 각 하위 단계와 단계를 다음 순서로 진행한다.

1. 하위 단계마다 RED에서 실패하는 테스트를 작성하고, 실패한 이름, 수, 이유를 Notes & Learnings에 기록한다.
2. GREEN에서 같은 테스트를 통과하는 최소 구현을 추가하고, REFACTOR에서 중복과 계층 의존을 정리한다.
3. 하위 단계의 체크박스와 기록을 갱신하고, 작업 브랜치에 커밋한다. 커밋 메시지 형식은 `<유형>: <한국어 설명>(2D<단계>단계 <하위 단계>)`다.
4. 단계를 마치면, AGENTS.md의 품질 명령 11개를 모두 실행하고, 건너뛴 테스트와 실패한 검사가 없는지 확인한다.
5. 화면을 변경한 단계는 1920×1080, 2560×1440, 1440×900, 1536×864, 390×844의 캡처를 검토한다.
6. 외부 자료를 사용한 단계는 조회일, 요청 주소, 응답 크기, 확인한 필드, 이용 조건의 확인 결과를 기록한다.
7. 사용자 확인을 받아 main에 반영하고, 운영 배포를 확인한 뒤 `phase2d-<단계>` 태그를 추가한다.

GitHub CI는 사용하지 않는다. 작업 브랜치 push, main push, 태그 push, 환경 변수 변경, 외부 서비스 키 등록은 AGENTS.md에 따라 명시적 승인을 받은 뒤 수행한다. 이 계획을 승인하는 행위만으로 위 외부 변경을 모두 승인한 것으로 해석하지 않는다.

## Overview

### Feature Description

현재 공개 화면 6개와 하드웨어 비교 화면은 가격 릴리스, 모델 목록, InferenceX 스냅숏, GPU 가격 목록, 환율을 모두 번들 JSON에서 읽는다. 따라서 외부 자료가 바뀌면 커밋과 배포가 필요하다. 반면 2C 계획은 수집, 후보, 검증, 승인, 발행의 흐름과 DB 현재 버전 포인터를 설계했고, 단계 1에서 발행 DB 기반(0007)을 main에 반영했다. 2D 계획은 2C의 흐름을 유지하면서, 변경 등급에 따른 자동 발행, 여러 자료의 현재 버전을 묶은 응답, 열린 화면의 새 버전 알림, 출처 그룹별 예약 수집을 추가한다.

또한 대시보드는 모델마다 단가 1개만 사용하므로, 같은 모델의 공급업체별 가격 차이를 보여 주지 못한다. 조사 결과, 추론 API는 키 없이 공식 경로로 수집할 수 있는 공급업체가 12곳이고, GPU 임대 가격은 OCI, Azure, AWS의 공식 API와 Neocloud 10곳의 JSON·정적 HTML로 수집할 수 있다. 따라서 2D 계획은 가격 항목에 공급업체, 양자화, 서비스 등급, 리전, 목록가·계약가 구분을 추가하고, 공급업체별 비교표와 가격 신선도를 표시한다. 집계기(OpenRouter, models.dev, LiteLLM, Shadeform)는 원본으로 사용하지 않고 교차 검증에만 사용한다.

마지막으로 화면 검토에서 판단 오류로 이어질 수 있는 표시(결론 영향 '없음', 추정값 순위)와 첫 방문 안내, 승인용 요약의 부족을 확인했다. 또한 모델을 Basic, Balanced, Flagship의 3개 등급으로만 구분하므로, 등급의 근거가 화면에 없다. 따라서 2D 계획은 작은 화면 수정을 먼저 적용하고, Artificial Analysis 자료로 모델 성능 비교 화면을 추가하며, 첫 방문 안내와 임원 요약 1쪽을 제공한다.

### Success Criteria

- [ ] SC1: 요약 화면의 가정 표는 '배포 방식 결론 변경' 열과 필요 예산의 가정 범위를 표시하고, 하드웨어 비교의 추정값 대안은 측정값 순위와 분리된다(UX-3, UX-7).
- [ ] SC2: 모델 성능 스냅숏은 서버 측 도구로만 수집하고, API 키는 브라우저 번들, 로그, 저장소에 포함되지 않으며, 모든 지표에 출처(Epoch AI 링크와 CC BY 4.0 출처 표시)와 조회일을 표시한다. Artificial Analysis 자료는 공개 화면과 번들에 포함하지 않는다(2-0 결과).
- [ ] SC3: 모델 성능 비교 화면은 업무 기준 혼합 단가와 선택한 품질 지수의 산점도, 파레토 선, 선택 조합 모델 강조, 지표 표를 제공하고, 혼합 단가는 업무별 입력·출력 토큰 비율과 출력 토큰 배수로 계산한다.
- [ ] SC4: 모델 대응표에 없는 모델은 성능 값을 추정하지 않고 '성능 자료 없음'으로 표시한다.
- [ ] SC5: 첫 화면은 '예시 조직 기준' 표지와 내 조건 계산 안내를 표시하고, 임원 요약 1쪽은 결론, 필요 예산, 절감액, 조건부 사유, 확정에 필요한 항목, 가격 확인일을 A4 1쪽에 담는다.
- [ ] SC6: 수집한 후보는 변경 등급(A, B, C, 구조 이상)으로 분류하고, 등급 A는 출처별 허용 설정이 있을 때만 자동 발행한다. 기본값은 자동 발행 끔이다.
- [ ] SC7: 자동 발행도 기존 검증, 내용 해시, 원자 발행, 동시 발행 409, 철회 흐름을 그대로 사용하고, 승인자는 시스템 정책으로 기록한다. 조직 계약 가격은 자동 발행하지 않는다.
- [ ] SC8: `/api/catalog/current`는 가격 릴리스, 성능 스냅숏, GPU 가격 목록, 환율 개정, 모델 성능 스냅숏의 ID를 함께 반환하고, 60초 CDN 캐시를 적용한다.
- [ ] SC9: 열린 화면은 창 포커스 복귀와 10분 간격으로 현재 자료를 조회하고, ID가 바뀌면 새 버전 표지를 표시한다. 사용자가 선택할 때만 새 버전으로 전환하고, 입력을 자동으로 바꾸지 않는다.
- [ ] SC10: 가격 항목은 공급업체, 채널, 양자화, 서비스 등급, 리전, 가격 종류(목록가, 계약가, 집계기 경유)를 구분하고, 조건이 다른 가격을 같은 비교 행으로 합치지 않는다.
- [ ] SC11: 모델·가격 목록은 공급업체별 가격 비교표, 가격 확인일, 신선도 표지(30일 이내 최신, 31~90일 확인 필요, 90일 초과 오래됨)를 표시한다.
- [ ] SC12: 추론 API 1차 출처 12곳과 GPU 1~3순위 출처 13곳의 커넥터가 같은 커넥터 계약을 구현하고, 저장한 응답 fixture로 단위 변환과 구조 검사를 시험한다.
- [ ] SC13: 예약 수집은 출처 그룹별 작업 5개 내외로 나누고, 각 작업은 300초 안에서 실행하며, 일부 출처가 실패해도 마지막 발행 버전을 유지한다.
- [ ] SC14: 집계기 값은 원본으로 발행하지 않는다. 1차 출처가 없는 공급업체는 집계기 2곳 이상이 일치할 때만 '집계기 기준 가격'으로 표시하고, OpenRouter 가격은 'OpenRouter 경유 가격'으로 표시한다.
- [ ] SC15: 기존 공유 링크, 저장 개정본, 승인 예산, 보고서, 시나리오 형식 1~4의 계산 결과가 바뀌지 않고, 품질 명령 11개를 통과한다.

### Scope

| 구분 | 포함 | 제외(다른 계획에서 처리) |
| --- | --- | --- |
| 화면 즉시 수정 | UX-2, UX-3, UX-6, UX-7, UX-8, UX-11, UX-22, UX-27 | 모바일 재배치(UX-28, UX-30), 모델 설명 한국어화(UX-17) |
| 모델 성능 | Epoch AI 스냅숏 도구, Artificial Analysis 내부 교차 확인 도구, 모델 대응표, 성능 지표 계산, 모델 성능 비교 화면(N-11) | 조직 자체 품질 평가, 공급업체별 속도 측정 |
| 첫 방문·승인 출력 | 예시 조직 표지와 안내(N-9), 용어 설명(UX-19), 조합 격자 간소화(UX-20), 실험 예시 값(UX-21), 임원 요약 1쪽(N-7), 발표 보기(UX-32), 글자 크기(UX-29) | PDF 파일 생성 서버, 이메일 발송 |
| 자동 반영 | 변경 등급, 자동 발행 정책, 현재 자료 묶음, 새 버전 표지, 출처 그룹별 예약 수집 | 실시간 푸시(SSE, WebSocket), 워크플로 엔진 |
| 공급업체별 가격 | 가격 차원 확장, 공급업체별 비교표(N-1), 신선도(N-2), 결론 영향 표시(N-4), 추론 API·GPU 임대 커넥터, 집계기 교차 검증 | 공급업체 계약가 자동 수집, 유료 가격 API(gpus.io) |
| 2C에 남기는 범위 | 없음 | 수동 수집·검토·발행(2C 단계 2), HTTP 기준정보와 형식 5(2C 단계 3), 수집 실행·lease·Cron 인증(2C 단계 4), InferenceX DB 이전(2C 단계 5), 환율(2C 단계 6), 실적(2C 단계 7) |

#### 2C 계획에서 변경하는 결정

| 2C 항목 | 기존 내용 | 2D의 변경 | 근거 |
| --- | --- | --- | --- |
| K4, SC14, 범위 제외 '자동 가격 승인' | 수집은 후보만 만들고, 모든 발행은 사람이 승인한다 | 등급 A만 출처별 허용 설정이 있을 때 자동 발행한다. 기본값은 끔이다 | E1 |
| D5, SC15, Task 4.18 | 하루 1회 예약 작업 1개 | 출처 그룹별 일일 작업 5개 내외 | E3 |
| 저장 용량과 한도의 '일일 공개 출처 8개' | 등록 출처 8개, 동시 통신 2개 | 출처 25개 이상, 그룹별 예산으로 관리 | E4 |
| 공급업체 범위 | OpenRouter, AWS, Azure, OpenAI·Anthropic 가격 페이지 | 추론 API 1차 12곳, GPU 1~3순위 13곳, 집계기 교차 검증 | E4, E5 |
| 3-2의 현재 버전 응답 `no-store` | 캐시하지 않는다 | 현재 자료 묶음에 60초 CDN 캐시 | E10 |
| 단계 순서 | 단계 5는 단계 4 뒤 | 단계 5는 단계 3 완료 뒤 단계 4와 병행할 수 있다 | E11 |
| 하드웨어 비교 공유 주소(2C-H) | 스냅숏 ID를 기록하지 않고 최신 스냅숏으로 계산한다 | 스냅숏 ID를 기록하고, 최신 전환은 사용자가 선택한다(2C 단계 5에서 적용) | E12 |

계획을 승인하면, 2C 계획의 Key Decisions, Success Criteria, 단계 4·5 절, Notes & Learnings에 위 변경을 기록하고, 2D 계획과 함께 커밋한다.

### 확정한 사용자 결정(2026-09-30)

사용자는 검토 문서의 결정 항목 E1~E14에서 권장안 전체를 채택했다. E6의 RunPod GraphQL은 약관의 자동 수집 제한 조항 때문에 제외한다.

| ID | 결정 |
| --- | --- |
| E1 | 등급 A만 출처별 명시 허용으로 자동 발행하고, 기본값은 끔이다 |
| E2 | 자동 발행은 변경 폭 5% 이하, 급변은 30% 이상, 한 실행의 A 변경이 20%를 넘으면 B로 올린다 |
| E3 | 출처 그룹별 일일 예약 작업 5개 내외 |
| E4 | 추론 API 1차 12곳과 GPU 1~3순위 13곳부터 연결하고, 나머지는 교차 검증과 수동 입력 |
| E5 | 집계기는 교차 검증에만 사용하고, OpenRouter 가격은 'OpenRouter 경유 가격'으로 표시 |
| E6 | Vast.ai, gpus.io, RunPod GraphQL은 사용하지 않는다 |
| E7 | Artificial Analysis 키는 사용자가 계획 승인 뒤 발급한다. Together, Fireworks, Lambda, Google Cloud 키는 선택이다 |
| E8 | CSP 목록가를 '목록가'로 구분하고, 기본 가격은 Neocloud와 CSP로 나눈 중앙값을 검토한다 |
| E9 | 열린 화면은 포커스 복귀와 10분 간격으로 조회하고, 사용자가 선택할 때 전환한다 |
| E10 | 현재 자료 응답에 60초 CDN 캐시를 적용한다 |
| E11 | 2C 단계 5는 2C 단계 3 완료 뒤 2C 단계 4와 병행할 수 있다 |
| E12 | 하드웨어 비교 공유 주소에 스냅숏 ID를 기록한다 |
| E13 | 계획 형식은 새 계획 문서(2D)다. 화면 즉시 수정은 2C 단계 2 전에 진행한다 |
| E14 | 모델 성능 비교 화면을 별도 화면으로 추가하고, 번들 스냅숏으로 먼저 구현한다 |

### 승인에서 확정한 결정(2026-09-30)

사용자는 2026-09-30에 계획을 승인하면서 F1~F4의 권장안을 선택했다.

| ID | 결정할 내용 | 권장안 | 영향 |
| --- | --- | --- | --- |
| F1 | 작업 브랜치 | 2D 단계가 2C 단계 사이에 들어가므로, 기존 작업 브랜치 `codex/phase2c-data-integration`을 계속 사용한다 | 새 브랜치를 만들면 2C와 2D의 병합 순서를 따로 관리해야 한다 |
| F2 | 모델 성능 스냅숏의 저장 위치 | InferenceX와 같이 1차는 번들 JSON(`src/infrastructure/reference-data/model-benchmarks/`)으로 저장한다. 다만 2-0에서 Data Platform Terms가 저장·공개 표시를 제한하면, DB 저장과 서버 응답으로 바꾼다 | 번들 저장은 갱신에 커밋과 배포가 필요하다. 단계 7에서 예약 수집으로 이전한다 |
| F3 | 품질 등급 표시 방식 | 산점도에서 등급을 점 색으로 표시하고, 등급 경계선은 그리지 않는다. 같은 등급 안의 지수 차이와 등급 간 역전은 정보 표시로 알린다 | 등급 기준을 지수 구간으로 바꾸려면 별도 결정이 필요하다 |
| F4 | 임원 요약 1쪽의 출력 방식 | 인쇄용 화면(`/report/brief`)과 브라우저 인쇄 기능을 사용한다. 서버 PDF 생성은 추가하지 않는다 | PDF 파일을 직접 내려받으려면 서버 렌더링 의존성이 필요하다 |

2-0 결과(2026-09-30): Artificial Analysis 약관이 공개 표시와 DB 저장 대안을 모두 허용하지 않으므로, F2의 번들 JSON 저장 방식은 유지하고 자료 출처를 Epoch AI(CC BY 4.0)로 바꿨다. 번들 경로는 같다(`src/infrastructure/reference-data/model-benchmarks/`).

## Architecture Decisions (Clean Architecture)

### Layer Mapping for This Feature

| Layer | Components | Responsibility |
| --- | --- | --- |
| Domain | `ModelQualityMetrics`, `workloadBlendedPrice`, `qualityPerCost`, `paretoFrontier`, `responseCompletionTime`, `ChangeClassification`, `ChangeDetectionPolicy`, `AutoPublishPolicy`, `PriceFreshness`, `VendorPriceKey`(공급업체·채널·양자화·서비스 등급·리전·가격 종류) | 성능 지표 계산, 변경 등급 판정, 자동 발행 조건, 신선도, 가격 비교 키 |
| Application | `CompareModelPerformance`, `ModelPerformanceRepository` 포트, `ClassifyCandidates`, `AutoPublishChangeSet`, `ResolveCurrentDataBundle`, `CompareVendorPrices`, `SourceConnector` 계약, `SourceRegistry` 포트 | 성능 비교 DTO, 후보 분류와 시스템 발행, 현재 자료 묶음, 공급업체별 비교 |
| Infrastructure | `EpochBenchmarkConnector`(Node 전용), Artificial Analysis 내부 교차 확인 도구, 성능 스냅숏 CLI, `JsonModelPerformanceRepository`, 추론 API·GPU 임대 커넥터, 집계기 교차 검증 어댑터, 출처 그룹별 Cron Route, `HttpCurrentDataRepository` | 외부 API 조회, 원문 검증, 번들 JSON과 DB 읽기, 예약 실행 |
| Presentation | 모델 성능 비교 화면, 산점도(ECharts 동적 로드), 공급업체별 비교표, 신선도 표지, 새 버전 표지, 첫 방문 안내, 임원 요약, 화면 즉시 수정 항목 | 입력과 출력의 변환, 상태 표시, 출처 표시 |

### 기존 코드의 연결 지점

| 파일 | 현재 역할 | 이 계획의 변경 |
| --- | --- | --- |
| `src/presentation/components/assumption-list.tsx` | 확인이 필요한 가정 표 | 결론 영향 열 이름과 필요 예산 가정 범위(UX-3) |
| `src/presentation/components/hardware-comparison-screen.tsx` | 하드웨어 조건, 곡선, 운영점 값 | 선택 상자 폭(UX-6), 추정값 대안 분리(UX-7), 결론 문장(UX-8) |
| `src/presentation/components/crossover-chart.tsx` | 전환 지점 그래프 | 선 이름 겹침 해소(UX-11) |
| `src/presentation/components/report-view.tsx` | 검토 보고서 | 결론 통합과 금액 반올림(UX-2), 임원 요약 1쪽(N-7) |
| `src/app/layout.tsx`, `src/presentation/components/app-shell.tsx` | 앱 틀과 탐색 | 본문 바로가기(UX-27), 새 버전 표지 위치 |
| `src/app/not-found.tsx`(신규) | 없음 | 한국어 404와 플랫폼 경로 안내(UX-22) |
| `src/presentation/components/catalog-screen.tsx` | 모델·가격 목록 | 공급업체별 비교표, 신선도, 검색과 정렬(UX-13~15) |
| `src/presentation/components/context-bar.tsx` | 머리글의 기준정보·가격 기준 | 가격 확인일, 새 버전 표지, 결론 영향 건수(N-4) |
| `src/presentation/components/nav-rail.tsx`, `copy.ts` | 메뉴와 문구 | '모델 성능 비교' 메뉴와 문구 |
| `src/infrastructure/config/container.ts`, `server-container.ts` | 브라우저·서버 구성 루트 | 성능 저장소, 현재 자료 저장소, 커넥터 등록부 |
| `src/infrastructure/http/routes/catalog.ts` | 현재 버전과 릴리스 응답 | 현재 자료 묶음과 캐시 헤더 |
| `src/infrastructure/db/schema/publication.ts` | 개정, manifest, 포인터, 출처 등록 | 변경 등급 열, 가격 차원 열, 자동 발행 기록(2C 단계 2의 0008 뒤 새 마이그레이션) |
| `vercel.json` | 빌드 명령 | 출처 그룹별 예약 작업 |

### Key Decisions

| Decision | Rationale | Trade-offs |
| --- | --- | --- |
| L1 모델 성능은 품질 지수만 외부 자료를 쓰고, 가격은 대시보드 발행 가격을 쓴다 | Artificial Analysis 무료 API는 모델마다 대표 가격 1개만 제공한다. 발행 가격을 쓰면 같은 모델을 공급업체별 점으로 비교할 수 있다 | 모델 대응표(대시보드 모델 ID와 Artificial Analysis slug)를 관리해야 한다 |
| L2 혼합 단가는 업무별 토큰 비율로 계산한다 | 고정 비율(3:1)은 업무마다 다른 입력·출력 비율을 반영하지 못한다 | 같은 모델도 업무에 따라 순위가 바뀌므로, 화면에 기준 업무를 표시한다 |
| L3 성능 스냅숏은 서버 측 CLI로 수집하고 번들 JSON으로 저장한다(F2) | 키를 브라우저에 두지 않고, 문서가 응답 캐시를 요구한다. InferenceX와 같은 방식이다 | 갱신에 커밋과 배포가 필요하므로, 단계 7에서 예약 수집으로 옮긴다 |
| L4 자동 발행은 기존 발행 유스케이스를 재사용한다 | 해시, 동시성, 원자성, 철회 규칙을 새로 만들지 않는다 | 시스템 승인자를 감사 기록에 추가해야 한다 |
| L5 현재 자료 묶음 1개로 여러 자료의 ID를 반환한다 | 화면이 한 번의 조회로 새 버전 여부를 판단한다. 요청 수와 DB compute가 줄어든다 | 자료 종류가 늘면 응답 형식을 확장해야 한다 |
| L6 새 버전은 표지로만 알리고 자동 전환하지 않는다 | 열린 입력과 계산 결과를 사용자 모르게 바꾸지 않는다(2C FL05) | 사용자가 전환해야 새 가격을 사용한다 |
| L7 커넥터는 공급업체마다 1개 모듈이고, 등록부가 `connectorType`으로 선택한다 | 공급업체 추가가 도메인과 발행 흐름을 바꾸지 않는다. 사용자 입력으로 주소를 선택하지 않는다 | 공급업체마다 fixture와 단위 변환 시험이 필요하다 |
| L8 집계기는 교차 검증 결과만 저장하고, 발행 후보를 만들지 않는다 | 집계기 값에는 계약가, 시간대 기본값, 오류값이 섞일 수 있다 | 1차 출처가 없는 공급업체는 '집계기 기준 가격'으로만 표시한다 |
| L9 산점도는 기존 ECharts 의존성을 재사용하고, 성능 화면에서만 동적으로 불러온다 | 새 의존성을 추가하지 않고, 공개 초기 JS를 늘리지 않는다 | 산점도 모듈 등록으로 동적 청크 크기가 늘어나므로, 증가량을 기록한다 |
| L10 웹 스크래핑은 Scrapling을 사용한다(2026-10-03 사용자 결정) | 기존 HTML 가격표 수집기 8개도 Python 함수로 전환하고, 기존 단위 검증·원문·발행 절차를 재사용한다 | Python 함수의 로컬 구현과 운영 반영 확인을 구분한다. [7-6~7-8 후속 계획](PLAN_scrapling-integration.md)을 따른다 |

### 전체 처리 흐름

1. 관리자가 로컬에서 `pnpm models:snapshot`을 실행한다. 도구는 Epoch AI의 공개 벤치마크 자료를 서버 측에서 조회하고, 스키마를 검증한 뒤 번들 JSON과 요약을 생성한다. 관리자는 요약을 검토하고 커밋한다.
2. 모델 성능 비교 화면은 성능 스냅숏, 모델 대응표, 발행 가격, 업무 조건으로 지표를 계산한다.
3. 2C 단계 4의 수집 실행과 2D 단계 7의 커넥터가 출처 그룹별 예약 작업으로 후보를 만든다. 후보는 변경 등급으로 분류되고, 등급 A이면서 출처가 자동 발행을 허용하면 시스템 정책으로 발행되며, 나머지는 가격 발행자의 검토를 기다린다.
4. 발행이 끝나면 현재 자료 묶음의 ID가 바뀐다. 새 화면은 새 ID를 사용하고, 열린 화면은 다음 조회에서 새 버전 표지를 표시한다.
5. 저장 시나리오는 기존 2C 규칙대로 알림과 가격 전용 복제로만 새 자료를 사용한다.

## Dependencies

### Required Before Starting

- [x] 사용자의 이 계획 승인과 F1~F4 결정(2026-09-30)
- [x] 계획 승인 뒤 HANDOVER, AGENTS.md, 2C 계획의 Notes & Learnings에 2D 계획의 삽입과 변경 결정을 기록하고, 계획 문서와 함께 커밋한다
- [x] 작업 브랜치의 품질 명령 통과(시작 기록, Notes 참고)
- [ ] 단계 2 시작 전: 사용자의 Artificial Analysis 키 발급, Data Platform Terms 확인(2-0), `.env.local` 등록(키 값은 채팅과 커밋에 포함하지 않는다)
- [x] 단계 5 시작 전: 2C 단계 2 완료(2026-09-30 로컬 구현·품질 명령 기준, 운영 확인은 2C 계획에서 추적)
- [ ] 단계 6 시작 전: 2C 단계 3 완료
- [ ] 단계 7 시작 전: 2C 단계 4의 4-1(안전한 HTTP), 4-5(실행·lease·재개), 4-6(Cron 인증) 완료, 예약 작업 추가의 사용자 승인

### External Dependencies

- Epoch AI 벤치마크 자료(`https://epoch.ai/data/benchmark_data.zip`, 인증 없음, CC BY 4.0, 출처 표시 필수). Artificial Analysis API(`https://artificialanalysis.ai/api/v2/data/llms/models`, `x-api-key` 헤더, 하루 1,000회)는 내부 교차 확인에만 사용한다. 새 패키지는 추가하지 않고, Node의 `fetch`와 기존 `zod`를 사용한다.
- 추론 API 1차 출처 12곳: AWS Price List(Bedrock 2개 오퍼), Azure Retail Prices, OCI 가격 API, DeepInfra·Novita·Cerebras·SambaNova 모델 목록 API, OpenAI·Anthropic·Google Gemini·xAI·Cloudflare 문서의 Markdown 변형.
- GPU 1~3순위 출처 13곳: OCI, Azure, AWS(콘솔용 가격 파일), Verda, Vultr, CoreWeave, Nebius, Crusoe, DigitalOcean, Hyperstack, Hot Aisle, Google Cloud(HTML), RunPod 가격 페이지(HTML, GraphQL은 사용하지 않음).
- 교차 검증: OpenRouter `/api/v1/models`와 엔드포인트 API, models.dev `api.json`, LiteLLM 가격 JSON(MIT), Shadeform 인스턴스 유형 API.
- 기존 의존성 ECharts 6.1.0(산점도 모듈 추가 등록).

## 도메인 규칙

### 모델 성능 지표

| 지표 | 계산 규칙 |
| --- | --- |
| 업무 기준 혼합 단가(USD/1M 토큰) | (입력 토큰 × 입력 단가 + 출력 토큰 × 출력 단가) ÷ (입력 토큰 + 출력 토큰). 업무의 반복 배수는 입력 토큰과 출력 토큰에 같은 비율로 적용되므로 혼합 단가에 영향을 주지 않는다 |
| 요청 1건 비용 | 반복 배수 × (입력 토큰 × 입력 단가 + 출력 토큰 × 출력 단가) ÷ 1,000,000 |
| 품질 대비 비용 | 선택한 지수 ÷ 업무 기준 혼합 단가. 단가가 0이거나 미산정이면 계산하지 않는다 |
| 응답 완료 시간 | 첫 토큰 지연 + 출력 토큰 ÷ 출력 속도. 속도 값이 없으면 계산하지 않고, 공개 출처에 속도 값이 없으므로 공개 화면에 표시하지 않는다 |
| 자체 운영 품질 대비 비용 | 선택한 지수 ÷ 하드웨어 비교의 운영점 기준 1M 토큰 비용. 공개 가중치이면서 InferenceX 측정이 있는 모델만 계산한다 |
| 파레토 선 | 혼합 단가가 같거나 낮고 지수가 같거나 높으면서 둘 중 하나가 더 좋은 다른 점이 없는 점의 집합. 단가와 지수가 모두 같은 점은 함께 포함한다 |

지수 값은 스냅숏의 원래 소수 값을 사용하고, 화면 표시용 반올림 값을 계산에 사용하지 않는다. 벤치마크 점수는 Epoch AI가 수집하거나 측정한 평가 결과이며 조직의 업무 품질과 다를 수 있으므로, 화면과 보고서에 이 제한을 표시한다.

### 변경 등급

| 변경 종류 | 판정 기준 | 등급 |
| --- | --- | --- |
| 변경 없음 | 정규 내용 해시가 같다 | 기록만 한다 |
| 소폭 가격 변경 | 같은 단위와 조건, 변경 폭 5% 이하, 근거 원문과 파서 버전 정상 | A |
| 성능 측정 추가 | 새 측정일의 곡선 추가, 기존 곡선 유지 | A |
| 환율 새 영업일 값 | 같은 제공자와 기준일 규칙 | A |
| 중간 가격 변경 | 5% 초과 30% 미만 | B |
| 신규 SKU·모델 | 모델 대응이 정확하면 B, 없으면 보류 | B 또는 보류 |
| 급변 | 30% 이상, 무료에서 유료, 유료에서 무료 | C |
| 단위·조건·통화 변경 | 단위 해석 규칙이 다르거나 새 과금 조건 | C, 우회 불가 |
| 사라짐 | 이전 항목이 응답에 없다. 연속 3회면 중단 후보 | C, 자동 삭제 금지 |
| 이상치 | 같은 출처의 다른 리전·채널 중앙값 대비 3배 이상 또는 1/3 이하, 음수 | C |
| 구조 이상 | 스키마 위반, 행 수 50% 이상 감소, 빈 응답 | 실행 실패, 후보 없음, 포인터 유지 |

한 실행에서 A 변경이 전체 항목의 20%를 넘으면 모두 B로 올린다. 조직 범위 가격은 등급과 관계없이 자동 발행하지 않는다.

### 공급업체별 가격 비교 키

비교 행은 모델(또는 GPU), 공급업체, 채널(직판, CSP 관리형, 집계기 경유), 양자화, 서비스 등급(standard, batch, priority, flex), 리전, 가격 종류(목록가, 계약가, 집계기 기준)가 모두 같을 때만 합친다. GPU 가격은 GPU당 시간 가격으로 정규화하고, 인스턴스 가격은 GPU 수로 나누며, Azure 예약 가격은 기간 총액을 8,760시간 또는 26,280시간으로 나눈다. 정규화 전 원문 값과 단위는 근거에 보관한다.

### 가격 신선도

가격 확인일은 수집 또는 수동 확인의 조회일이다. 확인일로부터 30일 이내는 '최신', 31~90일은 '확인 필요', 90일 초과는 '오래됨'으로 표시한다. 선택 조합의 머리글은 사용한 가격 중 가장 오래된 확인일을 표시한다.

## Test Strategy

**TDD Principle**: 각 하위 단계는 실패하는 테스트를 먼저 작성하고, 같은 테스트를 통과하는 최소 구현을 추가한다.

| Test Type | Coverage Target | Purpose |
| --- | --- | --- |
| Unit(도메인) | 90% 이상 | 성능 지표, 파레토 선, 변경 등급, 자동 발행 조건, 신선도, 가격 비교 키 |
| Unit(애플리케이션) | 90% 이상 | 성능 비교, 후보 분류, 시스템 발행, 현재 자료 묶음, 공급업체별 비교 |
| Integration | 어댑터 80% 이상 | Epoch AI와 커넥터 25곳의 응답 fixture 계약, 단위 변환, 구조 검사, 캐시 헤더 |
| Component | 주요 상태 | 성능 화면, 비교표, 신선도·새 버전 표지, 첫 방문 안내, 임원 요약 |
| E2E | 핵심 흐름 | 성능 화면에서 모델을 조합에 적용, 새 버전 표지와 전환, 공급업체 가격으로 계산 |

고정값 시험은 조사에서 확인한 실제 값을 사용한다. 예를 들어 gpt-oss-120b의 DeepInfra 가격은 입력 $0.037, 출력 $0.17(USD/1M)이고, API 응답의 `cents_per_input_token`을 USD/1M으로 변환한 값과 같아야 한다. 또한 Azure Standard_ND96isr_H100_v5 eastus 온디맨드 $98.32/시간은 GPU당 $12.29/시간이어야 한다.

## Implementation Phases

### 단계 구성

| 단계 | 이름 | 핵심 결과 | 수행 시점 | 예상 시간 |
| :-: | --- | --- | --- | :-: |
| 1 | 화면 판단 오류 수정과 기본 접근성 | UX-2, UX-3, UX-6, UX-7, UX-8, UX-11, UX-22, UX-27 | 2C 단계 2 전 | 6~9시간 |
| 2 | 모델 성능 스냅숏과 지표 | Epoch AI 도구, 모델 대응표, 지표 계산 | 2C 단계 2 전 | 8~12시간 |
| 3 | 모델 성능 비교 화면 | 산점도, 파레토 선, 지표 표, 조합 적용 | 2C 단계 2 전 | 10~14시간 |
| 4 | 첫 방문 안내와 승인 출력 | N-9, UX-19~21, N-7, UX-32, UX-29 | 2C 단계 2 전 또는 병행 | 10~14시간 |
| 5 | 변경 등급과 자동 발행 | 분류 규칙, 자동 발행 정책, 가격 차원 확장 | 2C 단계 2 뒤 | 10~14시간 |
| 6 | 현재 자료 묶음과 가격 화면 | 새 버전 표지, 신선도, 공급업체별 비교표, 결론 영향 | 2C 단계 3 뒤 | 14~20시간 |
| 7 | 공급업체 수집 확장과 예약 실행 | 커넥터 25곳, 교차 검증, 출처 그룹별 Cron, 성능 스냅숏 자동 수집 | 2C 단계 4 뒤 | 20~28시간 |

예상 합계는 78~111시간이다. 전체 순서는 2D 단계 1~4, 2C 단계 2, 2D 단계 5, 2C 단계 3, 2D 단계 6, 2C 단계 4(단계 5 병행), 2D 단계 7, 2C 단계 6~7이다.

---

### Phase 1: 화면 판단 오류 수정과 기본 접근성

**Goal**: 잘못된 판단으로 이어질 수 있는 표시와 기본 접근성 결함을 수정한다.
**Status**: Complete(2026-09-30 main e6b342d 운영 확인과 태그 push)

#### 1-1 결론 영향 표시와 필요 예산 범위(UX-3)

**RED**

- [x] Test 1.1: `test/unit/presentation/components/assumption-list.test.tsx`. 열 이름이 '배포 방식 결론 변경'이고, 변화 폭이 있는 가정도 결론이 바뀌지 않으면 '변경 없음'으로 표시해야 한다.
- [x] Test 1.2: `test/unit/presentation/components/kpi-strip.test.tsx`. 필요 예산 카드가 가정 범위(최소~최대)를 표시해야 한다. 범위는 기존 민감도 결과에서 계산한다.

**GREEN**

- [x] Task 1.3: 가정 표의 열 이름과 문구, 필요 예산 카드의 범위 표시를 추가한다.

**REFACTOR**

- [x] Task 1.4: 보고서의 같은 표와 문구를 같은 뷰 모델로 통일한다.

#### 1-2 하드웨어 비교의 추정값 분리와 결론 문장(UX-6, UX-7, UX-8)

**RED**

- [x] Test 1.5: `test/unit/presentation/components/hardware-comparison-screen.test.tsx`. 추정 처리량 대안은 측정값 목록의 순위에 포함되지 않고 '추정값 대안' 구역에 표시되어야 한다. 화면 상단에 같은 등급 API와 최저 GPU의 비교 문장이 표시되어야 한다.
- [x] Test 1.6: 같은 파일. 모델과 측정 길이의 선택 값 전체가 조건 요약 줄에 표시되어야 한다.

**GREEN**

- [x] Task 1.7: 목록을 측정값과 추정값으로 나누고, 결론 문장과 조건 요약 줄을 추가한다. 선택 상자의 최소 폭을 조정한다.

**REFACTOR**

- [x] Task 1.8: 결론 문장 구성을 `hardware-screen-state`의 뷰 모델로 이동한다.

#### 1-3 보고서 결론 통합, 그래프 선 이름, 404, 본문 바로가기(UX-2, UX-11, UX-22, UX-27)

**RED**

- [x] Test 1.9: `test/unit/presentation/components/report-view.test.tsx`. 결론은 1개이고, 추천 조합과의 차이는 '추가 절감 기회'로 구분되며, 요약 표 금액은 천 달러 단위로 반올림되어야 한다.
- [x] Test 1.10: `test/unit/presentation/components/crossover-chart.test.tsx`. 선 이름의 세로 간격이 최소 간격 이상이어야 한다.
- [x] Test 1.11: `test/unit/presentation/components/app-shell.test.tsx`와 E2E. 첫 Tab 초점이 '본문으로 이동' 링크이고, 알 수 없는 경로는 한국어 404와 요약 화면 이동 버튼을 표시해야 한다.

**GREEN**

- [x] Task 1.12: 보고서 결론 구성, 선 이름 배치, `not-found.tsx`, 본문 바로가기를 추가한다.

**REFACTOR**

- [x] Task 1.13: 금액 반올림 규칙을 `format` 뷰 모델의 옵션으로 통일한다.

#### Quality Gate

- [x] 품질 명령 11개 통과, 5개 해상도 캡처 검토
- [x] 기존 공유 링크와 저장 보고서가 오류 없이 열린다
- [x] 키보드만으로 본문 첫 버튼까지 Tab 2회 이하로 도달한다

**Rollback**: 1-1~1-3의 커밋을 되돌린다. 계산 결과와 저장 형식은 바뀌지 않는다.

---

### Phase 2: 모델 성능 스냅숏과 지표

**Goal**: Epoch AI의 공개 벤치마크 자료(CC BY 4.0)를 출처와 함께 번들 스냅숏으로 준비하고, 성능 지표를 도메인 규칙으로 계산한다. Artificial Analysis 자료는 저장소에 커밋하지 않는 로컬 폴더에서 내부 교차 확인에만 사용한다.
**Status**: Complete(2026-09-30 main e6b342d 운영 확인과 태그 push)
**선행 조건**: 2-0 확인(2026-09-30 완료)

#### 2-0 이용 조건과 모델 대응표 확인(사용자 확인)

- [x] Task 2.0a: Artificial Analysis의 Data Platform Terms를 확인했다. 약관은 무료 등급에도 적용되고, 원자료를 고객용 대시보드에 표시하는 것(2.4(c)), 다른 출처 자료와 결합해 제3자에게 제공하는 것(2.4(d)), 모델이나 공급업체 선택 안내 제품에 사용하는 것(2.5)을 금지하며, 내부 사용만 허용한다. 따라서 F2의 공개 번들과 DB 저장 대안이 모두 약관을 충족하지 못한다. 공개 화면의 성능 출처는 Epoch AI 벤치마크 자료(CC BY 4.0, 출처 표시 필수)로 바꾸고, Artificial Analysis 자료는 로컬 내부 교차 확인에만 사용한다. 속도와 첫 토큰 지연은 공개 표시가 가능한 출처가 없으므로 공개 화면에 표시하지 않는다.
- [x] Task 2.0b: 현재 모델 목록 34개와 Epoch AI 모델 이름의 대응표를 작성했다(Notes의 대응표). 이름이 정확히 일치하는 24개만 대응하고, 나머지 10개는 '성능 자료 없음'으로 둔다. 자체 운영 후보 중 모델 목록에 없는 Qwen3.5 397B-A17B는 후보 키(`qwen3.5`)로 대응한다.

#### 2-1 조회 어댑터와 스냅숏 스키마

**RED**

- [x] Test 2.1: `test/unit/infrastructure/ingestion/epoch-zip-csv.test.ts`. 압축 파일에서 지정한 항목(저장 방식과 deflate 방식)을 읽고, 없는 항목과 손상된 파일을 오류로 거부하며, 따옴표와 쉼표와 줄바꿈이 있는 CSV 필드를 읽어야 한다.
- [x] Test 2.1b: `test/unit/infrastructure/ingestion/epoch-connector.test.ts`. 저장한 압축 파일 fixture에서 ECI 표와 벤치마크 표를 읽고 조회 기록(주소, 상태, 응답 크기, 조회 시각, 내용 해시)을 반환하며, HTTP 오류, 크기 한도 초과, 필수 열 누락을 오류로 거부해야 한다.
- [x] Test 2.2: `test/unit/infrastructure/reference-data/model-performance-snapshot-schema.test.ts`. 필수 필드 누락, 음수, 범위 밖 점수(벤치마크 정답률 0~1), 신뢰 구간 역전, 중복 모델을 거부해야 한다.
- [x] Test 2.2b: `test/unit/infrastructure/ingestion/epoch-build-snapshot.test.ts`. 대응표의 모델만 스냅숏에 포함하고, 대응하지 않는 모델과 자료가 없는 모델을 사유와 함께 기록하며, 출처 표시 문구와 사용 허가 조건을 기록해야 한다.

**GREEN**

- [x] Task 2.3: `EpochBenchmarkConnector`(Node 전용), 압축 파일과 CSV 읽기 모듈, zod 스키마, `pnpm models:snapshot` CLI를 추가한다. CLI는 스냅숏 JSON과 요약(모델 수, 제외 사유, 조회일)을 생성한다.
- [x] Task 2.3b: `pnpm models:cross-check` 도구를 추가한다. 도구는 Artificial Analysis 응답을 저장소에 커밋하지 않는 `.data/artificial-analysis/`에 저장하고, 대응 모델의 Epoch ECI 순서와 Artificial Analysis 지능 지수 순서가 반대인 쌍을 출력한다. 키 값은 출력하지 않는다.

**REFACTOR**

- [x] Task 2.4: InferenceX 스냅숏 도구와 공통인 JSON 파일 쓰기와 조회 제한 코드를 공통 모듈로 추출한다.

#### 2-2 성능 저장소와 모델 대응

**RED**

- [x] Test 2.5: `test/integration/infrastructure/json-model-performance-repository.test.ts`. 스냅숏 ID로 조회하고, ID가 없으면 최신을 반환하며, 대응표에 없는 모델은 빈 값을 반환해야 한다.

**GREEN**

- [x] Task 2.6: `ModelPerformanceRepository` 포트와 번들 저장소, 대응표 파일을 추가하고, 구성 루트에 등록한다.

**REFACTOR**

- [x] Task 2.7: 스냅숏 불러오기 목록을 스냅숏 ID 문자열 키로 고정한다(2C-H 7-3의 규칙과 같다).

#### 2-3 성능 지표 도메인 규칙

**RED**

- [x] Test 2.8: `test/unit/domain/services/model-performance.test.ts`. 업무 기준 혼합 단가, 요청 1건 비용, 품질 대비 비용, 응답 완료 시간, 파레토 선을 고정값으로 검증한다. 단가 0, 미산정, 속도 없음은 계산하지 않아야 한다.

**GREEN**

- [x] Task 2.9: `src/domain/services/model-performance.ts`에 계산 함수를 추가한다. `Decimal`을 사용하고 외부 패키지를 가져오지 않는다.

**REFACTOR**

- [x] Task 2.10: 기존 요청 1건당 비용 계산과 공통 부분을 정리하고, 같은 입력에서 같은 값을 반환하는지 확인한다.

#### Quality Gate

- [x] 품질 명령 11개 통과
- [x] 키 값이 저장소, 번들, 로그, 테스트 fixture에 없다
- [x] 스냅숏의 조회일, 요청 주소, 응답 크기, 확인한 필드를 기록했다

**Rollback**: 스냅숏 파일과 2-1~2-3의 커밋을 되돌린다. 기존 계산은 성능 자료를 사용하지 않으므로 영향이 없다.

---

### Phase 3: 모델 성능 비교 화면

**Goal**: 모델 성능과 비용을 한 화면에서 비교하고, 선택한 모델을 업무별 조합에 적용한다(N-11).
**Status**: Complete(2026-09-30 main e6b342d 운영 확인과 태그 push)

#### 3-1 성능 비교 유스케이스

**RED**

- [x] Test 3.1: `test/unit/application/use-cases/compare-model-performance.test.ts`. 업무를 선택하면 모델별(공급업체별 가격이 있으면 공급업체별) 점, 파레토 여부, 선택 조합 포함 여부, 등급, 성능 자료 없음 목록을 반환해야 한다. 등급 간 역전(낮은 등급 모델의 지수가 높은 등급 모델보다 높음)을 정보 항목으로 반환해야 한다.

**GREEN**

- [x] Task 3.2: `CompareModelPerformance`와 DTO를 추가한다.

**REFACTOR**

- [x] Task 3.3: 모델 목록 화면과 공통인 가격 해석을 공통 함수로 추출한다.

#### 3-2 산점도와 화면

**RED**

- [x] Test 3.4: `test/unit/presentation/view-models/model-scatter-chart.test.ts`. 축, 점, 파레토 선, 등급 색, 선택 모델 강조, 정보 상자(지표, 가격 출처, 성능 출처와 조회일)의 설정을 검증한다.
- [x] Test 3.5: `test/unit/presentation/components/model-performance-screen.test.tsx`. 업무와 지수 선택, 표 정렬과 필터(공개 가중치, 공급업체), 표 보기 전환, 출처 링크, 벤치마크 제한 문구를 검증한다.

**GREEN**

- [x] Task 3.6: `/models` 화면, 메뉴, 산점도(ECharts 산점도 모듈 동적 로드), 지표 표를 추가한다.

**REFACTOR**

- [x] Task 3.7: 하드웨어 곡선 그래프와 공통인 ECharts 연결 코드를 정리하고, 동적 청크 증가량을 기록한다.

#### 3-3 조합 적용, 자체 운영 지표, 캡처와 E2E

**RED**

- [x] Test 3.8: E2E `model-performance.spec.ts`. 모델을 선택해 '업무별 조합에 적용'을 누르면 조합 화면에 반영되고, 공유 링크로 화면 상태가 복원되어야 한다.
- [x] Test 3.9: 같은 유스케이스 시험. 공개 가중치 모델이면서 InferenceX 측정이 있으면 자체 운영 품질 대비 비용을 반환해야 한다.

**GREEN**

- [x] Task 3.10: 조합 적용 연결, 자체 운영 지표(하드웨어 비교 서비스 재사용), 공유 상태를 추가한다.

**REFACTOR**

- [x] Task 3.11: `pnpm check:static`에 성능 화면의 ECharts 표지를 추가해 공개 초기 JS에 포함되지 않는지 검사한다.

#### Quality Gate

- [x] 품질 명령 11개 통과, 5개 해상도 캡처 검토
- [x] 그래프 라이브러리가 공개 초기 JS에 포함되지 않는다
- [x] 모든 지표에 출처와 조회일이 표시된다

**Rollback**: `/models` 화면과 메뉴의 커밋을 되돌린다. 시나리오 형식은 바뀌지 않는다.

---

### Phase 4: 첫 방문 안내와 승인 출력

**Goal**: 첫 방문자가 자기 조건으로 계산을 시작하고, 승인자가 1쪽 요약을 제출할 수 있게 한다.
**Status**: Complete(2026-09-30 main e6b342d 운영 확인과 태그 push)

#### 4-1 예시 조직 표지, 조건 안내, 용어 설명(N-9, UX-18, UX-19)

**RED**

- [x] Test 4.1: `test/unit/presentation/components/decision-summary-screen.test.tsx`. 기본 시나리오이면 '예시 조직 기준' 표지와 3단계 안내가 표시되고, 사용자 입력이 있으면 표시되지 않아야 한다.
- [x] Test 4.2: `test/unit/presentation/components/term-tooltip.test.tsx`. 용어에 마우스를 올리거나 초점을 주면 설명이 표시되고, 키보드로 닫을 수 있어야 한다.

**GREEN**

- [x] Task 4.3: 표지, 안내, 용어 설명 구성 요소와 용어 사전(`copy.ts`)을 추가한다. 계산 실행 ID와 워크북 셀 주소는 근거 창과 보고서 부록으로 이동한다.

**REFACTOR**

- [x] Task 4.4: 용어 문구를 화면별 문구와 분리해 1곳에서 관리한다.

#### 4-2 조합 격자 간소화와 실험 예시 값(UX-20, UX-21)

**RED**

- [x] Test 4.5: `test/unit/presentation/components/mix-matrix.test.tsx`. 칸의 기본 표시는 금액과 표지만이고, 행별 최저 칸이 강조되며, 조작 안내가 격자 위에 있어야 한다.
- [x] Test 4.6: `test/unit/presentation/components/experiments-screen.test.tsx`. '예시 값으로 계산'을 누르면 예시 값이 적용되고, 결과에 '예시 값' 표지가 표시되어야 한다.

**GREEN**

- [x] Task 4.7: 격자 칸의 상세 문구를 선택 시 표시로 바꾸고, 실험 예시 값 적용 버튼을 추가한다.

**REFACTOR**

- [x] Task 4.8: 예시 값의 원본을 실험 입력 스키마의 예시 값과 같은 곳에서 읽도록 정리한다.

#### 4-3 임원 요약 1쪽, 발표 보기, 글자 크기(N-7, UX-32, UX-29)

**RED**

- [x] Test 4.9: `test/unit/presentation/components/report-brief.test.tsx`. 결론, 필요 예산, 절감액, 조건부 사유, 확정에 필요한 항목, 가격 확인일을 표시하고, 인쇄 스타일에서 A4 1쪽 높이를 넘지 않아야 한다.
- [x] Test 4.10: 발표 보기에서 결론, 필요 예산, 절감액, 결론이 달라지는 조건 4개만 큰 글자로 표시해야 한다.

**GREEN**

- [x] Task 4.11: `/report/brief` 화면과 인쇄 스타일, 발표 보기의 배치, 본문 최소 글자 크기 13px을 적용한다.

**REFACTOR**

- [x] Task 4.12: 보고서와 임원 요약이 같은 보고서 읽기 모델을 사용하도록 정리한다.

#### Quality Gate

- [x] 품질 명령 11개 통과, 5개 해상도 캡처와 인쇄 미리보기 캡처 검토
- [x] 기존 공유 링크, 저장 보고서, 공개 링크가 오류 없이 열린다

**Rollback**: 4-1~4-3의 커밋을 되돌린다. 저장 형식은 바뀌지 않는다.

---

### Phase 5: 변경 등급과 자동 발행

**Goal**: 수집 후보를 변경 등급으로 분류하고, 허용된 출처의 등급 A 변경을 시스템 정책으로 발행한다. 가격 항목의 비교 차원을 확장한다.
**Status**: In Progress
**선행 조건**: 2C 단계 2 완료(변경 세트, 검증, 승인, 발행, 철회)

#### 5-1 가격 비교 차원 확장

**RED**

- [x] Test 5.1: `test/unit/domain/value-objects/vendor-price-key.test.ts`. 공급업체, 채널, 양자화, 서비스 등급, 리전, 가격 종류 중 하나라도 다르면 다른 키여야 하고, 기존 가격 개정은 기본 차원(직판, 표준, 목록가)으로 읽혀야 한다.
- [x] Test 5.2: DB 통합 시험. 새 마이그레이션이 기존 2B·2C 자료에 적용되고, 기존 릴리스의 내용 해시가 바뀌지 않아야 한다.

**GREEN**

- [x] Task 5.3: `VendorPriceKey`와 가격 개정의 선택 차원 열, 마이그레이션을 추가한다.

**REFACTOR**

- [x] Task 5.4: 가격 선택 규칙(`price-selection`)이 새 키를 사용하도록 정리한다.

#### 5-2 변경 등급 분류

**RED**

- [x] Test 5.5: `test/unit/domain/policies/change-classification.test.ts`. 도메인 규칙 표의 변경 종류 11개와 경계값(5%, 30%, 20%, 연속 3회, 3배)을 검증한다.

**GREEN**

- [x] Task 5.6: `ChangeClassification`, `ChangeDetectionPolicy`, `ClassifyCandidates`를 추가하고, 2C의 검증 단계 뒤에 분류를 연결한다.

**REFACTOR**

- [x] Task 5.7: 2C의 급변 경고(30%)를 같은 정책 값으로 통일한다.

#### 5-3 자동 발행 정책과 기록

**RED**

- [x] Test 5.8: `test/unit/application/use-cases/auto-publish-change-set.test.ts`. 출처 허용이 없거나, 등급 B·C가 섞이거나, 조직 범위이면 발행하지 않아야 한다. 발행하면 승인자는 시스템 정책이고, 내용 해시가 검증·승인·발행에서 같으며, 동시 발행은 409여야 한다.
- [x] Test 5.9: 같은 파일. 자동 발행 뒤 철회하면 이전 버전으로 복귀해야 한다.

**GREEN**

- [x] Task 5.10: `AutoPublishPolicy`, `AutoPublishChangeSet`, 출처 설정의 `autoPublish`(기본 false), 감사 기록의 시스템 승인자를 추가한다.

**REFACTOR**

- [x] Task 5.11: 2C 발행 유스케이스와 중복된 검사를 제거하고, 같은 유스케이스를 호출하도록 정리한다.

#### Quality Gate

- [x] 품질 명령 11개 통과
- [x] 마이그레이션을 기존 자료에 적용하고, 롤백과 불변 조건을 확인했다
- [ ] 자동 발행 기본값이 끔인지 운영 설정에서 확인했다(main 반영 뒤 운영 DB에서 확인)

**Rollback**: 5-1~5-3의 커밋을 되돌리고, 마이그레이션은 되돌림 스크립트로 열을 제거한다. 자동 발행 기록이 있으면 철회 뒤 되돌린다.

---

### Phase 6: 현재 자료 묶음과 가격 화면

**Goal**: 발행한 자료를 배포 없이 화면에 반영하고, 새 버전과 가격 신선도, 공급업체별 가격을 표시한다.
**Status**: In Progress
**선행 조건**: 2C 단계 3 완료(HTTP 기준정보, 형식 5, 가격 변경 알림)

#### 6-1 현재 자료 묶음과 캐시

**RED**

- [x] Test 6.1: `test/unit/application/use-cases/resolve-current-data-bundle.test.ts`. 가격 릴리스, 성능 스냅숏, GPU 가격 목록, 환율 개정, 모델 성능 스냅숏의 ID를 반환하고, DB 장애 때 실제 사용한 대체 버전을 표시해야 한다.
- [x] Test 6.2: HTTP 통합 시험. 응답 헤더가 `s-maxage=60`과 `stale-while-revalidate`를 포함해야 한다.

**GREEN**

- [x] Task 6.3: `ResolveCurrentDataBundle`과 `/api/catalog/current` 응답 확장, `HttpCurrentDataRepository`를 추가한다.

**REFACTOR**

- [x] Task 6.4: 2C의 현재 버전 해석과 중복된 코드를 정리한다.

#### 6-2 새 버전 표지와 전환

**RED**

- [x] Test 6.5: `test/unit/presentation/state/current-data-watch.test.tsx`. 창 포커스 복귀와 10분 간격에 조회하고, ID가 바뀌면 표지를 표시하며, 사용자가 전환을 선택할 때만 새 버전을 적용해야 한다. 입력은 자동으로 바뀌지 않아야 한다.

**GREEN**

- [x] Task 6.6: 머리글의 새 버전 표지와 전환 확인 창(2C의 기존 창 재사용)을 추가한다.

**REFACTOR**

- [x] Task 6.7: 조회 주기와 캐시 시간을 설정 값 1곳에서 관리한다.

#### 6-3 신선도, 공급업체별 비교표, 결론 영향

**RED**

- [x] Test 6.8: `test/unit/domain/services/price-freshness.test.ts`. 30일, 31일, 90일, 91일의 경계를 검증한다.
- [x] Test 6.9: `test/unit/application/use-cases/compare-vendor-prices.test.ts`. 같은 모델의 공급업체별 행을 비교 키로 구분하고, 최저가와 현재 계산 가격을 표시하며, 집계기 기준 가격을 구분해야 한다.
- [x] Test 6.10: `test/unit/presentation/components/context-bar.test.tsx`. 선택 조합에 영향을 주는 가격 변경 건수와 변경 전후 누적 비용, 결론 변경 여부를 표시해야 한다.

**GREEN**

- [x] Task 6.11: `PriceFreshness`, `CompareVendorPrices`, 모델·가격 목록의 비교표·신선도·검색·정렬, 머리글의 결론 영향 표시를 추가한다. 비교표의 행에서 '이 공급업체 가격으로 계산'을 선택할 수 있다. (2026-10-01: 남은 선택 동작은 7-5의 Task 7.16으로 완료했다.)

**REFACTOR**

- [x] Task 6.12: 모델 성능 화면과 비교표가 같은 가격 해석을 사용하도록 정리한다. (2026-10-01: 7-5의 Task 7.17로 완료했다.)

#### Quality Gate

- [ ] 품질 명령 11개 통과, 5개 해상도 캡처 검토
- [ ] 배포 없이 발행한 가격이 새 화면에 반영되고, 열린 화면에 표지가 표시되는 것을 미리보기 배포에서 확인했다
- [ ] 저장 개정본과 공유 링크의 계산 결과가 바뀌지 않는다

**Rollback**: 6-1~6-3의 커밋을 되돌린다. 응답 확장은 필드 추가이므로 기존 클라이언트가 계속 동작한다.

---

### Phase 7: 공급업체 수집 확장과 예약 실행

**Goal**: 추론 API와 GPU 임대 가격을 공급업체별로 수집하고, 집계기로 교차 검증하며, 출처 그룹별 예약 작업으로 실행한다.
**Status**: In Progress(2026-09-30 시작)
**선행 조건**: 2C 단계 4의 4-1, 4-5, 4-6 완료, 예약 작업 추가의 사용자 승인

#### 7-1 커넥터 계약과 등록부

**RED**

- [x] Test 7.1: `test/unit/application/ports/source-connector-contract.test.ts`. 공통 계약 시험 틀이 `fetchPage`, `normalize`, `validateStructure`의 규칙(외부 통신만, 원문에 없는 값 생성 금지, 구조 실패 시 후보 없음)을 검증해야 한다.

**GREEN**

- [x] Task 7.2: `SourceConnector` 계약, `SourceRegistry`, 공통 계약 시험 틀을 추가한다.

**REFACTOR**

- [x] Task 7.3: 2C 단계 4의 OpenRouter·AWS·Azure·HTML 어댑터를 같은 계약으로 정리한다.

#### 7-2 추론 API 1차 출처 12곳

**RED**

- [x] Test 7.4: `test/integration/infrastructure/ingestion/inference-connectors.test.ts`. 공급업체마다 저장한 fixture로 단위 변환(센트/토큰, 0.0001 USD/1M 정수, 1K 토큰, USD/토큰 문자열), 서비스 등급, 양자화 변형, 깨진 Markdown 표의 행 수 검증을 시험한다.

**GREEN**

- [x] Task 7.5: AWS Bedrock, Azure AI Foundry, OCI, DeepInfra, Novita, Cerebras, SambaNova, OpenAI, Anthropic, Google Gemini, xAI, Cloudflare 커넥터를 추가한다.

**REFACTOR**

- [x] Task 7.6: Markdown 표 파서와 단위 변환을 공통 모듈로 추출한다.

#### 7-3 GPU 임대 출처 13곳

**RED**

- [x] Test 7.7: `test/integration/infrastructure/ingestion/gpu-rental-connectors.test.ts`. 인스턴스당 가격의 GPU 수 환산, Azure 예약 기간 총액의 시간 환산, 주문 불가 리전 표시(Vultr), 프로모션 표기, 'Contact sales' 제외, 목록가 표시를 시험한다.

**GREEN**

- [x] Task 7.8: OCI, Azure, AWS, Verda, Vultr, CoreWeave, Nebius, Crusoe, DigitalOcean, Hyperstack, Hot Aisle, Google Cloud, RunPod(HTML) 커넥터를 추가하고, GPU 가격 목록을 DB 발행 흐름에 연결한다.

**REFACTOR**

- [x] Task 7.9: 기본 가격 규칙(E8)을 Neocloud와 CSP로 나눈 중앙값으로 계산하는 선택을 가격 선택 규칙에 추가하고, 기존 규칙과의 차이를 기록한다. 기본값 변경은 사용자 확인 뒤 적용한다. (2026-10-01 사용자 결정: 기본값은 전체 공급업체 중앙값을 유지한다.)

#### 7-4 집계기 교차 검증, 성능 스냅숏 자동 수집, 예약 작업

**RED**

- [x] Test 7.10: `test/unit/application/use-cases/cross-check-aggregators.test.ts`. 1차 값과 집계기 값의 차이가 20%를 넘으면 경고를 만들고, 1차 출처가 없는 공급업체는 집계기 2곳 이상이 일치할 때만 '집계기 기준 가격'을 만들며, 집계기 값으로 발행 후보를 만들지 않아야 한다.
- [x] Test 7.11: Cron Route 통합 시험. 출처 그룹별 작업이 인증, 일일 중복 방지, 300초 예산, 부분 실패 뒤 포인터 유지를 처리해야 한다.

**GREEN**

- [ ] Task 7.12: OpenRouter, models.dev, LiteLLM, Shadeform 교차 검증 어댑터, Epoch AI 성능 자료 예약 수집, `vercel.json`의 출처 그룹별 예약 작업을 추가한다. (2026-10-01: 어댑터, 예약 확인 작업, 그룹별 I6 경로는 완료했다. `vercel.json` 변경은 예약 작업 추가의 사용자 승인 뒤 적용한다.)

**REFACTOR**

- [x] Task 7.13: 출처 그룹과 시각 설정을 1곳에서 관리하고, 운영 절차 문서(`docs/operations/`)에 수집 실패 복구와 출처 추가 절차를 기록한다.

#### 7-5 공급업체 가격 선택과 가격 해석 통합(단계 6에서 이관한 Task 6.11 일부와 6.12)

2026-10-01 추가. 단계 6의 비교표는 공급업체별 단가를 표시하지만, 시나리오 입력에 대안별 공급업체 가격 선택 항목이 없어 '이 공급업체 가격으로 계산'을 구현하지 못했다. 가격 조회 조건은 공급업체·판매 경로·리전·시장 차원으로 대안의 가격 선택(`PriceSelection`)에서 개정을 고른다. 따라서 형식 5의 참조 선택에 대안별로 선택한 가격 개정 ID를 저장하고, 계산할 때 그 개정의 조회 조건을 대안의 가격 조회에 적용한다. 선택이 없으면 기존 조회 조건을 그대로 사용하므로, 기존 입력의 결과와 해시는 바뀌지 않는다. 또한 구현 중 릴리스 컴파일러가 가격 선택에 있던 논리 키만 새 개정으로 바꾸고, 다른 공급업체의 새 가격을 가격 선택에 추가하지 않는 것을 확인했으므로, 컴파일러에 추가 규칙을 넣었다.

**RED**

- [x] Test 7.14: `test/unit/application/scenario/vendor-price-selection.test.ts`. 선택한 개정의 공급업체·판매 경로·리전·시장 차원으로 입력·출력 단가를 해석해야 하고, 선택이 없으면 결과가 기존과 같아야 한다. 또한 대안에 없는 개정, 가격 선택이 없는 대안, 같은 대안의 중복 선택은 입력 문제로 거부해야 한다.
- [x] Test 7.15: 화면 시험. 모델·가격 목록의 비교표 행에서 '이 공급업체 가격으로 계산'을 선택하면, 해당 모델을 사용하는 현재 시나리오의 API 대안에 선택이 저장되고, 현재 계산 가격 표시가 선택한 행으로 바뀌어야 한다. 선택을 해제하면 기본 가격으로 돌아가야 한다.

**GREEN**

- [x] Task 7.16: 형식 5의 `vendorPriceSelections`(대안 ID, 가격 개정 ID) 입력 형식, 저장·공유 스키마, 정규화, 입력 검사, 계산 모델의 조회 조건 적용, 비교표의 선택 동작을 추가한다. 서버 저장과 계산도 같은 검사를 사용한다.

**REFACTOR**

- [x] Task 7.17(이관한 Task 6.12): 모델 성능 화면과 비교표가 같은 가격 해석(선택한 공급업체 가격 우선)을 사용하도록 정리하고, 저장 비교의 가격 fingerprint에 공급업체 선택을 포함한다.

#### Quality Gate

- [x] 품질 명령 11개 통과(2026-10-01, Notes 참고)
- [x] 커넥터 25곳의 fixture 계약 시험이 통과한다
- [ ] 미리보기 배포에서 예약 작업 1회를 수동 실행해 후보, 등급, 교차 검증 결과를 확인했다(작업 브랜치 push 승인 대기)
- [ ] Neon compute 사용량과 저장 용량을 측정해 기록했다(미리보기 실행 뒤 측정)

**Rollback**: 예약 작업을 `vercel.json`에서 제거하고, 7-1~7-4의 커밋을 되돌린다. 발행한 자료는 철회로 이전 버전에 복귀한다.

---

## Risk Assessment

| Risk | Probability | Impact | Mitigation |
| --- | :-: | :-: | --- |
| Artificial Analysis 약관이 공개 화면 표시나 저장을 제한한다 | 발생 | High | 2-0에서 제한을 확인했다. 공개 출처를 Epoch AI(CC BY 4.0)로 바꾸고, Artificial Analysis 자료는 로컬 내부 교차 확인에만 사용한다 |
| 비공식 경로(AWS 콘솔용 파일, Verda API, Shadeform)가 예고 없이 바뀐다 | Med | Med | 구조 검사 실패를 '구조 이상'으로 처리하고 이전 값을 유지한다. 교차 검증으로 변경을 감지한다 |
| HTML 파서가 페이지 개편 뒤 잘못된 값을 넣는다 | Med | High | 기대 GPU 목록, 값 범위, 행 수 검증을 적용하고, 등급 C 이상은 사람이 승인한다 |
| 자동 발행이 잘못된 값을 발행한다 | Low | High | 등급 A와 출처 허용만 대상으로 하고, 대량 변경 규칙과 철회를 적용한다. 기본값은 끔이다 |
| Neon Free 용량과 compute 한도를 넘는다 | Med | Med | 내용 해시가 같으면 원문을 다시 저장하지 않고, 60초 캐시를 적용하며, 단계 7에서 실측한다 |
| 공급업체 약관의 자동 수집 조항이 확인되지 않았다 | Med | Med | 하루 1회 1~2요청으로 제한하고, 조항을 확인한 공급업체만 자동 수집 허용 목록에 둔다 |
| 2C와 2D의 단계가 번갈아 진행되어 기록이 흩어진다 | Med | Low | 단계 구성 표의 전체 순서를 두 계획과 HANDOVER에 같은 내용으로 기록한다 |

## Rollback Strategy

각 단계의 Rollback 항목을 따른다. 공통 원칙은 다음과 같다. 먼저 저장 형식과 계산 결과를 바꾸지 않는 변경을 우선한다. 다음으로 DB 변경은 열 추가만 하고, 되돌림 스크립트를 함께 작성한다. 마지막으로 발행한 자료는 삭제하지 않고 철회로 이전 버전에 복귀한다.

## Progress Tracking

- Phase 1: 100%(운영 확인, 태그 phase2d-1)
- Phase 2: 100%(운영 확인, 태그 phase2d-2)
- Phase 3: 100%(운영 확인, 태그 phase2d-3)
- Phase 4: 100%(운영 확인, 태그 phase2d-4)
- Phase 5: 95%(로컬 Quality Gate 통과, main 반영과 0010 운영 적용 완료, 운영 DB의 auto_publish 기본값 확인 대기)
- Phase 6: 95%(6-1~6-3 구현과 로컬 Quality Gate 통과, 이관한 Task 6.11 일부와 6.12는 7-5에서 완료, 미리보기 배포 확인과 main 반영 대기)
- Phase 7: 90%(7-1~7-5 구현과 로컬 Quality Gate 통과, `vercel.json` 예약 작업·환경 변수·0014 운영 적용·미리보기 확인은 사용자 승인 대기)

Overall: 약 33%(예상 시간 기준, 단계 1~3의 26~37시간 / 전체 78~111시간)

## Notes & Learnings

- 2026-09-30 계획 작성: 조사 4건(추론 API 가격, GPU 임대 가격, 파이프라인과 동적 반영, 관점별 UX 검토)과 Artificial Analysis API 문서 확인 결과를 근거로 작성했다. 사용자는 결정 항목 E1~E14의 권장안 전체와 새 계획 문서(2D) 형식을 선택했고, Artificial Analysis 키는 계획 승인 뒤 발급하기로 했다.
- 2026-09-30 계획 승인: 사용자가 2D 계획과 F1~F4의 권장안을 승인했다. 따라서 작업 브랜치 `codex/phase2c-data-integration`을 계속 사용하고(F1), 2C 계획, HANDOVER, AGENTS.md에 2D 삽입과 변경 결정을 기록했다.
- 2026-09-30 시작 기록: 928fdbf 기준으로 typecheck, lint, lint:arch, db:check가 통과했다. test:coverage는 테스트 파일 312개, 테스트 3,563개 중 3,561개가 통과했고, 실패 2개는 실행 중에 추가한 1-1의 RED 테스트였다.
- 2026-09-30 1-1 RED: 실패하는 테스트 3건을 확인했다. 먼저 `assumption-range.test.ts`는 범위 계산 모듈(`assumption-range`)이 없어 불러오기 단계에서 실패했다. 다음으로 `assumption-list.test.tsx`의 표 머리글 시험은 열 이름이 '결론 영향'이라 실패했다. 마지막으로 `kpi-strip.test.tsx`의 범위 시험은 필요 예산 카드에 '가정 범위' 문구가 없어 실패했다.
- 2026-09-30 1-1 GREEN: `assumptionRangeOf`는 모든 가정의 낮음, 기준, 높음 누적 금액 중 최솟값과 최댓값을 반환하고, 미산정 금액은 제외하며, 통화가 섞이면 범위를 반환하지 않는다. 필요 예산 카드의 설명은 '1년차~3년차 누적 전망 · 가정 범위 $890K~$8.37M' 형식이다. 가정 표의 열 이름은 '배포 방식 결론 변경'이고, 값은 '변경', '변경 없음', '판단할 수 없음'이다.
- 2026-09-30 1-1 REFACTOR(Task 1.4): 요약 가정 표, 검토 보고서의 가정 표, 저장 보고서의 가정 표가 같은 문구 묶음(`COPY.assumptions.decisionColumn`, `decisions`)과 같은 판정 함수(`assumptionDecisionOf`)를 사용하도록 통일했다. 저장 보고서는 기존에 '있음'과 '없음'만 표시했으므로, 기준 값에서 우열을 판단할 수 없는 경우도 '변경 없음'으로 표시했다. 통일 뒤에는 '판단할 수 없음'으로 표시한다. 판정 함수의 입력 형식은 결과 문서 DTO도 받을 수 있도록 구조 형식으로 넓혔다.
- 2026-09-30 1-2 RED: `hardware-comparison-screen.test.tsx`에서 6개가 실패했다. 새 시험 3개(추정값 대안 목록, 비교 결론 문장, 조건 요약 줄)는 해당 요소가 없어 실패했고, 기존 시험 3개(월 비용 순서, 운영점 변경 뒤 순서, 그래프 불러오기 실패)는 측정 목록의 순서에서 A100을 제외하도록 기대값을 바꿨으므로 실패했다.
- 2026-09-30 1-2 GREEN: 운영점 값 영역은 측정 곡선 하드웨어 목록('측정 곡선 하드웨어의 월 비용 순서')과 '추정값 대안' 목록을 나눠 표시한다. 화면 위쪽의 '비교 결론'은 같은 등급 API와 가장 낮은 측정 하드웨어의 월 비용 차이를 문장으로 표시하고, 조건 띠의 요약 줄은 '선택 조건: 모델 · 정밀도 · 측정 길이'를 표시한다. 선택 상자에는 `min-width: 0`을 적용해 칸 폭 안에서 줄어들게 했다. 공개 E2E의 하드웨어 비교 시험에는 운영 자료 기준 결론 문장(GB300 NVL72보다 월 $31,019.04 낮음)과 추정값 목록 1행을 추가했다.
- 2026-09-30 1-2 계획과 다른 점(Task 1.8): 결론 문장과 행 분리를 `hardware-screen-state`가 아니라 새 뷰 모델 `hardware-conclusion.ts`에 두었다. `hardware-screen-state`는 주소의 화면 상태만 다루므로, 계산 결과의 표시 규칙과 분리했다. 분기 3개(하드웨어가 더 낮음, 같음, 비교 불가)는 뷰 모델 단위 시험 4개로 확인했다.
- 2026-09-30 1-3 RED: 실패 7건을 확인했다. 보고서 결론 시험 1개는 질문 3개의 제목이 모두 표시되어 실패했고, 보고서 지표 시험 2개는 전체 금액('$35,520')이 표시되어 실패했다. 또한 전환 지점 이름표 간격 시험은 간격이 16px이라 실패했고, 이름표 색 표지 시험은 표지 요소가 없어 실패했다. 마지막으로 본문 바로가기 시험은 첫 Tab 초점이 이동 막대의 링크였고, 404 화면 시험은 구성 요소가 없어 불러오기 단계에서 실패했다.
- 2026-09-30 1-3 GREEN: 보고서의 결론 절은 요약 화면과 같이 '배포 방식 선택' 1개를 주 결론으로 표시하고, 필요 예산과 비용 절감 기회는 '관련 결론' 목록에 '필요 예산: 결론 문장', '추가 절감 기회: 결론 문장' 형식으로 표시한다(`reportConclusions`). 보고서의 핵심 지표는 요약 화면과 같은 세 자리 유효숫자로 줄여 표시하고, 기간별·업무별 표와 가정 표는 전체 금액을 유지한다. 전환 지점 그래프의 이름표 간격은 20px로 넓히고, 이름 앞에 선과 같은 색의 원형 표지를 둔다. 앱 틀의 첫 요소로 '본문으로 이동' 링크를 두고, main 영역에 `id="main-content"`와 `tabIndex={-1}`을 적용했다. `src/app/not-found.tsx`는 한국어 안내, 로그인이 필요한 화면의 사용 조건, 의사결정 요약 이동 링크를 표시한다.
- 2026-09-30 1-3 계획과 다른 점: 계획은 요약 표 금액을 '천 달러 단위로 반올림'한다고 정했지만, 요약 화면과 같은 세 자리 유효숫자 표기(`formatMoney`)를 사용했다. 같은 금액을 요약 화면과 보고서에서 같은 형식으로 읽을 수 있기 때문이다. 또한 기존 시험 '핵심 지표를 줄이지 않은 전체 금액으로 표시한다'는 UX-2의 변경과 반대되므로, 기대값을 줄인 금액으로 바꾸고 기간별 표의 전체 금액 시험을 추가했다.
- 2026-09-30 1-3 REFACTOR(Task 1.13): `reportCostText`와 `reportDeltaText`에 표기 방식(`full`, `compact`)을 인자로 추가해, 보고서 안의 금액 표기 규칙을 함수 1곳에서 선택한다.
- 2026-09-30 1-3 E2E: 관련 공개 E2E 5개 파일(layout, report, hardware-comparison, decision-summary, crossover)을 실행해 170개 중 169개가 통과했다. 실패 1개는 404 화면에서 요약으로 이동한 뒤 주소에 공유 상태(`?s=`)가 붙어 정규식 비교가 맞지 않은 시험 결함이므로, 경로(`pathname`)를 비교하도록 고쳤고 재실행에서 통과했다.
- 2026-09-30 단계 1 Quality Gate: 2219195 기준으로 품질 명령 11개가 통과했다. 결과는 typecheck·lint·format:check 통과, lint:arch 위반 0건, db:check 통과, test:coverage 테스트 파일 314개·테스트 3,573개 통과(구문 93.64%), build 통과, check:static 통과(조회 화면 7개의 초기 JS에 번들 자료와 그래프 라이브러리 없음), 공개 E2E 222개, 플랫폼 E2E 33개(`.env.platform.local` 사용), audit 취약점 0건이다. 5개 해상도 캡처(요약, 하드웨어 비교, 전환 지점, 보고서, 404)에서 가로 넘침은 없었다. 404 화면의 콘솔 오류 1건은 문서 자체의 404 응답 기록이다. 키보드 확인은 E2E로 수행했으며, 첫 Tab이 본문 바로가기이고, 링크를 누른 뒤 다음 Tab이 본문 안의 첫 버튼이다.
- 2026-09-30 단계 1 캡처 결함 수정: 보고서의 관련 결론 '추가 절감 기회'가 비용 절감 기회 질문의 결론(기준안 대비 $12.1M)을 표시해 주 결론의 수치를 반복했다. 먼저 `reportConclusions` 시험 2개(추천 조합이 있을 때와 없을 때)가 실패하는 것을 확인했다. 다음으로 관련 결론을 필요 예산의 결론과 추천 조합의 추가 절감 기회('추천 조합을 적용하면 1년차~3년차 누적 비용이 선택 조합보다 $217K 낮다.')로 바꾸고, 비용 절감 기회 질문의 결론은 표시하지 않도록 수정했다. 수정 뒤 단위 시험 932개와 공개 E2E(report, layout) 142개가 통과했고, 운영 빌드 화면에서 문장을 확인했다.
- 2026-09-30 2-0 이용 조건 확인: Artificial Analysis의 Data Platform Terms(무료 등급에도 적용)는 원자료를 고객용 대시보드에 표시하는 것, 다른 출처 자료와 결합해 제3자에게 제공하는 것, 모델이나 공급업체 선택 안내 제품에 사용하는 것을 금지한다. 대시보드는 공개 화면에서 모델 선택을 안내하므로, 번들 JSON(F2)과 DB 저장 대안이 모두 약관을 충족하지 못한다. 따라서 공개 성능 출처를 Epoch AI의 벤치마크 자료로 바꿨다. Epoch AI 자료는 CC BY 4.0이며, 출처 표시 문구는 'Epoch AI, ‘Capabilities & benchmarking’. Published online at epoch.ai. Retrieved from ‘https://epoch.ai/benchmarks’'다. 자료에는 ECI(Epoch Capabilities Index)와 신뢰 구간 268개 모델, 벤치마크 점수 2,780행(GPQA diamond 180개, OTIS Mock AIME 2024-2025 170개, SWE-Bench verified 32개 등)이 있다. 속도와 첫 토큰 지연은 공개 표시가 가능한 출처가 없으므로, 응답 완료 시간 지표는 도메인 규칙만 구현하고 공개 화면에 표시하지 않는다.
- 2026-09-30 2-0 모델 대응표: 모델 목록 34개 중 Epoch AI 모델 이름과 정확히 일치하는 24개를 대응했다. 대응 모델은 Claude Haiku 4.5, Claude Sonnet 4.6, Claude Opus 4.8, Claude Fable 5, GPT-5.4 mini(Epoch 'GPT-5.4 Mini'), GPT-5.4, GPT-5.5, Gemini 3.1 Flash-Lite, Gemini 3.5 Flash, Gemini 3.1 Pro, DeepSeek-V4-Flash, DeepSeek-V4-Pro, Nemotron 3 Ultra, Llama 4 Scout, Llama 4 Maverick, Mistral Medium 3.5, Qwen3.7-Plus, Qwen3.7-Max, GLM-5, GLM-5.2, MiniMax-M2.7, MiniMax-M3, Kimi K2.5, Kimi K2.7 Code다. 대응하지 않는 10개(grok-build-0-1, grok-4-3, nemotron-3-nano, nemotron-3-super, command-r7b, command-a-plus, llama-3-1-8b, mistral-small-4, mistral-large-3, qwen3-6-flash)는 '성능 자료 없음'으로 표시한다. 예를 들어 grok-4-3은 Epoch AI에 'Grok 4.3 Beta'만 있으므로, 이름이 다른 모델을 추정해 대응하지 않는다. 자체 운영 후보 Qwen3.5 397B-A17B는 후보 키 `qwen3.5`로 대응한다.
- 2026-09-30 2-1 RED: 새 시험 파일 5개(압축 파일과 CSV 읽기, Epoch AI 조회 어댑터, 스냅숏 생성, 스냅숏 스키마, Artificial Analysis 교차 확인)는 구현 모듈이 없어 불러오기 단계에서 실패했다. 이후 추가한 대응표 누락 확인 시험 1개와 ECI 신뢰 구간이 빈 행의 시험 2개도 구현 전에 실패하는 것을 확인했다.
- 2026-09-30 2-1 GREEN: Epoch AI 조회 어댑터는 압축 파일(약 2.3MB)을 1회 내려받아 `eci_scores.csv`와 `processed_data_for_eci.csv`만 읽는다. 새 패키지를 추가하지 않도록 압축 파일은 Node `zlib`(deflate 해제와 CRC 확인)로, CSV는 RFC 4180 읽기 함수로 처리한다. 스냅숏은 ECI(신뢰 구간 포함)와 벤치마크 3개(GPQA diamond, SWE-Bench verified, OTIS Mock AIME 2024-2025)의 정답률을 소수점 이하 12자리 이하로 기록한다. 원래 값은 배정밀도 부동소수점으로 기록된 값이므로, 12자리 반올림으로 계산에 필요한 정밀도를 잃지 않는다. 실제 실행에서 ECI의 기준 모델(GPT-5, Claude 3.5 Sonnet)은 신뢰 구간이 비어 있어 스키마 검사가 실패했으므로, 빈 신뢰 구간을 값 없음으로 읽도록 고쳤다. `pnpm models:snapshot` 결과는 `2026-09-30-epoch.json`(15,192바이트)이며, 포함 모델 25개(모델 목록 24개와 자체 운영 후보 1개), 제외 10개, 지표별 모델 수는 ECI 25개, GPQA diamond 22개, SWE-Bench verified 10개, OTIS Mock AIME 22개다. 원문 해시(SHA-256)는 8c06b1e5…fa9fd8이다.
- 2026-09-30 2-1 내부 교차 확인: `pnpm models:cross-check`는 Artificial Analysis 응답을 `.data/artificial-analysis/2026-09-30-models.json`(커밋 제외 확인)에 저장하고, 두 지수가 모두 있는 24개 모델의 276쌍 중 43쌍(약 16%)의 순서가 반대라고 출력했다. 순서가 반대인 쌍은 대부분 ECI 차이가 신뢰 구간 안에 있는 중간 등급 모델이다. 따라서 공개 화면은 ECI의 신뢰 구간을 함께 표시하고, 같은 등급 안의 작은 지수 차이를 순위로 단정하지 않아야 한다(단계 3).
- 2026-09-30 2-1 계획과 다른 점: 조회 어댑터 시험은 InferenceX 조회 어댑터와 같이 가짜 fetch를 사용하므로 `test/unit/infrastructure/ingestion/`에 두었다. 또한 REFACTOR(Task 2.4)에서 JSON 파일 쓰기를 `scripts/lib/json-file.ts`로 추출해 두 스냅숏 도구가 함께 사용하고, 브라우저 번들 검사에 Epoch AI 조회 도구의 식별 문자열, Artificial Analysis 키 이름, API 주소를 금지 표지로 추가했다.
- 2026-09-30 2-2 RED와 GREEN: 저장소 시험 1개 파일(7개)은 저장소 모듈이 없어 불러오기 단계에서 실패했다. 구현 뒤에는 `ModelPerformanceRepository` 포트, `JsonModelPerformanceRepository`(스키마 검사, 점수의 Decimal 변환, 불변 객체, 불러오기 실패 뒤 재시도), `performanceOf`(대응하지 않은 모델은 undefined), 새 오류 코드 `MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND`를 추가했다. 번들 시험은 대응표가 모델 목록 34개와 모델 목록에 없는 자체 운영 후보를 모두 포함하는지, 모델 목록의 모든 모델에 성능 자료나 제외 사유가 있는지 확인한다.
- 2026-09-30 2-2 계획과 다른 점: 저장소 시험은 기존 JSON 저장소 시험과 같이 `test/integration/infrastructure/`에 두었다. 또한 구성 루트(`container.ts`)는 유스케이스만 보관하므로, 번들 저장소 생성 함수(`createBundledModelPerformanceRepository`)만 추가하고, 구성 루트 등록은 성능 비교 유스케이스를 추가하는 3-1에서 수행한다. 불러오기 목록은 처음부터 스냅숏 ID 문자열 키로 기록했다(Task 2.7).
- 2026-09-30 2-3 RED와 GREEN: 도메인 시험 1개 파일(11개)은 모듈이 없어 불러오기 단계에서 실패했다. 구현한 `model-performance.ts`는 혼합 단가, 요청 1건 비용, 품질 대비 비용, 응답 완료 시간, 파레토 선을 `Decimal`로 계산하고 외부 패키지를 가져오지 않는다. 고정값 시험은 입력 1,000토큰, 출력 500토큰, 반복 배수 1.2, 단가 $3와 $15에서 혼합 단가 $7, 요청 1건 비용 $0.0126, 지수 147의 품질 대비 비용 21, 응답 완료 시간 5.5초를 확인한다.
- 2026-09-30 2-3 계획과 다른 점: 계획의 '출력 배수'는 기존 도메인에 없는 개념이다. 기존 업무 수요 가정의 반복 배수(`multiplier`)는 요청 수에 곱하므로, 혼합 단가에는 영향을 주지 않고 요청 1건 비용에만 곱하도록 도메인 규칙 표를 고쳤다. 또한 파레토 선의 정의를 표준 정의(단가가 같고 지수가 높은 점도 지배함)로 고쳤다. REFACTOR(Task 2.10)에서 기존 API 비용 계산(`api-cost.ts`)을 확인했다. 기존 계산은 캐시와 배치 할인을 포함한 월간 토큰 비용이므로 공통 함수로 합치지 않고, 100만 토큰 단위 상수(`TOKENS_PER_MILLION`)만 함께 사용한다.
- 2026-09-30 단계 2 Quality Gate: d092d7f 기준으로 품질 명령 11개가 통과했다. 결과는 typecheck·lint·format:check 통과, lint:arch 위반 0건, db:check 통과, test:coverage 테스트 파일 321개·테스트 3,623개 통과(구문 93.62%), build 통과, check:static 통과, 공개 E2E 222개, 플랫폼 E2E 33개, audit 취약점 0건이다. 첫 실행에서 플랫폼 E2E의 캡처 시험 1개가 브라우저의 화면 캡처 프로토콜 오류('Unable to capture screenshot')로 실패했고, 재실행에서 33개가 모두 통과했으므로 환경의 일시 오류로 기록한다. 키 값 검사는 값을 출력하지 않는 도구로 수행했으며, 추적 파일, 커밋 이력, 빌드 결과(`.next/static`, `.next/server`), `.data/`에서 키 값이 0건이다. 단계 2는 화면을 바꾸지 않으므로 캡처 검토는 단계 3에서 수행한다.
- 2026-09-30 3-1 RED와 GREEN: 유스케이스 시험 1개 파일은 모듈이 없어 불러오기 단계에서 실패했다. `CompareModelPerformance`는 시나리오를 준비해 업무의 요청당 입력 토큰, 출력 토큰, 반복 배수를 읽고, 모델 목록 유스케이스(`ListModelCatalog`)의 대표 단가로 혼합 단가, 요청 1건 비용, 품질 대비 비용을 계산한다. 결과는 지수 순서의 모델 점, 파레토 선 여부, 업무에 선택한 대안의 모델 여부, 업무 조건을 충족하는 API 대안, 성능 자료 없음 목록(대응 없음, 출처 자료 없음, 지표 없음, 단가 없음), 등급 역전이다. 등급 역전은 두 모델에 신뢰 구간이 있으면 구간이 겹치지 않는 쌍만 포함한다. 합성 자료 시험 8개와 실제 번들 자료의 구성 루트 시험 1개가 통과했다. 실제 자료에서 생산성 업무의 파레토 선은 10개 모델이고, 등급 역전은 32쌍이므로 화면은 건수와 일부 항목만 표시한다.
- 2026-09-30 3-1 계획과 다른 점: '업무별 조합에 적용'은 기존 시나리오 형식을 바꾸지 않도록, 모델을 사용하는 기준정보 API 대안 중 업무 조건을 충족하는 대안을 업무에 선택하는 방식으로 구현한다. 따라서 대안이 없는 모델(예를 들어 GPT-5.4, Gemini 3.1 Pro)은 적용할 수 없다는 사유를 표시한다. 모델 단위 API 대안을 시나리오에 추가하려면 입력 형식 5(2C 3-1)가 필요하므로, 2D 단계 6의 공급업체별 가격 연결에서 다시 검토한다. REFACTOR(Task 3.3)는 모델 목록 유스케이스를 그대로 사용해 가격 해석을 공유하므로, 별도 공통 함수를 추출하지 않았다.
- 2026-09-30 3-2 RED와 GREEN: 시험 파일 4개(산점도 뷰 모델, 화면 상태, 화면 구성 요소, ECharts 설정 변환)는 구현 모듈이 없어 불러오기 단계에서 실패했다. 산점도 뷰 모델은 구현을 시험 실행 전에 작성했으므로, 구현 파일을 치운 상태에서 시험이 실패하는 것을 따로 확인했다. 구현한 `/models` 화면은 비교 조건(기준 업무, 성능 지표, 공개 여부, 보기 방식), 결론 문장, 산점도(x축 혼합 단가 로그 척도, y축 지표, 등급 색, 선택 모델 큰 점, 파레토 점선), 정렬할 수 있는 표, 등급 역전, 성능 자료 없음, 자료 출처와 제한 문구를 표시한다. 이동 막대에 '모델 성능 비교'를 GPU 하드웨어 비교 다음에 추가했다.
- 2026-09-30 3-2 계획과 다른 점: 공개 여부 필터는 표현 계층이 도메인의 파레토 선 규칙을 가져올 수 없으므로, 유스케이스의 조작 값(`weights`)으로 구현하고 필터 뒤의 파레토 선을 유스케이스가 다시 계산한다. 공급업체 필터는 공급업체별 가격을 연결하는 단계 6에서 추가한다. 또한 결론 문장은 전체 파레토 선이 아니라 업무 요구 등급 이상 모델만으로 계산한 파레토 선(`onEligibleFrontier`)을 사용한다. 예를 들어 합성 자료에서 Alpha(Balanced)는 Basic 모델에 지배되지만, Balanced 업무에서는 파레토 선에 있다. REFACTOR(Task 3.7)에서 테마 색 형식(`ThemeColors`)을 하드웨어 곡선 그래프와 함께 사용하고, 5개 해상도 캡처에서 겹친 이름표('Gemini 3.5 Flash', 'Gemini 3.1 Pro')를 확인해 ECharts의 겹침 숨김(`labelLayout.hideOverlap`)을 적용했다.
- 2026-09-30 3-3 RED와 GREEN: 자체 운영 지표 시험(Test 3.9)은 모델 점에 `selfHost`가 없어 실패했다. 구현은 하드웨어 비교 유스케이스(`CompareHardware`)를 같은 업무와 후보 모델 키로 실행하고, 운영점에서 월 비용을 산정한 측정 하드웨어 중 가장 낮은 월 비용을 업무의 월 토큰으로 나눠 100만 토큰당 비용을 계산한다. 공개 가중치 모델이면서 후보 모델 키가 있는 모델만 계산하므로, 실제 자료에서는 Kimi K2.5, DeepSeek-V4-Pro, MiniMax-M3의 자체 운영 지표를 표의 '자체 운영(100만 토큰당)' 열에 표시한다. E2E(Test 3.8) 2개는 3-2에서 적용 흐름과 공유 상태를 먼저 구현했으므로 첫 실행에서 통과했다. 시험은 Claude Sonnet 4.6의 Closed API · Balanced 적용 뒤 업무별 조합 화면의 선택 표시와, 공유 주소의 지표·공개 여부·보기 방식·정렬 복원을 확인한다.
- 2026-09-30 3-3 REFACTOR(Task 3.11): 정적 경로 검사에 `/models`를 추가하고, 조회 화면의 초기 JS에 모델 성능 스냅숏(출처 제목 'Capabilities & benchmarking')이 없는지 검사한다. 빌드 결과에서 ECharts 청크(545,990바이트, gzip 184,757바이트)는 하드웨어 비교 화면과 함께 사용하며, 모델 성능 화면 전용 청크는 18,629바이트(gzip 5,592바이트)와 8,753바이트(gzip 3,568바이트)다. 또한 5개 해상도 캡처에서 가로 넘침은 없었다.
- 2026-09-30 단계 3 Quality Gate: 0eac2da 기준으로 품질 명령 11개가 통과했다. 결과는 typecheck·lint·format:check 통과, lint:arch 위반 0건, db:check 통과, test:coverage 테스트 파일 327개·테스트 3,652개 통과(구문 93.48%), build 통과, check:static 통과(조회 화면 8개의 초기 JS에 번들 자료, 모델 성능 스냅숏, 그래프 라이브러리 없음), 공개 E2E 228개, 플랫폼 E2E 33개, audit 취약점 0건이다. 5개 해상도 캡처(1920×1080, 2560×1440, 1440×900, 1536×864, 390×844)에서 가로 넘침은 없었다. 모든 지표의 정보 상자와 자료 출처 절은 성능 출처(Epoch AI, CC BY 4.0), 조회일, 가격 출처와 단가 기준을 표시한다.
- 2026-09-30 4-1 RED와 GREEN: 유스케이스 시험 3개(예시 조직 여부)와 화면 시험 3개(예시 조직 안내 표시와 미표시, 용어 설명 풍선)가 필드와 구성 요소가 없어 실패했다. 예시 조직 여부(`exampleOrganization`)는 업무 묶음, 기간별 직원 수, 업무 조건(요구 등급, 데이터 조건, 참여율 또는 사용자 수, 수요 가정, 응답 속도 목표)이 기준정보 기본값과 같은지로 판단하고, 대안 선택, 단가 조건, 실험, 표시 통화는 비교하지 않는다. 10진 문자열은 값으로 비교한다. 요약 화면은 예시 조직이면 '예시 조직 기준' 표지, 3단계 안내, 업무별 조합 링크, 용어 7개(Closed API, Open API, NeoCloud, Hyperscaler, Basic, Balanced, Flagship)의 설명 풍선을 표시한다. 설명 풍선은 마우스 올림과 키보드 초점에서 열고, Escape 키로 닫는다. 용어 설명은 `COPY.glossary` 1곳에서 관리한다(Task 4.4). 시험 작성 중 요구 등급을 올리는 사례는 기존 선택이 조건을 충족하지 못해 계산이 거부되므로, 참여율을 바꾸는 사례로 고쳤다.
- 2026-09-30 4-2 RED와 GREEN: 조합 격자 시험 4개(조작 안내, 칸의 기본 표시, 선택 시 상세 표시, 업무 최저 표시)와 실험 화면 시험 4개(예시 값 적용과 표지, 값 변경 시 표지 해제, 안내 값의 원본, 선택형 실험의 버튼 미표시)를 추가했다. 격자 시험 2개와 실험 시험 2개가 구성 요소가 없어 실패했다. 격자 칸은 누적 금액과 표지(기준안, 업무 최저, 확인 필요)만 기본으로 표시하고, 모델, 더 나은 대안, 선택 시 차이는 마우스 올림, 키보드 초점, 선택 상태에서 표시한다. 업무 최저는 금액을 표시하는 선택 가능 칸 가운데 누적 금액이 가장 낮은 칸이다. 첫 구현은 '우위 대안만 표시'로 숨긴 칸까지 최저 계산에 포함해 표시한 칸에 업무 최저가 없는 업무가 생겼으므로, 표시한 칸만 비교하도록 고쳤다. 실험 카드는 모든 입력 칸에 예시 값이 있는 실험(입력 토큰 감소, 캐시 사용, 배치 처리, GPU 운영 조건)에 '예시 값으로 계산' 버튼을 두고, 입력한 값이 모두 예시 값과 같으면 결과에 '예시 값' 표지를 표시한다. 모델 구성과 약정 조건은 하위 대안이나 단가 조건을 골라야 하므로 버튼을 두지 않는다.
- 2026-09-30 4-2 REFACTOR: 예시 값의 원본을 `EXPERIMENT_EXAMPLE_VALUES`(실험 입력 DTO와 같은 파일)로 옮기고, 입력 칸의 안내 문구(`예: 50`)를 같은 값에서 만든다. 화면 문구의 예시 값 목록(`COPY.experiments.examples`)은 삭제했다.
- 2026-09-30 4-3 RED와 GREEN: 임원 요약 시험 5개(읽기 모델 3개, 화면 2개)는 구성 요소가 없어 실패했고, 발표 보기 시험 2개는 '발표 요약' 영역이 없어 실패했다. 임원 요약(`/report/brief`)은 결론, 필요 예산(선택 조합 누적 비용), 절감액(기준안 대비 차이), 조건부 사유, 결론이 달라지는 조건(최대 4개), 확정에 필요한 항목(결론을 바꾸거나 우열을 판단할 수 없는 가정, 최대 5개), 가격 확인일, 계산 실행 ID를 A4 1쪽에 표시한다. 결론이 달라지는 조건은 자체 운영 전환 기준, 결론 문장의 조건, 결론을 바꾸는 가정의 순서로 모은다. 보고서 작업 영역에 '임원 요약 1쪽 보기' 링크를, 임원 요약 작업 영역에 '전체 보고서 보기' 링크를 두며, 두 링크는 현재 시나리오의 공유 상태를 유지한다. A4 1쪽 조건은 jsdom에서 측정할 수 없으므로, E2E에서 인쇄 매체로 PDF를 만든 뒤 쪽 수가 1인지 확인한다. 요약 화면의 발표 보기는 결론, 필요 예산, 절감액, 결론이 달라지는 조건 4개 이하만 큰 글자로 표시하고, '전체 화면' 버튼은 발표 요약 영역만 전체 화면으로 연다. 발표 보기는 핵심 지표 막대, 추천 조합, 차트를 표시하지 않으므로, 공유 링크 복원 E2E는 '발표 요약' 영역으로 준비 상태를 확인하도록 고쳤다.
- 2026-09-30 4-3 글자 크기(UX-29): 스타일 파일과 차트 설정에서 13px 미만 글자 크기를 찾는 정적 시험 2개를 먼저 추가했고, 166개 선언(스타일 파일 161개, 차트 설정 5개)이 실패했다. 13px 미만 값을 모두 13px로 올렸다. 배치 E2E의 글자 규칙 기대값(11.5px, 12px, 12.5px)은 13px로 고쳤다. 글자 크기를 올린 뒤에도 조건 표의 가로 여유는 38.2px로 유지되어, 1440×900의 17px 스크롤 막대 환경에서도 넘치지 않는다.
- 2026-09-30 4-3 REFACTOR: 보고서와 임원 요약, 발표 보기는 같은 보고서 읽기 모델(`reportKpis`, `reportConclusions`, `reportStatements`)을 사용한다. 읽기 모델의 입력을 `ReportSource`(요약과 시나리오 개요)로 좁혀, 요약 화면이 보고서 전체 DTO 없이 발표 보기를 만든다. 요약 화면의 검토 보기 분기에 남은 보기 방식 조건과 발표 보기 전용 CSS 규칙은 삭제했다.
- 2026-09-30 단계 4 Quality Gate: 품질 명령 11개 중 10개가 첫 실행에서 통과했다(단위·통합 시험 3,674개, 문장 커버리지 93.48%, 플랫폼 E2E 33개). 일반 E2E는 230개 중 4개가 실패했다. 실패 원인은 의도한 변경 3개(13px 최소 글자 크기의 배치 기대값 2개, 발표 보기로 연 공유 링크의 준비 상태 확인 1개)와 '결론' 영역 이름이 '결론이 달라지는 조건'과 부분 일치한 선택자 1개였다. 시험을 고친 뒤 해당 파일 163개가 통과했다. 캡처 검토에서 임원 요약의 절감액 값에 증감률이 붙어 줄바꿈되고, 결론이 달라지는 조건이 'GPU당 월 4.2B 토큰'처럼 값만 표시되는 문제를 발견했다. 따라서 절감액 값에는 금액만 두고 증감률은 설명으로 옮겼으며, 전환 기준은 조건과 결과를 설명하는 첫 문장을 사용하도록 고치고, 읽기 모델 시험에 두 조건을 추가했다. 인쇄 미리보기 PDF는 A4 1쪽이며, 5개 해상도의 요약·조합·실험·보고서·임원 요약·발표 보기에서 가로 넘침은 없다. 기존 공유 링크 형식 1~3의 저장, 공개 링크, 저장 보고서는 플랫폼 E2E에서 확인했다.
- 2026-09-30 4-1 계획과 다른 점: 워크북 셀 주소(원본 위치 열)는 요약 화면의 가정 표에서 제거하고, 보고서의 가정 표에만 표시한다. 반면 계산 실행 ID는 문맥 막대에 유지한다. 계산 실행 ID는 요약 화면, 보고서, CSV, JSON이 같은 계산을 사용하는지 사용자가 대조하는 기준이고, 공개 E2E 3개 파일이 같은 값을 대조하기 때문이다.
- 2026-09-30 단계 5 시작: 2C 단계 2의 하위 단계 2-1~2-9를 e6debc9까지 커밋했고, 품질 명령 11개가 통과했다. 남은 항목은 Production 로그인 설정 뒤의 운영 발행·철회 확인과 Neon 연결 분리 확인이다. 이 항목은 로컬 구현에 영향을 주지 않으므로, 사용자의 '7단계까지 구현' 지시에 따라 단계 5를 시작하고, 운영 확인은 2C 계획에서 계속 추적한다.
- 2026-09-30 5-1 RED: `vendor-price-key.test.ts`는 모듈이 없어 실패했다. 가격 개정의 시장 차원 보관 시험과 가격 선택의 서비스 등급 구분 시험도 실패했고, DB 시험 `vendor-price-dimensions.test.ts`는 조회 열이 없어 2개가 실패했다. 번들 기준 버전의 내용 해시 유지 시험은 기존 동작을 지키는 확인이므로 처음부터 통과했다.
- 2026-09-30 5-1 GREEN(Task 5.3): 도메인 값 객체 `vendor-price-key.ts`에 판매 경로(direct, csp_managed, aggregator), 양자화, 서비스 등급(standard, batch, priority, flex), 가격 종류(list, contract, aggregator)와 비교 키를 추가했다. 가격 개정은 선택 필드 `market`을 가지며, 값이 없으면 직판·원본 정밀도·표준·목록가로 읽는다. 기존 개정의 원문을 바꾸지 않으므로 내용 해시도 바뀌지 않는다. 마이그레이션 0009는 원문에서 계산하는 조회 열 4개(vendor_channel, quantization, service_tier, price_kind)와 색인, 허용 값 검사를 추가한다. 가격이 아닌 개정의 조회 열은 null이다.
- 2026-09-30 5-1 REFACTOR(Task 5.4): 가격 선택(`resolvePrice`)은 같은 시장 차원의 가격만 선택하고, 조회 조건을 생략하면 기본 차원의 가격만 선택한다. 따라서 기존 계산 결과는 바뀌지 않는다. 검증 중 릴리스 문서의 형식 검사가 가격 선택 개정의 `market`을 알 수 없는 항목으로 거부하는 문제를 발견해, 가격 개정과 조회 조건의 형식 검사에 시장 차원을 추가했다. 또한 릴리스 컴파일러는 계산에 쓰는 가격의 시장 차원이 기존 개정과 다르면 컴파일하지 않는다.
- 2026-09-30 5-1 계획과 다른 점: 배치 할인 조건(conditions.batch)은 요청 단위 할인으로 유지하고, 서비스 등급 batch는 별도 SKU로 판매하는 등급으로 구분한다. 가격 파일 열과 수동 보정 API는 아직 시장 차원을 받지 않으며, 공급업체 수집기를 추가하는 단계 7에서 입력 경로를 추가한다.
- 2026-09-30 5-2 RED: 도메인 시험 `change-classification.test.ts`(17개)와 애플리케이션 시험 `classify-candidates.test.ts`(9개)는 모듈이 없어 불러오기 단계에서 실패했다. 변경 세트 통합 시험에는 검증 결과의 분류 요약(B 2개, 자동 발행 후보 아님) 조건을 추가했고, 분류 항목이 없어 실패했다.
- 2026-09-30 5-2 GREEN(Task 5.6): 도메인 정책 `change-classification.ts`는 도메인 규칙 표의 변경 종류 11개를 판정하고, 기본 정책 값(5%, 30%, 20%, 연속 3회, 3배, 행 수 50%)을 10진 문자열로 보관한다. 판정 순서는 사라짐, 음수, 새 항목, 내용 동일, 단위·조건 변경, 이상치, 무료·유료 전환, 변경 폭이다. 애플리케이션 함수 `classifyCandidates`는 검증 결과의 항목마다 등급을 정하고, 변경 세트 검증(`ValidateChangeSet`)이 결과를 `StoredValidation.classification`에 저장한다. 변경 세트 DTO는 분류를 `classification`으로 제공하고, 단계 5 이전에 저장한 검증 결과이면 null을 반환한다.
- 2026-09-30 5-2 판단: 사유를 적은 수동 보정은 원문 파서 결과가 아니므로 A로 분류하지 않는다. 또한 대량 변경 규칙(A 20% 초과 시 B)의 전체 항목은 기존 버전과 변경의 논리 키 합집합으로 계산한다. 예를 들어 항목 10개 중 1개만 소폭 변경하면 A 비율은 10%이므로 A를 유지한다. 이상치 비교 대상은 같은 모델·과금 항목·단위·통화이면서 리전이나 판매 경로가 다른 기존 가격이다. 구조 이상(스키마 위반, 빈 응답, 행 수 50% 이상 감소)은 수집 실행 전체의 판정이므로 `classifyRun`으로 분리했고, 2C 단계 4의 수집 실행에서 연결한다.
- 2026-09-30 5-2 REFACTOR(Task 5.7): 2C 검증의 급변 경고 기준 `DEFAULT_PRICE_JUMP_THRESHOLD`는 변경 등급 정책의 `jumpMin`에서 읽는다. 대량 변경 규칙은 `escalateBulkAutomatic`으로 분리해 수집 실행 판정과 변경 세트 분류가 같은 함수를 사용한다. 변경 세트 상세 화면의 등급 표시는 가격 화면을 정리하는 단계 6에서 추가한다.
- 2026-09-30 5-3 RED: 도메인 시험 `auto-publish-policy.test.ts`(12개)와 DB 통합 시험 `test/integration/application/platform/auto-publish-change-set.test.ts`(7개)는 모듈이 없어 불러오기 단계에서 실패했다. 계획은 Test 5.8·5.9의 위치를 `test/unit/application/use-cases/`로 정했지만, 동시 발행 충돌, 트랜잭션 되돌림, DB 검사 조건을 확인하려면 실제 DB 저장소가 필요하므로 2C 발행 시험과 같은 DB 통합 시험 폴더에 두었다. 정책 판단의 경계는 도메인 단위 시험이 검증한다.
- 2026-09-30 5-3 GREEN(Task 5.10): 도메인 정책 `decideAutoPublish`는 공개 범위, 차단 문제 없음, 분류 있음, 모든 출처의 사용과 자동 발행 허용, 모든 변경이 사유 없는 후보, 모든 변경이 A, 사람이 확인해야 하는 경고 없음을 모두 충족할 때만 발행을 허용한다. 시스템 승인이 대신 확인할 수 있는 경고는 대표 시나리오 영향 미반영(IMPACT_INCOMPLETE)뿐이다. 마이그레이션 0010은 출처의 `auto_publish`(기본값 false, 조직 출처는 true 불가)를 추가하고, 승인·발행·가격 개정·감사 기록이 사용자 대신 시스템 정책(`auto_publish_policy`)을 기록할 수 있도록 검사 조건을 바꾼다. 또한 출처 설정 트리거가 `auto_publish` 열의 변경을 허용하도록 함수를 다시 정의한다.
- 2026-09-30 5-3 GREEN(Task 5.10, 유스케이스): `AutoPublishChangeSet`은 시스템 행위자(`auto_publish_policy`)만 호출할 수 있다. 준비 단계는 2C 검증을 실행하고, 정책이 허용하면 트랜잭션 밖에서 다음 버전을 컴파일한다. 완료 단계는 검토 요청, 시스템 승인, 발행을 2C 유스케이스로 한 트랜잭션에 저장한다. 정책이 허용하지 않으면 검증한 초안으로 남기고 사유를 반환한다. 시스템 행위자는 공개 범위의 변경 세트만 읽을 수 있고, 조직 범위는 403이다.
- 2026-09-30 5-3 결함 수정: DB 통합 시험에서 가격이 같고 원문 근거만 새로 확인한 후보를 소폭 변경(A)으로 분류하는 결함을 발견했다. 분류의 내용 키에서 원문 근거 ID를 제외해 변경 없음(기록만)으로 분류하도록 고쳤고, 단위 시험을 추가했다. 따라서 같은 가격을 다시 확인한 수집 결과는 자동 발행 대상이 아니다.
- 2026-09-30 5-3 REFACTOR(Task 5.11): 자동 발행은 2C의 검증·검토 요청·승인·발행 유스케이스를 그대로 호출한다. 행위자 구분은 `isAutoPublishPolicy`와 `publisherOf`로 분리해 승인과 발행이 같은 함수를 사용한다. 완료 단계에서 출처 허용을 다시 판단하던 중복 확인은 제거했다. 대신 발행 유스케이스의 승인자 권한 확인이 시스템 승인의 출처 허용을 확인하고, 허용이 꺼졌으면 APPROVAL_REVOKED로 거부해 검토 요청과 승인까지 되돌린다.
- 2026-09-30 5-3 동시 발행: 같은 기반에서 준비한 두 자동 발행 중 먼저 완료한 발행만 반영되고, 나중 발행은 검토 요청 단계에서 VALIDATION_STALE(409)로 거부된다. PGlite는 연결 1개에서 문장을 순서대로 실행하므로, 시험은 두 발행을 모두 준비한 뒤 차례로 완료하는 방식으로 경합을 재현한다.
- 2026-09-30 5-3 변이 시험: 도메인 정책의 조직 범위 거부 제거, 발행의 출처 자동 발행 확인 제거, 시스템 행위자의 조직 범위 거부 제거 3개를 적용했고, 각각 시험이 실패했다. 5-2의 급변 경계 변이(>=를 >로)와 수동 보정 판정 제거 2개도 시험이 실패했다.
- 2026-09-30 5-3 롤백 기준: 운영 절차(`platform-runbook.md`)는 순방향 마이그레이션만 사용한다. 0010은 열 추가와 검사 조건 완화이므로, 이전 코드가 쓰는 행(사용자 승인·발행)은 새 검사 조건도 충족한다. 따라서 계획의 '되돌림 스크립트로 열 제거' 대신 코드 롤백만 수행하고, 추가한 열은 남긴다. 자동 발행을 멈추려면 출처의 `auto_publish`를 false로 바꾸고, 이미 자동 발행한 버전은 철회 절차로 되돌린다.
- 2026-09-30 5-3 연결 범위: 자동 발행을 호출하는 예약 수집 실행은 2C 단계 4에서 연결하고, 출처 설정 화면의 자동 발행 전환은 2C 단계 4의 출처 관리에서 추가한다. 현재 출처 목록 API는 `autoPublish` 값을 읽기 전용으로 반환한다.
- 2026-09-30 단계 5 Quality Gate: 품질 명령 11개가 통과했다. 전체 시험은 3,912개(시험 파일 359개), 공개 E2E는 234개, 플랫폼 E2E는 35개이고, 커버리지는 문장 93.21%, 분기 86.3%, 함수 92.68%, 줄 94.18%다. 0010 기존 자료 적용은 2C 사용자 승인·발행·감사 자료를 만든 DB에서 0010의 검사 조건 5개를 제거하고 다시 추가하는 시험으로 확인했다(PostgreSQL은 검사 조건을 추가할 때 기존 행을 모두 검사한다). 불변 조건은 승인·발행 표의 수정 금지 트리거와 출처 설정 트리거(허용 열에 auto_publish 추가)로 유지한다. 운영 DB의 자동 발행 기본값 확인은 main 반영과 운영 마이그레이션 뒤에 기록하므로, 단계 5는 운영 확인 전까지 완료로 표시하지 않는다.
- 2026-09-30 운영 반영 기록: 2026-09-30 사용자 승인으로 main을 e6b342d로 반영했다. 운영 배포(dpl 주소 ai-cost-dashboard-6w615sivc)는 Ready이고, 빌드가 운영 DB에 0009_vendor_price_dimensions와 0010_auto_publish_policy를 새로 적용했으며, 기존 공개 포인터를 유지했다. `/api/health`는 database=ok, region=sin1, commit=e6b342d를 반환했다. 공개 화면 8개와 가격 조회 API 2개가 200이고, P2는 `public, max-age=31536000, immutable`로 원문과 해시를 반환하며, 없는 버전은 404다. 1920×1080에서 요약·하드웨어 비교·모델 성능 비교·보고서 화면의 가로 넘침과 콘솔 오류가 없었다. 운영 확인 뒤 태그 11개를 push했다. phase2c-h1~h3은 c432260, phase2c-h4는 1234f69, phase2c-h5는 9562445, phase2c-h6은 2dac342, phase2c-h7은 74ca3ef이고, phase2d-1은 e72bbae, phase2d-2는 9adef51, phase2d-3은 b4f76cb, phase2d-4는 80558b9다. 단계 5의 태그는 운영 DB의 auto_publish 기본값을 확인한 뒤 추가한다.
- 2026-09-30 6-1 RED: `resolve-current-data-bundle.test.ts`(4개)는 유스케이스 모듈이 없어 불러오기 단계에서 실패했고, `catalog.test.ts`의 A2 시험 1개는 캐시 머리글이 no-store여서 실패했다.
- 2026-09-30 6-1 GREEN: `ResolveCurrentDataBundle`은 현재 자료 묶음(가격 릴리스, InferenceX 성능 스냅숏, GPU 가격 목록, 환율 개정, 모델 성능 스냅숏)의 ID를 반환한다. 환율은 가격 릴리스에 포함하므로 환율 개정 ID는 `release:<가격 릴리스 ID>`다. 현재 자료를 조회하지 못하면 번들 대체 버전의 ID를 반환하고, source=fallback과 사유 코드를 함께 표시한다. A2는 같은 포인터 조회에서 읽은 릴리스로 `data` 묶음을 추가하고, 로그인 토큰이 없는 요청은 `public, max-age=0, s-maxage=60, stale-while-revalidate=300`으로 공유 캐시에 보관한다. 따라서 새 발행은 최대 60초 뒤 새 견적에 반영된다. A4의 현재 모델 목록은 no-store를 유지한다. 성능·GPU 가격·모델 성능 자료는 아직 번들만 있으므로, 서버는 `BundledCompanionData`로 번들 ID를 반환하고, 2D 단계 7의 수집 자동화에서 DB 자료로 바꾼다. 브라우저 구성 루트는 http 방식에서 `HttpCurrentDataRepository`(A2)를, 번들 방식에서 `BundledCurrentData`를 사용한다.
- 2026-09-30 6-1 REFACTOR(Task 6.4): 2C의 현재 버전 해석(`HttpReferenceData.getDefaultReleaseId`)과 새 어댑터가 같은 A2 경로 상수 `CURRENT_CATALOG_PATH`를 사용한다. 두 값은 A2의 같은 포인터 조회에서 만들므로 서로 다를 수 없고, 기본 버전 해석은 기존 응답(묶음 없는 A2)과의 호환을 위해 releaseId만 읽는다.
- 2026-09-30 6-2 RED: `current-data-watch.test.tsx`(8개)는 감시 모듈이 없어 불러오기 단계에서 실패했다.
- 2026-09-30 6-2 GREEN: `useCurrentDataWatch`는 첫 조회 결과를 기준으로 삼고, 창 포커스 복귀와 10분 간격으로 현재 자료를 다시 조회한다. ID가 바뀌면 문맥 막대의 버전 선택 옆에 '새 버전으로 전환: <버전 이름>' 단추를 표시하고 버전 목록을 다시 조회하며, 입력의 버전은 바꾸지 않는다. 사용자가 단추를 누르면 2C의 기존 버전 변경 절차(저장하지 않은 입력·재설정·계약 해제의 확인 창)로 전환한다. 조회에 실패하면 이전 자료를 유지한다. 이미 새 버전을 사용하는 입력에는 표지를 표시하지 않는다.
- 2026-09-30 6-2 결함 수정: 발행 반영 E2E에 열린 화면의 표지 확인을 추가했더니 표지가 나타나지 않았다. A2의 `stale-while-revalidate`를 브라우저도 적용해 발행 직후 첫 재조회에 이전 응답을 사용했기 때문이다. 따라서 A2는 브라우저에 `public, no-cache`(매번 재검증)를, CDN에 `CDN-Cache-Control: public, s-maxage=60, stale-while-revalidate=300`을 지정한다. 로그인 토큰이 있는 요청은 no-store를 유지한다. 수정 뒤 E2E에서 열린 화면의 표지, 선택할 때만 적용되는 전환, 새 견적의 새 버전을 확인했다(`captures/phase2d-6-2`). 표지가 나타나면 1920px 문맥 막대가 2줄이 되지만, 새 발행이 있을 때만 표시하므로 정상 상태의 한 줄 기준은 유지한다.
- 2026-09-30 6-2 REFACTOR(Task 6.7): 감시 주기(600초), CDN 공유 캐시(60초), 재검증 허용 시간(300초)을 `src/application/current-data-timing.ts` 한 곳에서 관리하고, 화면의 감시와 A2 머리글이 같은 값을 읽는다. 또한 번들 동반 자료의 GPU 가격 목록 ID를 상수(`LATEST_GPU_PRICE_CATALOG_ID`)로 바꿔, 열린 화면의 주기적 조회가 자료 파일을 내려받지 않게 했다. 통합 시험은 상수가 번들 파일의 ID와 같은지 확인한다.
- 2026-09-30 6-3 RED: `price-freshness.test.ts`(11개), `compare-vendor-prices.test.ts`(9개), `preview-price-impact.test.ts`(6개)는 모듈이 없어 불러오기 단계에서 실패했다. `list-model-catalog-vendor-prices.test.ts`의 3개는 모델 DTO에 공급업체 비교가 없어 실패했고, `catalog-screen.test.tsx`의 검색·정렬 3개와 `context-bar.test.tsx`의 결론 영향 3개는 화면 요소가 없어 실패했다.
- 2026-09-30 6-3 GREEN(신선도, 비교): `PriceFreshness`는 확인일부터 기준일까지 30일 이내를 fresh, 31~90일을 check, 90일 초과를 stale로 판정하고, 확인일이 기준일보다 늦으면 0일로 본다. `CompareVendorPrices`는 비교 키(모델, 공급업체, 판매 경로, 양자화, 서비스 등급, 리전, 가격 종류)가 같은 입력·출력 단가만 한 행으로 합치고, 혼합 단가(입력 3 : 출력 1)가 낮은 순서로 정렬한다. 최저가에서 집계기 기준 가격과 OpenRouter 경유 가격은 제외하며, 현재 계산 가격 개정이 속한 행을 표시한다. `ListModelCatalog`는 시계를 연결한 구성에서 가격 선택 개정 중 기준일에 적용하는 조건 없는 USD 토큰 단가로 비교 행을 만든다. 조건부 단가(컨텍스트 구간, 배치, 캐시)와 다른 통화의 단가는 제외한다. 확인일은 현재 개정의 적용 시작일이며, 수집 자동화(2D 단계 7)가 원문 조회일을 기록하면 그 날짜로 바꾼다.
- 2026-09-30 6-3 GREEN(화면): 모델 상세에 '공급업체별 가격' 표를 추가하고, 신선도는 색과 문구('30일 이내 확인', '확인 필요(31~90일)', '오래됨(90일 초과)')로 함께 표시한다. 화면 문구 규칙이 근거 없는 '최신' 표현을 금지하므로, 계획의 '최신'은 '30일 이내 확인'으로 표시한다. 목록에는 이름·회사·별칭 검색과 정렬(모델 단가표 순서, 이름 순, 입력 단가 낮은 순)을 추가했고, 표시 수 안내는 검색 결과 수를 사용한다.
- 2026-09-30 6-3 GREEN(결론 영향): `PreviewPriceImpact`는 새 버전의 선택 조합·기준안 대안 가격 변경 건수, 변경 전후 누적 필요 예산, 결론 변경 여부를 계산한다. 결론 비교 키는 결정 질문별 결론 상태와 제시 조합, 기준안 대비 방향(낮음·같음·높음), 권장 조합이다. 사용 중인 대안이 새 버전에 없으면 비교하지 않고 입력 재설정 필요를 알린다. 문맥 막대는 새 버전 표지 옆에 '선택 조합 가격 변경 N건 · 누적 A → B · 결론 변경 있음/없음'을 표시하며, 입력은 바꾸지 않는다.
- 2026-09-30 6-3 REFACTOR: 가격 변경 알림(UC23)과 결론 영향이 같은 가격 판단 함수(`application/reference-data/price-changes.ts`의 `optionPriceChanges`, `usedOptionIds`)를 사용한다.
- 2026-09-30 6-3 남은 항목(Task 6.11, 6.12 미완료): 비교표 행의 '이 공급업체 가격으로 계산'은 시나리오 입력에 대안별 공급업체 가격 선택 항목이 없으므로, 입력 형식과 계산 엔진의 변경이 필요하다. 또한 머리글의 '사용한 가격 중 가장 오래된 확인일'은 번들 기준정보(형식 1)에 개정별 확인일이 없고, 모델 성능 화면과 비교표의 가격 해석 통합(Task 6.12)도 같은 입력 항목을 전제로 한다. 따라서 세 항목은 2D 단계 7의 수집 커넥터가 공급업체별 대안과 원문 조회일을 발행한 뒤 함께 구현하고, 그때까지 Task 6.11과 6.12는 미완료로 유지한다.
- 2026-09-30 단계 6 로컬 품질 기록: 처음 실행에서 3가지가 실패했다. 먼저 `build`는 신선도 색 선택자 `[data-freshness='check']`가 CSS 모듈의 순수 선택자 규칙(지역 클래스 포함)을 위반해 실패했으므로, `.sub[data-freshness=...]`로 고쳤다. 다음으로 `test:coverage`는 애플리케이션 분기 89.88%로 기준(90%)에 미달했으므로, 결론 키(`conclusionKey`)의 방향·권장 조합 분기 시험과 공급업체 가격 비교의 확인일 없음·집계 채널 분기 시험을 추가했다. 마지막으로 `check:static`은 현재 자료 감시(6-2)가 초기 JS에서 사용하는 GPU 가격 목록 ID 상수('gpu-prices-2026-09')를 번들 자료로 판단했다. 목록 자료 파일은 여전히 지연 불러오기 청크에만 있으므로, 검사 기준을 목록 ID에서 자료 파일에만 있는 항목 ID(예를 들어 aws-h100-on-demand)로 바꿨다. 다시 실행한 결과 품질 명령 11개가 통과했다. 단위·통합 시험 4,112개 이상과 공개 E2E가 통과했고, 플랫폼 E2E는 첫 실행에서 platform-roles(조회자 로그인 뒤 안내 문구 대기)와 verification-captures(ECONNRESET) 2개가 실패했지만 코드 변경 없이 다시 실행해 37개가 모두 통과했다. `pnpm audit --prod`는 알려진 취약점 0개다. 5개 해상도(1920, 2560, 1440, 1536, 390) 캡처는 `captures/phase2d-6-3`에 있으며, 검색·정렬이 필터 영역에 들어가고 가로 넘침이 없다. 번들 방식의 워크북 버전은 가격 선택 개정이 없어 공급업체별 가격 표를 표시하지 않으며, 표의 표시는 단위 시험과 http 방식 발행 자료에서 확인한다. 미리보기 배포의 표지 확인, 저장 개정본·공유 링크의 결과 유지 확인, main 반영은 사용자 확인 뒤 진행하므로 단계 상태는 In Progress로 유지한다.
- 2026-09-30 단계 7 시작: 선행 조건 중 2C 단계 4의 4-1, 4-5, 4-6은 로컬 완료다. 반면 예약 작업 추가(`vercel.json`)의 사용자 승인은 받지 않았으므로, 7-4의 예약 작업은 코드와 시험까지 구현하고 `vercel.json` 변경과 운영 적용은 승인 뒤로 둔다.
- 2026-09-30 7-1 RED·GREEN(Test 7.1, Task 7.2): 공통 계약 시험 틀(`test/support/source-connector-contract.ts`)은 4가지 규칙을 확인한다. 첫째, 등록부의 origin과 경로만 요청한다. 둘째, 페이지 근거는 받은 원문 바이트와 같다. 셋째, 가격 행의 단가·선납액과 측정 행의 측정값은 원문에 적힌 숫자다(커넥터가 반올림 자릿수를 선언하면 반올림 값도 허용한다). 넷째, 구조가 다른 응답은 페이지를 만들지 않고 구조 변경으로 거부한다. 또한 페이지 커서는 한도 안에서 끝나고, 저장한 원문에서 행을 1개 이상 만들어야 한다. 계획의 `normalize`, `validateStructure`는 별도 메서드로 두지 않았다. 정규화는 애플리케이션의 공통 정규화(UC46, UC27)가 수행하고, 구조 검사는 `fetchPage`가 구조 변경 오류로 표현하기 때문이다. 시험 틀의 자체 시험(4개)은 틀과 함께 작성해, 실패 실행을 따로 기록하지 않았다. 등록부는 `REGISTERED_CONNECTORS`(커넥터 종류, 가격·성능 종류, 출처 그룹, 요청 방식)와 생성 함수를 1곳에 두고, 등록 시험은 목록에 없는 등록부 값이 없어 실패했다(RED).
- 2026-09-30 7-1 REFACTOR(Task 7.3): 기존 HTTP 커넥터 5개(OpenRouter, Azure, Anthropic, OpenAI, InferenceX)를 2026-09-30에 저장한 실제 공개 응답(`test/support/ingestion/`, OpenRouter는 앞 25개 모델)으로 공통 계약 시험에 연결했고, 모두 통과했다. AWS는 공식 SDK 커넥터이므로 HTTP 계약 시험 대신 기존 SDK 시험을 유지한다.
- 2026-10-01 7-2 RED(Test 7.4): 2026-09-30에 저장한 실제 공개 응답으로 3묶음의 시험을 먼저 작성하고, 커넥터 모듈이 없어 실패하는 것을 확인했다. 첫째, 모델 목록 API(DeepInfra, Novita, Cerebras, SambaNova)는 1토큰당 센트(지수 표기), 0.0001 USD 단위 정수, 1토큰당 USD 문자열의 단위와 양자화 표기를 시험한다. 둘째, Markdown 문서(Google Gemini, xAI, Cloudflare)는 처리 등급(표준, 배치, 유연, 우선), 문맥 길이 구간, 예정된 가격 변경일, 칸 수가 다른 표 행의 제외를 시험한다. 셋째, CSP 가격 목록(AWS Bedrock, Azure AI Foundry, OCI)은 1K 토큰 단위, 교차 리전과 배포 유형, 약어 미터 이름, 제품 이름의 문맥 조건을 시험한다. 고정값 확인으로 DeepInfra gpt-oss-120b는 입력 $0.037, 출력 $0.17(100만 토큰)이다.
- 2026-10-01 7-2 GREEN(Task 7.5): 커넥터 10곳을 추가했고, OpenAI와 Anthropic은 2C 4-4의 커넥터를 사용한다. 원문에 없는 값을 만들지 않는 원칙에 따라 3가지를 결정했다. 첫째, DeepInfra의 캐시·우선·유연 가격은 입력 가격에 곱하는 비율이므로 행을 만들지 않고 제외 사유(RATE_MULTIPLIER_NOT_SUPPORTED)만 기록한다. 둘째, 1토큰당 센트는 소수점만 옮겨 100만 토큰당 USD로 정확하게 환산하고, 공통 계약 시험 틀에 단위 환산 계수(unitScales)를 선언하게 했다. 셋째, 기준 토큰 수가 없는 문맥 표기(Azure ShortCo·LongCo, OCI Short Context)는 조건을 추정하지 않고 발행을 막는다(SOURCE_CONDITION_UNKNOWN). 또한 Azure AI Foundry의 미터 이름은 약어이므로 등록한 표지만 해석하고, 모든 행에 모델 대응 확인 경고(SOURCE_MODEL_NAME_ABBREVIATED)를 기록한다. Gemini 문서는 `pricing.md`가 HTML을 반환하므로 `pricing.md.txt`를 등록했고, 한 절에 모델 ID가 여러 개이면 같은 가격 표를 모든 ID에 기록한다. xAI 문서는 `docs/models.md`가 `developers/models.md`로 이동했으므로 이동한 주소를 등록했다.
- 2026-10-01 7-2 실제 응답 전체 확인: 저장한 fixture 밖의 전체 응답(Azure Foundry eastus2 1페이지 1,000건, Bedrock us-east-1 1.4MB, OCI 650건)으로 커넥터를 실행해 3가지 결함을 찾아 고쳤다. 첫째, Bedrock Nova 모델은 교차 리전과 배치 표지가 사용 유형(usagetype)에만 있어 중복 행 50건이 발행을 막았다. 둘째, OCI의 'Grok 4.7 Priority'가 별도 모델로 기록됐다. 셋째, Azure의 실시간 음성 미터(예: gpt4omini-rt-aud1217)가 낱말 가운데의 표지 때문에 제외되지 않았다. 따라서 이 3건의 시험은 수정과 함께 작성해, 실패 실행을 따로 기록하지 않았다. 수정 뒤 전체 응답의 발행 차단은 Bedrock 0건, 문맥 기준이 없는 Azure 113건과 OCI 24건이다. Gemini 문서는 277행을 만들고, 음성·실시간 모델처럼 텍스트 가격이 없는 칸은 SOURCE_CELL_UNSUPPORTED로 제외한다.
- 2026-10-01 7-2 REFACTOR(Task 7.6): 단위 변환(소수점 이동, 지수 표기 변환, 양자화 표기, UNIX 시각)을 `src/infrastructure/ingestion/units/source-units.ts`로, JSON 응답 1페이지 결과를 `source-rows.ts`의 `jsonSourcePage`로, Azure Retail Prices의 페이지 읽기를 `azure/azure-retail-page.ts`로 추출했다. Markdown 표 파서는 2C 4-4의 `markdown/markdown-table.ts`에 상위 제목(parentHeading)을 추가해 Gemini의 모델 절과 처리 등급 표를 함께 읽는다. 단위 변환과 상위 제목의 시험은 추출과 함께 작성했다.
- 2026-10-01 7-3 GREEN(Task 7.8 커넥터): GPU 임대 공개 가격 커넥터 12곳(OCI, AWS EC2, Verda, Vultr, CoreWeave, Nebius, Crusoe, DigitalOcean, Hyperstack, Hot Aisle, RunPod, Google Cloud)을 추가했고, Azure는 7-1의 커넥터를 사용한다. HTML 가격 페이지는 `html/html-page.ts`의 공통 읽기를 사용하고, 근거는 화면에서 실행되지 않도록 text/plain으로 저장한다. 커넥터 시험은 커넥터별로 fixture와 함께 작성했으므로, Test 7.7의 실패 실행은 따로 기록하지 않았다. 확인한 사항은 4가지다. 첫째, CoreWeave 가격 페이지는 2026-10-01에 404를 반환했으므로, fixture는 2026-09-30에 저장한 원문을 사용한다. 둘째, Google Cloud 가격 페이지는 5.9MB이므로 출처별 응답 한도(maxBytes)를 8MiB로 설정했고, 페이지가 지역을 표기하지 않아 지역을 기록하지 않는다. 셋째, Hot Aisle의 베어메탈 가격은 같은 제품의 가상 머신 가격과 논리 키가 같아 중복으로 제외한다. 넷째, DigitalOcean의 취소선 가격은 행을 만들고 검토 경고(SOURCE_PRICE_STRUCK_THROUGH)를 기록한다.
- 2026-10-01 7-3 GREEN(Task 7.8 발행 흐름): 발행 릴리스의 gpu_hour 가격을 하드웨어 화면의 GPU 가격 목록으로 바꾸는 경로를 추가했다. RED에서 변환 모듈이 없어 순수 함수 시험 8건과 저장소 시험 6건이 실패하는 것을 확인했다. 변환 규칙은 `src/application/reference-data/release-gpu-prices.ts`에 있다. 먼저 USD 목록가, 시간 과금, 온디맨드 또는 1개월·1년·3년 약정만 사용하고, 약정 선납액은 약정 기간(개월 × 730시간)으로 나눠 시간당 요금에 더한 뒤 GPU 수로 나눈다(Test 7.7의 Azure 예약 환산, 551,221 USD·12개월·GPU 8개는 GPU당 7.8656 USD). 다음으로 같은 공급업체·하드웨어·요금 조건의 가격이 여러 지역에 있으면 GPU당 가격이 가장 낮은 지역 1개를 사용하므로, 지역 수가 많은 공급업체가 중앙값에 과도하게 반영되지 않는다. 마지막으로 항목 ID는 번들 목록과 같은 '공급업체-하드웨어-요금 조건' 규칙이므로, 사용자가 선택한 번들 항목 ID를 발행 목록에서도 사용할 수 있다. 발행 목록은 번들 목록 중 발행 가격이 있는 공급업체의 공개 가격만 교체하고, 참고 추정가와 다른 공급업체의 가격은 유지한다. 서버는 현재 자료 묶음(A2)의 gpuPriceCatalogId를 `gpu-prices-release-<릴리스 ID>`로 반환하고, 새 경로 K5(`/api/gpu-prices/:catalogId`)가 목록 JSON을 장기 캐시로 제공한다. 브라우저의 HTTP 배포는 K5 목록을 사용하고, 현재 자료나 K5를 읽지 못하면 번들 목록을 사용한다. 적용 기간은 릴리스 발행일 기준으로 확인하므로, 같은 목록 ID는 항상 같은 내용이다.
- 2026-10-01 7-3 발행 검증 결함: DB 발행 시험에서 gpu_hour 가격이 '등록되지 않은 모델(MODEL_UNKNOWN)'로 발행을 막는 것을 확인했다. GPU 임대·구매 가격은 모델 ID 자리에 하드웨어 ID를 기록하므로, 발행 검증 규칙이 gpu_hour, gpu_month, purchase 가격을 모델 목록으로 확인하지 않게 고치고, 검증 규칙 버전을 `price-validation/2`로 올렸다. 규칙 버전은 저장한 검증 결과가 어떤 규칙의 결과인지 구분하는 기록이며, 승인 조건은 바뀌지 않는다. 수정 전에 검증 시험 1건이 실패하는 것을 확인했다. 또한 OCI 커넥터 2곳의 공급업체 이름을 번들 목록과 같은 'Oracle OCI'로 바꿨다.
- 2026-10-01 7-3 REFACTOR(Task 7.9): 가격 선택 규칙에 중앙값 범위(medianScope: all, csp, neocloud)를 추가했고, 기본값은 기존 규칙과 같은 전체(all)다. RED에서 범위 지정, 빈 범위의 처리, 범위별 중앙값 계산의 시험 3건이 실패하는 것을 확인했다. 공급업체 구분은 항목의 vendorType을 먼저 사용하고, 없으면 공급업체 이름(AWS, Microsoft Azure, Google Cloud, Oracle OCI는 CSP)으로 판단한다. 지정한 범위에 공개 온디맨드 가격이 없으면 공개 가격이 없는 경우와 같이 참고 추정가(허용한 경우) 또는 '가격 입력 필요'로 처리한다. 번들 목록(gpu-prices-2026-09)의 GPU 1개 시간당 중앙값(USD, 괄호는 항목 수)은 아래 표와 같다. 예를 들어 H100은 전체 4.41(13), CSP 11.06(5), Neocloud 3.90(8)이므로, CSP 중앙값은 전체 중앙값의 약 2.5배다. 반면 Neocloud 중앙값은 전체 중앙값과 같거나 3~12% 낮고, 항목이 1개인 GB200만 34% 낮다. 따라서 기본값을 Neocloud로 바꾸면 자체 운영 비용이 낮아지고, CSP로 바꾸면 크게 높아진다. 기본값 변경은 사용자 확인 뒤 적용한다.

  | 하드웨어 | 전체 | CSP | Neocloud |
  | --- | --- | --- | --- |
  | A100 | 2.21(2) | 5.12(1) | 2.21(1) |
  | B200 | 7.15(8) | 14.00(2) | 6.85(6) |
  | B300 | 8.45(6) | 15.00(2) | 7.89(4) |
  | GB200 | 16.00(3) | 16.00(2) | 10.50(1) |
  | GB300 | 9.72(2) | 18.00(1) | 9.72(1) |
  | H100 | 4.41(13) | 11.06(5) | 3.90(8) |
  | H200 | 4.64(12) | 10.00(4) | 4.50(8) |
  | MI300X | 3.39(6) | 6.00(2) | 2.99(4) |
  | MI325X | 3.80(1) | 없음 | 3.80(1) |
  | MI355X | 8.60(1) | 8.60(1) | 없음 |
- 2026-10-01 7-4 RED·GREEN(Test 7.10): 집계기 교차 검증 규칙(`src/application/platform/catalog/cross-check-aggregators.ts`)의 시험을 먼저 작성하고, 모듈이 없어 실패하는 것을 확인했다. 비교 키는 공급업체 이름(별칭 표 포함, 예를 들어 'bedrock'·'amazon-bedrock'·'AWS'는 같은 공급업체)과 모델 이름(경로 마지막 부분, Bedrock의 'global.anthropic.' 접두어 제거, 영문 소문자·숫자 외의 글자를 '-'로 바꿈)으로 만든다. 1차 값이 있으면 가장 가까운 1차 값과의 차이가 20%를 넘을 때 경고하고, 1차 값이 없으면 서로 다른 집계기 2곳 이상이 같은 값을 기록할 때만 집계기 기준 가격을 만들며, 값이 다르면 수동 확인 대상으로 기록한다. 결과 형식에는 발행 후보가 없다(L8).
- 2026-10-01 7-4 실제 원문 확인: 2026-09-30에 저장한 전체 원문(models.dev 14,476건, LiteLLM 6,884건, OpenRouter 726건, Shadeform 72건)으로 실행해 2가지를 고쳤다. 첫째, LiteLLM에 부동소수 오차가 있는 값(예: 0.04999999999999999)이 있어 10진수 변환이 실패했다. 따라서 집계기 값은 소수점 12자리로 반올림하고, 교차 검증은 해석할 수 없는 값을 건너뛴다. 둘째, 집계기 기준 가격 1,847건과 수동 확인 대상 193건이 대부분 대시보드가 다루지 않는 재판매 업체의 모델이었다. 따라서 1차 가격이 있는 모델(다른 공급업체의 1차 가격 포함)만 기록하도록 규칙을 좁혔고, 같은 원문에서 각각 12건과 3건이 되었다. 두 수정은 시험을 먼저 고쳐 실패를 확인한 뒤 적용했다.
- 2026-10-01 7-4 GREEN(Test 7.11, Task 7.12): 집계기 어댑터 4곳(`src/infrastructure/ingestion/aggregators/`)은 교차 검증 관측값만 만들고, SourceConnector가 아니므로 가격 후보를 만들 수 없다. OpenRouter는 모델 ID의 제작사를 공급업체로 기록하고, Shadeform은 인스턴스 센트 가격을 GPU 수와 100으로 나눈다. 예약 확인 결과는 새 테이블 `scheduled_checks`(마이그레이션 0014, 종류·날짜별 1건)에 저장한다. I6은 `group` 조회 조건으로 그룹의 출처만 수집하고, 남은 시간이 60초 이상이면 그룹의 확인 작업(집계기 교차 검증, Epoch AI 원문 해시 비교)을 실행한다. 모든 집계기가 실패하면 보고서를 저장하지 않으므로 같은 날짜의 다음 호출이 다시 시도한다. Epoch AI 자료는 스냅숏 파일을 CLI로 만들고 검토해 커밋하는 절차를 유지하고, 예약 실행은 원문 해시가 번들 최신 스냅숏과 다른지만 기록한다. 검토자는 I7(`GET /api/ingestion/checks`)로 최신 결과를 조회한다. 발행 가격 읽기 포트는 GPU 전용에서 과금 항목을 지정하는 `PublishedPriceReader`로 일반화했다. RED에서 그룹 경로 시험 5건, 예약 확인 시험 4건, I7 시험 2건, 어댑터 시험 5건이 실패하는 것을 확인했다.
- 2026-10-01 7-4 REFACTOR(Task 7.13): 그룹 이름, 예약 시각, 집계기 목록을 `src/infrastructure/ingestion/scheduled-groups.ts` 1곳에서 관리하고, `vercel.json`에 수집 예약 작업이 있으면 같은 항목인지 시험이 확인한다. 운영 절차는 `docs/operations/scheduled-ingestion.md`에 기록했고, 기존 수집 운영 문서의 예약 작업 안내를 그룹별 작업으로 바꿨다. `vercel.json` 변경, 운영 환경 변수, 운영 DB 출처 등록, 마이그레이션 0014의 운영 적용은 사용자 승인 뒤 진행한다.
- 2026-10-01 단계 7 Quality Gate: 첫 실행에서 `pnpm test:coverage`가 application 분기 커버리지 89.87%(기준 90%)로 실패했다. 따라서 발행 GPU 가격 변환(선납액만 있는 가격, 같은 GPU당 가격의 지역 선택, 항목 순서), 교차 검증(0원 1차 값, 경고 순서, 같은 수의 집계기가 일치한 값 2개), 예약 확인(적용 기간 밖의 가격, 공개 버전 없음, 저장 경쟁, 요약 없는 이전 보고서, 성능 자료 확인의 시간 부족·조회 실패)의 경계 조건 시험을 추가했다. 남은 미확인 분기는 ID가 같은 항목의 정렬 비교처럼 입력에서 만들 수 없는 경우다. 재실행 결과 품질 명령 11개가 통과했다(단위·통합 4,481개, 공개 E2E 236개, 플랫폼 E2E 39개, 알려진 취약점 0개). 재실행 중 다음 단계의 RED 시험 파일을 저장소에 둔 탓에 `next build`의 타입 검사가 실패한 적이 있어, 해당 파일을 옮긴 뒤 빌드와 플랫폼 E2E를 다시 실행했다. 따라서 게이트를 실행하는 동안에는 작업 트리에 새 시험 파일을 추가하지 않는다.
- 2026-10-01 7-5 RED(Test 7.14, 7.15): 입력 시험(`vendor-price-selection.test.ts` 4개: 선택한 개정의 공급업체·판매 경로·리전·시장 차원으로 입력·출력 단가 해석, 선택 없음의 기존 조회 유지, 없는 대안·가격 선택이 없는 대안·대안에 없는 개정·중복 선택의 입력 문제, 정규화 정렬)과 화면 시험(모델 목록의 선택 가능 대안, 입력 편집 view-model 3개, 비교표의 선택·해제 1개), 성능 화면 시험 1개, 컴파일러 시험 1개를 작성했다. 선택 없음의 호환 시험을 제외한 모든 시험이 실패하는 것을 확인했다.
- 2026-10-01 7-5 GREEN(Task 7.16): 형식 5의 참조 선택에 `vendorPriceSelections`(대안 ID, 가격 개정 ID, 최대 50개)를 추가했다. 항목은 입력한 경우에만 정규화·해시에 포함하므로, 선택이 없는 기존 입력의 계산 키는 바뀌지 않는다. 입력 검사(`vendorPriceSelectionIssues`)는 형식 검사(`validateScenarioFields`)에 들어가므로, 브라우저 계산과 서버 저장·계산이 같은 검사를 사용한다. 계산 모델은 선택한 개정의 공급업체·판매 경로·리전·시장 차원을 API 대안의 가격 조회 조건에 적용한다(`withVendorPrice`). 모델 목록의 비교 행은 계산에 선택할 수 있는 대안과 개정(`selectableOptions`)을 반환하고, 비교표는 시나리오가 있을 때 '이 공급업체 가격으로 계산'과 '기본 가격으로 계산'을 표시한다. 선택한 행은 현재 계산 가격으로 표시하고, 선택을 모두 해제하면 항목을 지워 선택 전과 같은 입력이 된다. 참조 선택이 없는 입력에 선택하면 환율 선택과 같이 공개 전용 형식 5를 만든다.
- 2026-10-01 7-5 GREEN(컴파일러 규칙 추가): 릴리스 컴파일러(`DocumentReleaseCompiler`)는 가격 선택에 있던 논리 키만 새 개정으로 바꾸므로, 새로 발행한 다른 공급업체 가격이 대안의 가격 선택에 들어가지 않았다. 따라서 대안 ID와 모델 ID가 같고, 가격 선택에 없는 논리 키이며, 공급업체·판매 경로·리전·시장 차원이 기본 조회 조건과 다른 개정을 가격 선택에 추가하고 사용 키로 기록한다. 기본 조건과 같은 조건의 새 개정은 기본 계산 가격을 모호하게 만들므로 추가하지 않는다. 가격 파일의 `option_id`를 비우면 대안 ID가 `채널:모델 ID`가 되므로, 공급업체 가격을 대안에서 선택하게 하려면 발행 파일에 대안 ID를 지정해야 한다. 수집 커넥터 결과를 대안 ID에 자동으로 대응하는 규칙은 추가하지 않았다.
- 2026-10-01 7-5 REFACTOR(Task 7.17): 모델 성능 화면(`CompareModelPerformance`)은 시나리오가 공급업체 가격을 선택한 대안의 가격을 계산 모델과 같은 조회 조건으로 해석해 혼합 단가와 요청 비용에 사용하고, 선택이 없거나 해석하지 못하면 대표 단가를 사용한다. 저장 비교의 fingerprint는 공급업체 선택을 비가격 가정(assumptionHash)에 포함한다. 단가 조건(pricingCondition)과 같이 사용자가 고른 계산 조건이기 때문이며, 따라서 공급업체만 바꾼 두 실행은 가격 갱신이 아닌 가정 변경으로 비교한다.
- 2026-10-01 7-5 제약: 기본 공개 버전(`2026-06-workbook`, 형식 2)의 API 대안에는 가격 선택이 없으므로, 로컬 플랫폼 환경과 운영에서 비교표는 표시되지 않고 공급업체 선택도 할 수 없다. 이 제약은 2C 2-4, 3-1에 기록한 공개 기준 버전의 가격 선택 정보 부재와 같은 원인이다. 따라서 화면 동작은 단위·DOM 시험으로 확인했고, 5개 해상도 캡처와 E2E는 가격 선택이 있는 공개 버전을 발행한 뒤 미리보기 배포에서 수행한다.
- 2026-10-03 후속 7-6~7-8: 사용자 요청으로 웹 스크래핑을 Scrapling으로 정하고, 기존 HTML 가격표 8개를 Python 함수와 서버 어댑터로 전환했다. 구현·검증·운영 승인 경계는 [Scrapling 전환 계획](PLAN_scrapling-integration.md)을 따른다. 공통 품질 명령 11개, 500개 파일·5,205개 테스트, 일반 E2E 251개, 플랫폼 E2E 46개, Python 10개 시험과 실제 고정 HTTP 8개 출처 대조를 통과했다. 운영 배포·실제 수집은 별도 승인 대기다.

### 모델 비교 후속 7-9(2026-10-05)

사용자는 `/models`의 API 적용 상태와 근거 표시, 회귀 검증과 Draft PR 생성을 승인했다. [후속 계획](PLAN_model-api-application.md)에 RED·GREEN·REFACTOR와 검증 범위를 기록한다. 기존 계산 대안·가격·등급·저장 결과는 유지하며 main 반영·운영 배포는 별도 승인을 기다린다.
