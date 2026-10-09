# 고정 경제 사건의 실제 청구 저장·조회

기반 HEAD `0bcdc1764d2941795ca2c824b2e3914cf2baf599` 위 공통 통합입니다. 원래 T10/EE-CALC-02 oracle와 수용표·문턱을 변경하지 않았고 전체 기준을 승격하지 않습니다.

새 `BillingLedgerMaterialization` v2는 각 행의 `economicEventIdentity`를 고정합니다. 고정 UUID는 선택한 원가 행 ID/hash·조직/mode·기간/timezone·성분에 대사합니다. 명시 alias는 org/mode/service/provider/account/기간/성분의 정규 hash UUID이고 금액·원문 유사성·import/mapping/정정 ID를 식별에 쓰지 않습니다. v1의 원문/UUID는 조회와 복원에서 보존합니다. 신규 원장 채택과 신규 TC 처리만 v1 alias를 해석해 중복을 거부합니다.

정식 append-only0050은 v2 identity·binding/document hash·UUID와 고정 원가 행 출력을 재계산하고, v1 행을 새 원장에 재사용하는 SQL에서도 사건 중복을 거부합니다. 0047 등 적용된 SQL과 공개 engine artifact는 변경하지 않았습니다. 원래 v1 ledger restore는 기존 UUID를 유지합니다. 새 원장은 고정 청구 행을 참조하여 포함 GPU 설명을 함께 저장할 수 있으며 설명은 부모의 사건 ID와 `not_applicable` 금액 상태를 사용합니다. 직접 store 경유 SQL 우회·자기일치 위조·멱등·정정·현재 read/process 회수·rollback·암호화 strict 복원을 검증합니다.

실제 formal memory PGlite/UoW/등록 감사/멱등/HTTP/native Input7·Result3/CSV를 사용했고 고객·금액·원문은 합성 demo입니다. 선택한 청구 기여액은30USD이고 설명을 추가해도 native partial sum은30USD, 계획25+청구30인55USD가 아닙니다. 비어 있는 다른 TCA 분류는 `LEDGER_INPUTS_MISSING` unknown으로 유지합니다. 이를 완전 TCA·절감·지급·ROI로 승격하지 않습니다.

검증: owning17시험 최종PASS. 선행 관련6파일54시험 실행은53PASS/1FAIL(Drizzle SQL wrapper의 바깥 message를 잘못 검사한 새 시험)이며, SQL cause code23514와 정확한 duplicate 메시지를 요구하도록 교정한 뒤 owning17 전체를 재실행했습니다. 서로 다른 검증54개는 모두통과했고 이전 exit1 로그를 보존합니다. 타입/scoped ESLint warning0/architecture1757modules9303deps/db:check162tables는PASS입니다. raw log의 정확한 byte/hash/exit는 proof-manifest.json에 기록합니다. 전체suite/build/브라우저/독립PG두연결은 이번 검증에 포함하지 않습니다.

## 남은 원래 EE-CALC-02 source 연결

현재 실제 billing fixture의 고정 계획은 manual_assumption입니다. 실제 엔진 projection은 `project-legacy-plan-cost-lines.ts`와 `legacy-plan-ledger-commands.ts`의 project 경계로 저장되지만 billing-production/scope-mapping reader는 service 경계만 받습니다. 따라서 이 두 범위에 고정 workload binding/분할 policy를 연결하고 strict 원문·현재 source 접근/과거 보존을 확인하는 source bridge가 남았습니다. engine_projection 라벨 변경·추측 UUID·mock projection으로 대체하지 않습니다. 원래 전체 criterion은PARTIAL_PASS를 유지합니다.

UI frozen4702 runtime와 사용자 output/은 보존했습니다. 운영/실고객/신규인증/외부발송/유료호출/main push·merge·배포는 실행하지 않았습니다.
