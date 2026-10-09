# 제공상품 leaf 구현·검증 인계

P02·P03·P06의 담당 leaf를 구현했습니다. 최종 단일 worker node 시험은 **4파일 29개 PASS**, typecheck·변경 TS ESLint(경고 0)·architecture 검사도 PASS입니다. 제품 전체 수용 상태는 **PARTIAL_PASS**로 유지합니다. 공통 target·SQL·UoW·감사·화면·기존 승인/실행 연결은 아직 통합되지 않았습니다.

전용 branch는 `codex/windows-provider-offering-leaf`, 기준 HEAD는 `e0ff115e52c336674f493d320630ca99289d4f30`입니다. 부모 경계 문서의 기준은 `44364cbb`입니다. 이 작업은 새 leaf·자기 시험·이 인계 폴더만 추가했습니다. 기존 evidence/decision API와 공통 파일, 원본 Dashboard는 수정하지 않았습니다.

원문 기준은 [original-criteria.json](original-criteria.json)에 보존했습니다. 원본 criteria-180.csv SHA-256은 `99de157a30d329f574c4e8bee584d0d4178c3a55a4f594bd1257db167728d699`입니다. 기준별 새 판정은 [criteria.csv](criteria.csv)에 있으며, 공식 진행기록과 원문 CSV를 갱신하지 않았습니다.

| 기준 | 담당 leaf에서 확인한 결과 | leaf | 제품 전체 |
| --- | --- | --- | --- |
| P02 | 공개 평가와 기술 측정의 별도 channel head·CAS·개정 저장. 한 채널 변경 후 다른 채널의 ID와 상태 유지 | PASS (memory) | PARTIAL_PASS, 통합 SQL·GET/POST·UI UNRUN |
| P03 | 누락/미평가 score·grade·rank=null, status=unknown. 임의 0점·최하 등급 입력 거부. 가격이나 기술 측정으로 공개 평가를 승격하지 않음 | PASS (domain/memory) | PARTIAL_PASS, 실제 제공상품·승인 화면 UNRUN |
| P06 | 후속 가격·평가 뒤 과거 고정 가격·금액·manifest/payload hash·approvalTarget 보존. 새 입력만 새 평가·현재 처리 권리를 고정 | PASS (memory/query mock) | PARTIAL_PASS, 기존 실행·승인 target 채택 UNRUN |

공급자·지역·SKU·GPU·지원 범위를 제공상품 개정으로 저장합니다. 가격은 별도 개정이며 공개 고정가격/검토 계약/가정을 구별합니다. 공개 가격은 public official_price, 검토 계약은 조직 commercial_contract·exact·executed_customer_contract만 받습니다. 가정을 검토 계약으로 올리지 않습니다.

고정 입력은 offering/price/선택한 두 평가 개정 ID·hash와 E02 source/capture/captureRights/processingRights/evidence/applicability ID·hash를 저장합니다. 선택한 unknown 평가도 개정 자체는 고정하고 존재하지 않는 근거를 만들지 않습니다. 단가×수량 subtotal은 Decimal로 계산하며 전체 TCA 금액으로 표시하지 않습니다. `approval_input`은 불변 승인 입력과 target DTO를 만드는 용도이며 실제 승인 행위를 실행하지 않습니다.

새 권리 개정 후 과거 읽기는 고정된 처리 권리와 사슬을 대사하면서 현재 read 권리를 재확인합니다. 철회된 자료는 허용된 과거 읽기에 남아도 새 처리에는 쓸 수 없습니다. 접근 제한·현재 권리 회수는 과거 읽기/새 고정 입력/완료된 HTTP 재시도를 차단합니다. 완료된 create 재시도도 현재 자격을 다시 확인합니다. 조회는 응답 직전 새 read snapshot에서 자격과 권리를 다시 확인합니다.

저장소는 엄격 parser·payload SHA-256·조직/모드/개정 metadata와 가격/평가/고정 입력의 relational 열을 대사합니다. readonly 어댑터는 쓰기를 보내지 않고 head 읽기에 FOR UPDATE를 쓰지 않습니다. CAS 실패 후 개정 삽입도 하지 않습니다. audit callback 오류의 rollback은 **memory UoW** 시험으로 확인했으며 실제 PostgreSQL rollback은 이번 범위에서 실행하지 않았습니다.

| 검증 | 결과와 범위 |
| --- | --- |
| 신규 leaf Vitest | 5 domain + 13 application + 4 HTTP + 7 persistence = 29/29 PASS, node·단일 worker |
| Typecheck | 전체 tsc --noEmit PASS |
| ESLint | 신규 TS 14파일, errors 0 / warnings 0 |
| Prettier | 신규 TS formatting PASS |
| Architecture | PASS, 1607 modules / 8201 dependencies |
| TDD | 초기 module 미구현 RED, 이후 unknown 선택 고정 입력 1 FAIL/11 PASS 재현, 수정 후 최종 GREEN |
| Graft | 기존 cache STALE 확인. 재생성하지 않고 정확한 파일 읽기와 실제 architecture 검사 사용 |
| 실제 DB / migration / db:check | UNRUN. 번호 없는 SQL 제안만 작성 |
| Next build / TCP / 브라우저 / 기존 승인·실행 전체 경로 | UNRUN. UI 우선 실행 조율 조건 유지 |
| 실제 고객 연동·외부 발송·모델 호출·운영 DB | 수행하지 않음 |

실제 구현 코드는 실행했지만 application access/E02 포트와 HTTP auth/idempotency는 명시적 **memory mock**입니다. repository 시험도 실제 SQL 생성·parser를 실행하는 **query mock**이며 DB 실행 증거로 바꾸지 않습니다. fixture는 syntheticDependency=true입니다. 공통 enum에 아직 없는 provider_offering target은 시험 fixture에서만 명시적인 future-target mock으로 씁니다. 실제 공개 고정자료 파일은 변경·대체·가상화하지 않았으며 새 provider target을 통한 실제 공개가격 import는 통합 후 검증 대상입니다.

인계할 정확한 GET/POST/DTO·공통 port·audit 계약은 [integration-contract.md](integration-contract.md), 적용 전 필요한 공통 변경과 oracle은 [integration-patch.md](integration-patch.md)에 있습니다. [provider-offerings.sql](provider-offerings.sql)은 **번호 없는 제안**이며 실제 SQL parser/DB에서 실행하지 않았습니다. 통합 담당이 공통 E02 target/current-rights SQL guard, migration 번호·metadata, UoW/composition/backup/Next wrapper를 연결한 뒤 실제 SQL 시험을 해야 합니다. 기존 결정/원장/승인이 고정 target을 소비하기 전에는 P06 전체를 PASS로 올릴 수 없습니다.

[artifacts/manifest.json](artifacts/manifest.json)은 보존한 원시 시험·정적 검사 로그와 개별 assertion JSON의 SHA-256·크기입니다. 최종 assertion 상세는 [artifacts/vitest-final.json](artifacts/vitest-final.json)에 있습니다. 이전 evidence 검증 기록과 실패 증거는 그대로 유지했습니다.
