# 공통 계약 인계와 남은 연결

## 실제 Next 타입 차단

실제 Next HTTP 세 시험은 통과했지만 `pnpm typecheck`에 실제 생성 타입을 포함하면 TS2344가 9개 발생합니다. `src/infrastructure/http/route.ts`의 `RouteHandler` 두 번째 인자는 `params?: Promise<RouteParams>`이며 Next 생성 `ParamCheck<RouteContext>`는 필수 `params: Promise<any>`를 요구합니다. TC preview/base/고정 GET/export, portfolio authorizations/budget-links GET·POST, 고정 ledger GET 생성 파일이 실패합니다. 전체 경로·행은 [errors.json](evidence/common-next-type-blocker/errors.json)에 있습니다.

공통 composition의 exported Next 동적 handler 반환 타입을 필수 Promise params로 좁히는 adapter를 제안합니다. 정적 leaf의 optional 처리·DTO·권리/CAS/멱등/UoW는 보존해야 합니다. 공통 소유 통합 담당이 정확한 수정 위치와 SHA를 확정해야 합니다. UI는 generated 파일 패치나 타입 검사 완화로 해결하지 않았습니다. 런타임만 바꾼 tsconfig는 HEAD blob으로 복원했고 소유 source typecheck PASS와 실제 Next 생성 타입 FAIL을 분리했습니다.

실제 Next HTTP 시험의 공개 주소는 `http://localhost:3192`입니다. 설치된 Next16.3.6 `server/web/next-url.js`는 loopback127.0.0.1/::1을 localhost로 정규화하므로 127 Origin의 정상 요청도 공통 exact-origin 검사에서403이었던 초기 증거를 보존합니다. Origin 검사는 완화하지 않았습니다. 127 주소 지원이 필요하면 공통 owner가 호스트 정규화 계약을 별도로 정해야 합니다. 공개 운영 호스트/실인증은 미실행입니다.

## J01 공개 API 두 후보

812226f의 실제 계약에는 decision 수동 candidates/components/humanMinutes/fixed cost lines와 공개 GPU/benchmark/FX 참고, 154개 benchmark 관측이 있습니다. benchmark c1이나 p99를 API 모델 가격·계약 후보로 사용하지 않았습니다. 공개 API 가격2후보 producer가 없으므로 J01 원문 oracle는 FAIL입니다.

다음은 **제안이며 존재하는 endpoint/DTO가 아닙니다**. 통합 담당이 기존 가격 reader/ApplyApiCandidate·고정 실행 producer에 맞는 typed 계약을 제공해야 UI가 import할 수 있습니다.

- 제안 GET `/api/enterprise/evidence/public-api-prices`: 고정 `releaseId, valuationDate`와 모델·provider·region·조건 필터. 필요한 반환 필드는 `releaseId, priceRevisionId, modelId, sourceOptionId, sourceRevisionId, provider, region, pricingCondition, currency, unit, inputPricePerUnit, outputPricePerUnit, asOf, sourceUrl, sourceHash, termsHash` 및 현재 참조/값채택 허용 여부·적용 범위·partial/missing 상태입니다. 실제 고정 공개 자료의 가격/권리를 가져오며 unknown을 0으로 만들지 않아야 합니다.
- 제안 scoped read-only 후보 preview producer: 같은 service/workload mapping·20000문의 모집단·기간·통화·지역·입출력 token·retry·humanMinutes 가정과 위 fixed price 선택을 받습니다. 실제 application engine이 계산한 scenario/고정 price bindings/coverage·missing/source fingerprint를 typed 반환하고 기존 고정 run/원장 채택 writer에 연결해야 합니다. 후보별 직접비·공수/미확인·선택 조건을 같은 범위로 대조할 수 있어야 합니다. UI가 새 가격 공식이나 결과 DTO를 복제하지 않습니다.

## J08 준비서와 서버 복제

현재 `/enterprise/synthetic-server/prepare-customer-review`는 기존 prepare를 호출하는 ancillary 준비 화면입니다. `BrowserCustomerReviewPreparationRepository`는 mock 초안을 이 브라우저에만 불변 기록하며 원래 fixture/내부 값/관측/권리/사건 namespace를 복제하지 않습니다. 누락 질문/역할을 유지하며 부분 mock 입력은 별도 synthetic_fixture/mock_draft로 기록합니다. 현재 공개 참조는 0개입니다. prepare가 현재 pointer 권리를 검증하지 않으므로 임의 공개 참조를 허용했다고 표시하지 않습니다.

1aea5d71의 application/domain leaf 문서를 read-only 확인했습니다. execute/read는 아직 own 코드에 수신되지 않았고 DB/HTTP/Next도 미연결입니다. 문서의 proposed POST/GET는 배포 계약으로 사용하지 않습니다. 통합 담당은 exact strict HTTP request/response typed 파일, route path, DB/조립 SHA, current rights/멱등 replay/공개 pointer 정책과 후속 mock replacement writer를 전달해야 합니다. J08 서버 저장·재방문·혼합 자료 전체 oracle는 UNRUN입니다. S01 공통 entry/root 연결은 통합 담당 소유이며 이 ancillary 페이지를 12번째 주 화면으로 세지 않습니다.

## J07 비교

billing import/confirm의 존재와 Enterprise billing 제한범위 비교 HTTP의 존재를 구분합니다. 상위가 후자는 부재라고 확인했습니다. 수익/revenue를 billing으로 대체하지 않습니다. full-budget/partial-billing 비교 계약과 UI가 연결될 때까지 J07 FAIL을 유지합니다.
