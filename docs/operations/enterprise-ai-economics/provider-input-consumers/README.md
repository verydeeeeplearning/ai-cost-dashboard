# 공급 고정 입력의 원장·TC·상품조건 소비 인계

기준 `96ea1c0080af9593f5c4e4824ecb1bbb9250dfb7` 이후 통합 소유 변경입니다. 원래55작업/180수용기준/고객 연결 보류를 유지합니다. 이 보고는 공급 소비의 국소 구현·검증이며 전체 제품 완료 판정이 아닙니다.

고정 `ProviderFrozenInput`의 UUID·payloadHash·priceBasis를 다시 읽고 수량×고정 단가를 새 원장에 저장합니다. 가격은 공급 부분합, 선언 수량은 합성 계획 입력으로 표시합니다. source/capture/rights/applicability/public-assessment/technical-measurement 고정 manifest를 strict reader로 대사하고 cost-line hash가 소비 ref를 고정합니다. 기존 kernel/Input7/Result3/archive와 기존 원장은 재작성하지 않습니다.

상품 채택은 현재 commercial plan CAS 후 새 개정을 만들고 공급 부분합만 `cost.amount`에 반영합니다. `cost.complete=false`이며 기존 판매가격·수요·나머지 조건을 보존합니다. 공개 공급가격을 고객 판매가격·지불의사·실현매출로 취급하지 않습니다.

| 명령 | 경로 | 입력 |
|---|---|---|
| 읽기 전용 preview POST | `/api/organizations/{organizationId}/enterprise/provider-input-consumers/preview` | `dataMode,providerInput,boundaryRevisionId,sourceLineKey,categoryId,cashDate` |
| 새 원장 POST | 위 base의 `/ledgers` | preview 입력+`previewFingerprint`, idempotency key |
| 상품조건 개정 POST | 위 base의 `/commercial-plans/{entityId}/revisions` | `dataMode,providerInput,expectedRevisionId,expectedGeneration`, idempotency key |

`providerInput={inputId,inputHash,priceBasis}`이며 UUID/hash/허용 basis 외 키를 거부합니다. category는 compute/model_api이고 boundary의 included expected-input key와 일치해야 합니다. preview와 저장 모두 서버 단가·수량을 사용하며 client 금액을 받지 않습니다. 원장은 같은 기간을 요구하고 다른 보고 통화는 boundary에 명시된 기존 공개 고정 FX만 사용합니다. 원 USD·단가·수량을 보존하면서 합성 fixture의 68.8USD→93227.44KRW를 검증했습니다. FX fixture 자체는 공개 scope의 합성 테스트 개정이며 실제 ECB 수집 검증으로 확대하지 않습니다. 상품조건은 동일 기간·통화만 허용하며 임의 환산하지 않습니다.

새 저장·TC·동일키 replay는 현재 read/process/internal_report와 고정 processing-rights head를 검사합니다. 허용된 새 rights head도 과거 처리 head로 채택하지 않고 재고정을 요구합니다. 과거 DB strict 복원은 immutable binding을 대사하고 현재 읽기 회수·철회·만료 시 사용자 projection을 제한합니다. 현재 internal_report 회수는 full CSV를 차단합니다. 공급을 간접 참조하는 지원료 전용 원장에서도 source ledger의 현재 처리·보고 권리를 대사합니다. full CSV의 공급 행은 input UUID/hash/priceBasis/부분합 범위를 출력합니다.

append0054와 journal/snapshot을 추가했으며 table 수는169로 유지합니다. SQL이 sourceLineKey/event/서버 subtotal과 fixed FX/현재 proof를 다시 검사합니다. 자기일치 hash를 재계산하고 실제 typed columns까지 맞춘 정상 SQL control을 rollback한 뒤 세 위조를23514로 거부했습니다. 감사 실패는 원장 identity/행/head/감사 전부를 같은 transaction에서 rollback합니다.

최종 국소 native14시험 PASS, 기존 공급 producer10+실제 disk 근거 계보13+계약 unit1=3파일24회귀 PASS입니다. 명령/UTC/exit/원래 RED와 GREEN은 native에 보존했습니다. native13 단계와 새 지원료 transitive 반례14번째를 구분하고 실패한 fixture 작성·runner UUID 계약/기대 상태 오류도 그대로 보존합니다. 결과 수는 기능 완료율로 환산하지 않습니다. 품질 결과는 `quality.json`, 원문·source bytes 검증은 `proof-manifest.json`을 참조합니다.

P02/P03/P06은 원래 browser oracle과 승인 금액 흐름이 남아 전체 PARTIAL_PASS입니다. 자세한 국소/전체 범위는 `acceptance-scope.csv`에 있습니다. 고객 실제 연동/인증/quote 추출/approval/payments/livePG 독립 경합은 이 증거의 범위가 아닙니다. 전체 suite/coverage/build/55·180 재판정은 후속입니다.

사용자 세션3192와3193은 유지했습니다. 현재3193은 부모가 확인한 UI receipt80dafb4c(통합96ea1c00 기반)의 고정 서버이며 이 새 소비 코드를 포함하지 않습니다. 사용 중 runtime/DB에0054나 source를 HMR하지 않습니다. UI가 별도 고정 source/DB 계약으로 소비 버튼·preview·저장·재방문·CSV를 연결해야 합니다. 서비스 bridge setup POST422는 UI의 정확한 요청/오류 인계를 기다립니다.

같은11 guard roots/aggregate4GiB/free16GiB/320MiB native reservation을 지켰고 기존 output/자료/process/DB를 삭제·종료하지 않았습니다. 운영·외부 발송·유료 호출·main push/merge/deploy는 실행하지 않았습니다.
