# V2 자료 수용검증 결과

기준선 `4100210013e64103328e4c6eef8b3bf8d2f8f419`, 기존 감사 `bf010bdab8bd604505c4fd2e55d4e59d0989bfb2`에서 독립 owning 시험을 추가했습니다. 제품·SQL·공통 fixture·공식 진행 CSV는 수정하지 않았습니다. 커밋·push·배포·운영 DB·고객 API·비밀·외부 전송은 수행하지 않았습니다.

21개 기준의 판정은 **PASS 0 / PARTIAL 18 / FAIL 0 / UNRUN 3**입니다. 국소 시험 PASS를 전체 기준 PASS로 승격하지 않았습니다. root의 실제 HTTP/브라우저 검증은 별도 보고서에 기록됩니다.

## 실행과 자료 구분

- owning 시험: `test/integration/db/enterprise/evidence-acceptance-v2.test.ts`
- 지원 fixture: `test/support/enterprise-evidence-acceptance-v2.ts`
- 실제 실행: PGlite의 migration·SQL·transaction·Drizzle 저장소·TCA 평가/CSV·BusinessServices 명령, 공개 bundle reader와 CSV parser.
- 실제 공개 고정 자료: InferenceX `inferencex-observed-2026-10-05` 154행에서 64선택/90제외. GPU `gpu-prices-2026-10`의 실제 AWS/아시아 AWS/아시아 Azure H100 3상품. 이 자료는 추출/정규화 고정본이며 원응답 raw hash는 null, 권리는 unconfirmed입니다. 새로운 network probe로 주장하지 않습니다.
- 합성 고객형 자료: 10월 지원문의 집단, 160000/154800분, 미확인 실제절감 null, 명시적 credit 0. customer mode로 저장하는 fixture도 합성 의존 true이며 실제 고객 확보·실적·성과 승인을 뜻하지 않습니다.
- mock: EE-SYS-12의 원천 상태 port에 `EVIDENCE_UNAVAILABLE`을 주입했습니다. 고정 TCA 조회와 무관 업무 생성은 실제 DB/제품 명령입니다. 실제 외부 장애는 미실행입니다.

최종 실행 상태는 JSON의 `validation`을 기준으로 합니다. 최종 owning **27케이스 27 PASS / 0 FAIL**, 82.71초입니다. Scoped eslint는 exit 0, 경고 없음이며 소유 4파일 prettier 검사를 통과했습니다. 첫 작성 단계의 3 실패는 시험 Money 생성자·오류코드 기대·권리 fixture ID 충돌이며 제품 실패로 분류하지 않습니다.

## 기준별 판정

| 기준        | 판정    | 확인된 국소 범위                                                                                                                            | 남은 전체 oracle                                                                                                                     |
| ----------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| A01         | UNRUN   | 실제 공개 bundle와 rights:unconfirmed 확인만 수행                                                                                           | 4 확보상태 local_snapshot/prior_live_evidence/public_response_observed/connector_only의 현재 서버 화면 행동·allowed uses·복구 미실행 |
| A03         | PARTIAL | 실제154행 고객Quality·providerInventory false, 고객품질/가용성 채택 거부                                                                    | 점수/등급 변경→고정 고객 평가/화면 전체 대사 미실행                                                                                  |
| A05         | PARTIAL | 같은 고정 비용행 unknown/zero/not_applicable를 실제 TCA 평가에서 구분                                                                       | 공개요금/원천추정/actual 및 원천→보고 전체 라벨 여정 미실행                                                                          |
| A10         | PARTIAL | 없는 신규 고정 후보는 과거 공개 ID/내용/hash 유지; 제한/철회 뒤 DB 고정평가 불변                                                            | 실제 수집 실패/재시도 상태와 현재 UI복구 미실행; 후보없음은 network 장애가 아님                                                      |
| P01         | PARTIAL | 실제 H100 3상품의 공급자/지역/product/itemId 분리                                                                                           | 상품별 독립 가격개정/20후보 대안·실제 원장/API/화면 비교 미실행; normalizedHash는 catalog 전체 hash                                  |
| P02         | PARTIAL | 공개 benchmark 참고와 고객 품질/가용성 채택 경계 확인                                                                                       | 공급업체 평가 적용과 기술측정 적용의 별도 DB 상태/갱신 영향 미실행                                                                   |
| P03         | UNRUN   | 미측정 benchmark 성공률 null과 측정된 실제0을 구분하는 인접 국소 시험                                                                       | 평가 없는 공급자 미확인/등급·순위 생성 금지의 provider assessment oracle 미실행                                                      |
| P04         | PARTIAL | 실제 공개 가격 coverage partial, 고객지원 미포함 문구와 manual_reference_only 유지                                                          | 지원포함이 다른 견적 두 개의 완전 총액 순위 차단·공통범위 재확인 미실행                                                              |
| P05         | PARTIAL | 실제 공개 요금은 manual_reference_only/publicationAllowed:false; 권리 unconfirmed                                                           | 공개 계산기 default→실제 견적/체결 계약 등록 시도 및 원장/API/화면 대사 미실행                                                       |
| P06         | UNRUN   | 원천 제한/철회에 대한 기존 고정평가 ID/내용/hash 보존 인접 시험                                                                             | 공급업체 editorial 평가 갱신 후 가격/승인금액/hash 보존·새근거 고정 미실행                                                           |
| EE-DATA-01  | PARTIAL | customer mode에서 4원천 kind·estimated/measured·synthetic:true를 실제 DB 저장                                                               | public임금×고객추정공수/고객측정×public임금 혼합 계산→경제평가→보고 전체 축 대사 미실행                                              |
| EE-DATA-03  | PARTIAL | 원문JSON/재직렬화 hash 구분 실제 raw 저장; 공개자료 null 시각/조회효력/parser; source/capture/rights/applicability→TCA/CSV 직접고정         | parser/mapping 개정→평가→영속보고 전체 연결 미실행; 직접 TCA evidenceBindings에 parser/mapping 개정 연결 없음                        |
| EE-DATA-04  | PARTIAL | 미확인 store권리 수입 rollback, 원문실해시 검증, source 새개정 CAS 기대generation 충돌                                                      | 동일 hash 수입의 명령멱등/실제 HTTP 수집읽기→확정/발행 차단 전체 미실행; raw blob 재사용은 수입멱등이 아님                           |
| EE-DATA-05  | PARTIAL | 실제 CSV parser 정상3행/수식거부1행/명시적0/열변경차단/빈 records 보존                                                                      | 부분 pagination/미대조 filter/빈 billing 응답→부분합·전체 TCA 금지 통합 미실행                                                       |
| EE-DATA-08  | PARTIAL | 실제 TCA 같은행 3상태 및 실제 DB 질문별 missing/not_applicable/supportedZero·allowedAnalyses/blockedConclusions 구분; confidence/score 없음 | 안건 모든필수입력과 전체 경제평가/보고/화면 여정은 미실행; supportedZero는 확인한 근거의 명시적 입력 정책                            |
| EE-DATA-11  | PARTIAL | 4시연 준비복제 새customer ID/새revision/빈관측/교체자료/감사 derivedFrom; demo input 거부·public input 허용·합성 lineage 유지               | prepare만 검증, 운영 execute는 ENGINE_VERSION_UNAVAILABLE 이연; 일부 실제 고객교체/영속 복제감사/실제batch검증·승격 금지 여정 미실행 |
| EE-DATA-12  | PARTIAL | 제한/철회/권리만료 후 고정평가 ID/내용/hash 불변·신규 평가 제한; 권리만료 원문은 삭제되지 않음                                              | raw 보존만료(권리만료와 별개) 정책/명령·영향run 목록·승인/보고·동시 영속출력 oracle 미실행                                           |
| EE-SYS-10   | PARTIAL | 실제 DB 평가저장 후 강제중단 rollback, 재시도 저장1건                                                                                       | 비동기 수집/추출 job 실패/취소/부분성공·멱등완료 전체 미실행; transaction rollback을 async cancel PASS로 올리지 않음                 |
| EE-SYS-12   | PARTIAL | 모의 EVIDENCE_UNAVAILABLE 상태 port에서 실제 고정근거 반환; 실제 TCA 조회·무관 BusinessServices.create 지속                                 | 실제 출처 network 장애/연관job·동시 unrelated 입력/보고 전체 미실행; 장애 주입은 mock, DB/업무 명령은 actual                         |
| EE-MODEL-08 | PARTIAL | 고정 공개가격 참고가 publicationAllowed:false·rights:unconfirmed 유지                                                                       | 가격 catalog/계약가격 릴리스 등록→체결계약/지급일정/잔여의무 DB 무생성 전체 oracle 미실행                                            |
| EE-FLOW-10  | PARTIAL | 4시연 prepare복제 빈실적/교체목록·새customer ID·audit_only 관계                                                                             | 운영 customer 복제/부분 교체/후속 J01~J10 및 보고 여정 미실행; 빈prepare synthetic:false는 합성값을 복사하지 않았기 때문             |

## 중요한 미완료 경계

원문 보존 만료와 권리 만료를 구분했습니다. 실제 권리 만료 시험은 원문 다운로드·신규 평가를 제한하며 원문 blob·과거 평가 hash를 보존합니다. `src/infrastructure/db/schema/enterprise-evidence.ts:220`의 raw blob에는 보존 만료 메타가 없으며 `enterprise-evidence-repository.ts:705`의 조회는 현재 read권리만 검사합니다. 원문 retention expiry 실행 경로를 찾지 못해 그 subcase는 UNRUN입니다. 임의 보존기간을 만들거나 권리 만료로 대체하지 않았습니다.

`src/application/tca/evaluate-tca.ts:133`의 사슬은 source/capture/evidence/captureRights/processingRights/applicability를 직접 고정합니다. 공개 reader에는 parserVersion이 있지만 parser/mapping 개정에서 영속 보고까지의 전체 연결은 이 owning 시험이 입증하지 않습니다.

`CreateEnterpriseCustomerReview.prepare`는 새 ID·새 개정·빈관측·교체자료·감사 전용 derivedFrom을 만들며, `execute`는 `ENGINE_VERSION_UNAVAILABLE`로 이연됩니다(`create-customer-review.ts:40`). 빈 준비서의 syntheticDependency:false는 합성값을 복사하지 않았다는 뜻입니다. 별도 lineage 시험에서는 고객 공간의 합성 의존을 유지하고 demo 내부 input을 거부하며 public 공동 input과 감사 관계를 구분했습니다. 영속 복제·실제 고객 자료 교체·승격 전체 흐름 PASS로 주장하지 않습니다.

V2 단독 작업환경에는 `.agents` 디렉터리가 없었습니다. AGENTS.md와 현재 delivery scope, 원래 TC/EE acceptance-task-map, 기존 감사 remaining을 대조했습니다. 추가적인 운영 권한은 요청하지 않았습니다.

실행 반환 stdout 텍스트는 `.data/evidence-acceptance-v1-v2/v2/owning-test-tool-stdout.log`에 보존했습니다. JSON은 해당 로그 hash, 실제 공개 source hash, owning/support hash와 Node 22.20.0·pnpm 10.29.2·Vitest 5.0.2·PGlite 0.5.8을 연결합니다. 로그는 functions 반환 텍스트 보존이며 원래 PTY 바이트 캡처라고 주장하지 않습니다.
