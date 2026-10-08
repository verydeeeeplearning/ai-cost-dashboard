# E02 근거·V1/V2 독립 검증 결과

기준선 `4100210013e64103328e4c6eef8b3bf8d2f8f419`에서 별도 worktree `enterprise-evidence-acceptance`와 branch `codex/windows-enterprise-evidence-acceptance`를 사용했습니다. SQL 수리 `50daa1a871733cba2311af31a24851c1ac048bda`가 기준선에 포함됨을 확인했습니다. 제품·공통 계약·schema·SQL·공식 진행 기록은 변경하지 않았습니다.

38개 원문 기준의 판정은 **PASS0 / PARTIAL33 / FAIL1 / UNRUN4**입니다. 좁은 통과 사례를 전체 기준 PASS로 올리지 않았습니다. [전체 기준·oracle·actual/mock 결과](acceptance-findings.json), [V1 상세](evidence-v1-findings.json), [V2 상세](evidence-v2-findings.md)를 함께 확인합니다. 전체180개 완료 또는 실제 고객 인수 완료를 선언하지 않습니다.

확인된 제품 반례는 **EE-DATA-10**입니다. 정식 PostgreSQL16.14의 A write snapshot이 열린 뒤 B가 internal_report 이용권 회수를 commit했지만 A의 기존 tx가 full receipt·artifact·export audit를 추가 저장했습니다. 후속 fresh read는 FORBIDDEN이며 과거 고정 자료는 불변입니다. [native 경합의 실제 PID·전후 저장 수](evidence-pg-findings.json)와 [통합 소유 패치 경계 제안](evidence-pg-findings.md)에 재현 범위와 미실행을 기록했습니다. native TCP HTTP 및 route idempotency reservation 내부 경합까지 확인한 것은 아닙니다.

| 검증                                          | 결과                                                                            |
| --------------------------------------------- | ------------------------------------------------------------------------------- |
| V2 신규 실제 DB/data owning                   | 27/27 PASS, 82.71초                                                             |
| 기존 출력·공유·UoW·측정·근거·재전송 관련 회귀 | 6파일32/32 PASS, 91.18초                                                        |
| SQL 수리 기존 실제 disk PGlite 교차           | 13/13 PASS, STRICT7·CONTROL5·PUBLIC1, 70.37초                                   |
| V1 Chromium/실제 TCP HTTP·CSV·PDF             | 6개 범위 사례 통과: 전체 실행5PASS+초기화 대기1FAIL 뒤 해당 사례 수정 실행1PASS |
| native PostgreSQL 권리 회수 수용 반례         | 1FAIL, 64.62초; RED 보존                                                        |
| 전체 typecheck / 새TS6파일 ESLint             | PASS / PASS, warning0                                                           |
| architecture                                  | PASS, 1544modules·7777dependencies                                              |

브라우저의 전체 실행과 수정한 계획 사례의 실행을 합쳐 기록했습니다. 마지막 단일 전체 실행6/6이라고 바꾸지 않았습니다. 서버 결과 정의 API는 editor403·admin201이며 원문 확정은 editor403입니다. 이것은 별도 브라우저 시연 측정 계획의 권한 계약과 같습니다라는 주장이 아닙니다. 실제 계획은 저장·reload를 확인했지만 서버 현재 역할과의 연결이 없어 UX10은 PARTIAL입니다. 첫 계획 실행의 초기화 대기와 잘못된 API 범위 가정은 제품 결함으로 승격하지 않았습니다.

실제 공개 고정154행에서 64선택·90제외와 가격 catalog를 읽었습니다. 공개 자료는 합성으로 대체하지 않았습니다. 원문 수집 응답이 보존되지 않은 공개 추출 자료의 rawBytesHash=null과 권리 미확인을 그대로 유지했습니다. 현실적 customer 형태의 측정·청구·품질·서비스 입력, 사용자·역할, currentActor/Bearer는 합성입니다. PGlite·native PostgreSQL·HTTP·Chromium·PDF renderer·parser/repository/TCA adapter는 실제 로컬 구현을 사용했습니다. V2의 source unavailable은 명시적인 mock port 오류입니다. CUSTOMER-01~05는 보류이며 실제 고객 연결·실현 효과 증거가 없습니다.

PDF는 실제 renderer의 바이트 hash와 PyMuPDF 추출 텍스트를 검사했습니다. [전체 PDF 양성 대조](evidence/browser/full-positive.pdf)와 [제한 PDF](evidence/browser/restricted.pdf), [제한 CSV](evidence/browser/restricted.csv), [권리 회수 화면](evidence/browser/02-rights-revoked.png), [시연 계획 저장 화면](evidence/browser/05-editor-plan.png), [12개 역할×이용권 HTTP 결과](evidence/browser/03-role-rights-matrix.json)를 보존했습니다. 금액 canary는 합성 PF-Q4 값입니다. 원문 직접 HTTP 양성 대조, 기존 공개 s URL 및 첨부 전체를 검사했다는 주장은 하지 않습니다.

전용 포트3181 서버를 정상 종료했고 전용 native PostgreSQL container `2390c82a573e`만 종료했습니다. DB 파일은 본 worktree의 .data에 보존했으며 다른 프로세스·DB·환경 파일·원본 저장소는 변경하지 않았습니다. 외부 발송, 운영 DB, 실제 모델/API 호출, push/merge/배포를 하지 않았습니다.

남은 통합 의존성은 현재 권리와 출력 저장의 직렬화 수리, 네 가지 자료 가용 상태 화면, provider/region/SKU 가격·운영 조건 개정, 전체 parser→mapping→rights→report 사슬, raw retention expiry, customer clone 저장 실행, 모든 공개/첨부 경로와 계정·프로젝트 전환 행렬입니다. raw 보존 만료와 권리 만료를 같은 시험으로 취급하지 않았습니다.

아래 표의 PARTIAL은 기록한 범위만 통과했음을 뜻합니다. 미완료 내용과 original oracle은 JSON에 있습니다.

| 기준        | 판정    | 이번 증거 범위                                                                                                                                            |
| ----------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C04         | PARTIAL | 출력 download에서 타 조직의 실제 ID와 없는 ID가 모두 404·같은 code이며 민감 값이 없다.                                                                    |
| C07         | PARTIAL | 제한 CSV·실제 PDF 추출 텍스트·화면·브라우저 저장에 금액 canary가 없고 비인증 공유·download는 401이다. 전체 PDF 금액 양성 대조군을 확인했다.               |
| C08         | PARTIAL | 같은 키 및 같은 logicalCommand의 다른 키가 같은 receipt를 반환한다. 다른 본문과 기대 fingerprint는 409이며 업무 출력은 1개다.                             |
| C09         | PARTIAL | 5 MiB+1 원문 입력은 422이며 확정 업무 행은 늘지 않는다. 실패 재전송 응답 metadata만 1개 저장된다.                                                         |
| UX10        | PARTIAL | 별도 시연 측정 계획의 브라우저 저장·reload와 보호 서버 결과 정의/editor·admin 및 원문 확정 제한을 구분한다.                                               |
| UX13        | PARTIAL | 지연된 보고 요청의 화면을 떠난 뒤 이전 응답이 새 화면에 적용되지 않는다.                                                                                  |
| EE-MODEL-04 | PARTIAL | demo/customer 출력 ID 교차 읽기와 타 조직 존재 은폐 및 기존 실제 근거 사슬 DB 회귀를 확인했다.                                                            |
| EE-MODEL-11 | PARTIAL | 고정 출력 재전송·본문 충돌·권리 회수는 새 저장 없이 처리되고 관련 결정·측정 회귀를 확인했다.                                                              |
| EE-MODEL-12 | PARTIAL | 성공한 파일은 권리 회수 뒤 원래 hash·바이트를 유지하며 새 HTTP 조회·download·replay가 403이다. 교차 근거 정정·철회 회귀도 실행했다.                       |
| EE-DATA-09  | PARTIAL | 타 조직 출력의 실제/없는 ID가 같은 404이며 응답에 민감 canary가 없다.                                                                                     |
| EE-DATA-10  | FAIL    | native PostgreSQL의 A repeatable-read write snapshot이 먼저 열린 뒤 B internal_report 회수 commit 이후 A가 full receipt·artifact·export audit를 저장한다. |
| EE-SYS-03   | PARTIAL | 타 조직 HTTP 존재 은폐와 실제 근거 사슬의 DB 저장·참조 회귀를 확인했다.                                                                                   |
| EE-SYS-04   | PARTIAL | 현재 출력 HTTP·private/no-store·CSV·실제 PDF·화면·브라우저 저장·재전송과 비인증 share 경로의 canary 검사를 했다.                                          |
| EE-SYS-05   | PARTIAL | 동일 키 재시도 및 logicalCommand 재시도는 출력 1개다. 본문 변경 409·회수 후 replay 403이며 기존 저장은 유지한다.                                          |
| EE-SYS-07   | UNRUN   | 이 세션에서 가격 contract action과 commercial_contract action의 교차 권한·저장 행렬은 실행하지 않았다.                                                    |
| EE-SYS-11   | PARTIAL | 권리 회수 후 이미 생성된 출력의 실제 HTTP GET·download·replay와 재조회 UI cache는 403이며 내용이 제거된다.                                                |
| EE-SYS-13   | PARTIAL | 고정 receipt/파일은 권리 복구 후 동일 hash·바이트이고 타 조직·mode·현재 권리를 검사한다. 관련 과거 결과 정의·근거 사슬 회귀를 확인했다.                   |
| A01         | UNRUN   | 실제 공개 bundle와 rights:unconfirmed 확인만 수행                                                                                                         |
| A03         | PARTIAL | 실제154행 고객Quality·providerInventory false, 고객품질/가용성 채택 거부                                                                                  |
| A05         | PARTIAL | 같은 고정 비용행 unknown/zero/not_applicable를 실제 TCA 평가에서 구분                                                                                     |
| A10         | PARTIAL | 없는 신규 고정 후보는 과거 공개 ID/내용/hash 유지; 제한/철회 뒤 DB 고정평가 불변                                                                          |
| P01         | PARTIAL | 실제 H100 3상품의 공급자/지역/product/itemId 분리                                                                                                         |
| P02         | PARTIAL | 공개 benchmark 참고와 고객 품질/가용성 채택 경계 확인                                                                                                     |
| P03         | UNRUN   | 미측정 benchmark 성공률 null과 측정된 실제0을 구분하는 인접 국소 시험                                                                                     |
| P04         | PARTIAL | 실제 공개 가격 coverage partial, 고객지원 미포함 문구와 manual_reference_only 유지                                                                        |
| P05         | PARTIAL | 실제 공개 요금은 manual_reference_only/publicationAllowed:false; 권리 unconfirmed                                                                         |
| P06         | UNRUN   | 원천 제한/철회에 대한 기존 고정평가 ID/내용/hash 보존 인접 시험                                                                                           |
| EE-DATA-01  | PARTIAL | customer mode에서 4원천 kind·estimated/measured·synthetic:true를 실제 DB 저장                                                                             |
| EE-DATA-03  | PARTIAL | 원문JSON/재직렬화 hash 구분 실제 raw 저장; 공개자료 null 시각/조회효력/parser; source/capture/rights/applicability→TCA/CSV 직접고정                       |
| EE-DATA-04  | PARTIAL | 미확인 store권리 수입 rollback, 원문실해시 검증, source 새개정 CAS 기대generation 충돌                                                                    |
| EE-DATA-05  | PARTIAL | 실제 CSV parser 정상3행/수식거부1행/명시적0/열변경차단/빈 records 보존                                                                                    |
| EE-DATA-08  | PARTIAL | 실제 TCA 같은행 3상태 및 실제 DB 질문별 missing/not_applicable/supportedZero·allowedAnalyses/blockedConclusions 구분; confidence/score 없음               |
| EE-DATA-11  | PARTIAL | 4시연 준비복제 새customer ID/새revision/빈관측/교체자료/감사 derivedFrom; demo input 거부·public input 허용·합성 lineage 유지                             |
| EE-DATA-12  | PARTIAL | 제한/철회/권리만료 후 고정평가 ID/내용/hash 불변·신규 평가 제한; 권리만료 원문은 삭제되지 않음                                                            |
| EE-SYS-10   | PARTIAL | 실제 DB 평가저장 후 강제중단 rollback, 재시도 저장1건                                                                                                     |
| EE-SYS-12   | PARTIAL | 모의 EVIDENCE_UNAVAILABLE 상태 port에서 실제 고정근거 반환; 실제 TCA 조회·무관 BusinessServices.create 지속                                               |
| EE-MODEL-08 | PARTIAL | 고정 공개가격 참고가 publicationAllowed:false·rights:unconfirmed 유지                                                                                     |
| EE-FLOW-10  | PARTIAL | 4시연 prepare복제 빈실적/교체목록·새customer ID·audit_only 관계                                                                                           |

[artifact manifest](artifact-manifest.json)는 시험/support·판정 JSON·원시 결과·고정 공개 자료·로그·PDF·화면의 실제 SHA-256을 기록합니다. 로그는 tool 반환 또는 PowerShell Tee-Object 텍스트 보존이며 원래 PTY 바이트와 동일하다고 주장하지 않습니다.
