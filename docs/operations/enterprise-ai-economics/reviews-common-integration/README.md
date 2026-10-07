# 고정 검토 보고 공통 연결과 실제 PDF

기준 `35f28ba`의 E05-6 leaf를 정식 읽기 UoW, composition, 다섯 Next GET 경로와 실제 Chromium PDF 출력에 연결했다. 같은 읽기 전용 repeatable-read transaction의 고정 보고·관측 reader와 현재 접근을 사용한다. 저장한 문서를 최신 입력으로 재계산하지 않는다. PDF 생성 뒤 새 snapshot에서 현재 권리와 출력 hash를 다시 대사하며 회수·만료되면 bytes를 반환하지 않는다.

## API 계약

조직 prefix는 `/api/organizations/:organizationId/enterprise`다.

| Method | 경로 | factory key |
| --- | --- | --- |
| GET | `/reviews` | list |
| GET | `/reviews/:reportKind/:runId` | readReport |
| GET | `/reviews/:reportKind/:runId/csv` | exportCsv |
| GET | `/reviews/:reportKind/:runId/print` | printableReport |
| GET | `/reviews/:reportKind/:runId/pdf` | pdf |

`reportKind`는 `portfolio/decision/tca/economic`이다. `dataMode`와 고정 `expectedFingerprint`를 사용한다. PDF와 CSV는 명시적 `projection=full` 또는 `restricted`를 요구한다. 중복 query, 미등록 query, 잘못된 UUID/JSON은 거부한다. 선택한 projection은 현재 자료 권한보다 넓어질 수 없다. restricted 출력은 원문 document를 null로 유지하며 금액·비율·순위·출처 상세를 감춘다. 응답은 private/no-store다.

정확한 query/DTO는 `enterprise-review-schema.ts` 및 `enterprise-review-reader.ts`, 실제 factory는 `enterprise-reviews-api.ts`와 `enterprise-review-pdf-api.ts`다. composition의 `enterpriseReviewDependencies()`는 같은 DB를 사용한다. 목록 cursor의 256-bit HMAC은 프로세스의 요청 무결성 키이며 새로운 인증·지속 접근을 만들지 않는다. 재시작하면 이전 15분 cursor가 무효화된다. 여러 production instance의 공유 cursor key 운영은 이번 로컬 검증 범위에 포함하지 않는다.

`returnPath=/enterprise/synthetic-server/screens/reviews`는 demo에서만 허용한다. 기존 조직 경로 whitelist와 returnFilter/returnPeriod/fixed selection 검증을 유지했다. customer-mode 합성 fixture가 demo 경로로 돌아가는 요청은 422다.

PDF 응답은 `application/pdf` bytes와 고정 fingerprint/projection hash/output policy header를 제공한다. 런타임 Playwright 1.63.0은 기존 캐시에서 offline 설치했으며 다운로드 0·install scripts 실행 0이다. 기존 로컬 Chromium만 사용하고 JavaScript/service worker/외부 요청을 차단한다. 네 종류의 고정 문서에 비용·공수·제약·가정 편익·ROI 기준 및 고정 식별자를 먼저 표시하고 고정 문서를 부록으로 넣는다. 합성 시연의 계획·선택을 실제 계약·지급·실현 성과로 표시하지 않는다.

## 실제 검증

신규 production UoW 인수 5개와 기존 E05-6 회귀 34개, 총 39시험이 2026-10-07 20:36:47.963~20:38:06.493 UTC에 통과했다. 로컬 정식 migrations/PGlite 저장 문서 네 종류 → 실제 Chromium A4 PDF → 로컬 PDF parser의 한국어·run ID·fingerprint·A4 크기 확인을 실행했다. 실제 생성 뒤 자료 권리를 회수하는 반례는 403이고 원래 문서는 불변이다. query/explicit projection, restricted masking, GET audit/멱등 무변경, customer-mode return 경계도 확인했다. missing-module RED 원문과 수정 과정의 로그를 로컬 증거로 보존했다.

[quality.json](quality.json)에 명령별 UTC/exit와 native 로그 hash를 기록했다. 타입·변경 ESLint 0경고·arch(1515 modules/7624 deps)·static 엔진 현재95fe/보관a57·Graft(2213 cards/11854 nodes/37023 edges)·실제 production build가 통과했다. build가 추가한 자기 전용 dist include만 정확히 제거해 기존 tsconfig bytes를 보존했다.

[artifact-manifest.json](artifact-manifest.json)은 네 PDF와 첫 페이지 PNG의 raw bytes SHA256/크기를 고정한다. A4 크기는 약 594.96×841.92 pt이며 한국어 텍스트를 실제 parser로 읽었다. portfolio 첫 페이지를 육안 확인했다. 예제 PDF는 합성 자료이며 원천·현재권한·DB와 렌더링 경로는 실제 로컬 코드다.

## 다음 작업 계약과 미실행 범위

UI 소유 `test/support/enterprise-ui-server.ts`는 현재 `response.text()`로 전달하므로 PDF 연결 시 `arrayBuffer()` bytes를 전달하도록 바꿔야 한다. 문자열로 변환한 PDF를 다운로드 완료로 판정할 수 없다. S09/P01 client/panel/브라우저와 helper의 보고 factory 주입은 독립 UI 후속 범위다. 실제 Clerk/고객 인증을 연결하지 않고 기존 합성 identity로 검증한다.

승인·예산 연결 canonical P01 양성 fixture, 전체 J01~J10, 영구 출력 receipt/0037·로컬 공유 정책, current portfolio decision GET은 후속이다. 현재 네 PDF 시험은 이 기능들의 완료 증거가 아니다. 180개 전체 수용·실고객·운영·배포를 완료로 판정하지 않는다. 고객 연동 보류는 mock 제품 구현을 중단하는 이유로 사용하지 않는다.

전체 V8 회귀는 기존 기준35f28ba에서 664파일/6738시험/2skip/실패0이나 application 분기88.0286%와 infrastructure79.8864%로 exit1이다. 자세한 native 분기 위치와 독립 tests-only 범위는 [전체 회귀 기록](../full-regression/coverage-after-leafs/README.md)에 있다. threshold는 낮추지 않는다.
