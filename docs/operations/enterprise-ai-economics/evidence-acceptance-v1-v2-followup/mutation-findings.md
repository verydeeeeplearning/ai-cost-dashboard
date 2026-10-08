# Windows mutation 전체 oracle 독립 검증

EE-MODEL-11과 EE-SYS-05는 **FAIL**입니다. 현재 canonical E02 source 권리를 회수한 뒤에도 의사결정·평가의 성공 재전송을 허용하는 6개 반례를 확인했습니다. C08은 로컬 멱등·본문/개정 충돌 검증을 통과했지만 native 동시 저장과 네트워크 응답 유실 재시도는 실행하지 않아 **PARTIAL**입니다. 제품·공통 context/UoW/current access/SQL·원장은 변경하지 않았습니다.

| 기준 | 원문 oracle | 결과 |
| --- | --- | --- |
| C08 | 저장 동시 충돌·중복 제출·네트워크 재시도의 결과가 멱등이다 | PARTIAL |
| EE-MODEL-11 | 개정 충돌·재전송에서 중복 결정·평가·승인이 생기지 않고 권한을 다시 검사합니다. | FAIL |
| EE-SYS-05 | 동일 멱등 키 재시도는 중복 저장을 만들지 않으며 다른 본문·권한 회수를 검사합니다. | FAIL |

신규 owning 시험은 49개 중 43개 PASS, 6개 FAIL이며, exit code는 1입니다. 14개 명령 유형에서 정상 응답, 같은 key의 중복 재전송 2회, 다른 본문의 같은 key 충돌, 적용 가능한 기대 개정 충돌, 현재 역할과 membership 회수를 비교했습니다. 역할 회수는403, membership 삭제는404이며 업무행·감사는 불변입니다. 반복 성공에서는 업무행·감사·멱등 응답 행 전체의 전후 hash가 같습니다. 승인·예산도 이 matrix에 포함하며 합성 계획 기록으로 유지합니다.

원천 회수 시험은 allowed 상태의 정상 응답을 먼저 확인합니다. 실제 typed DB의 source → capture → 고정 rights → evidence → applicability → 실제 service revision을 대사한 뒤, 현재 rights head만 새 CAS 개정으로 변경합니다. read/process/internal_report가 모두 denied인 현재 head를 다시 조회해 회수 적용을 확인합니다. 과거 admin actor·고정 자료는 유지하고 membership 변경 없이 같은 key 재전송과 새 key 요청을 비교합니다.

| 명령 | 최초 / 회수 후 replay / 새 key | 회수 후 업무행·감사 | 결과 |
| --- | --- | --- |
| decision.create | 201 / 201 / 201 | 추가됨 | FAIL |
| decision.revise | 201 / 201 / 409 | 불변 | FAIL |
| decision.preview | 200 / 200 / 200 | 불변 | FAIL |
| decision.freeze | 201 / 201 / 201 | 추가됨 | FAIL |
| decision.record | 201 / 201 / 409 | 불변 | FAIL |
| review.export | 201 / 403 / 403 | 불변 | PASS |
| portfolio.decision | 201 / 201 / 409 | 불변 | FAIL |

decision.create는 회수 전 cases3/revisions3/alternatives6/audits8에서 새 key 요청 후4/4/8/9가 됩니다. decision.freeze는 evaluations3/audits8에서4/9가 됩니다. create/revise/preview/freeze 응답에서 합성 금액 canary913725를 확인했습니다. record와 portfolio.decision은 새 key에서409이며 행은 보존하지만 성공 key replay201이므로 현재 권리 재검사 oracle는 실패합니다. 동일 canonical 근거의 review.export는 replay와 새 key 모두403이며 receipt1/artifact1/audits8을 유지합니다.

이 실패는 순차 권리 회수 반례입니다. 알려진 native PostgreSQL repeatable-read 출력권리 경합과 구분하며 이번 시험에서는 그 경합을 반복하거나 수리하지 않았습니다. 실패 영향은 실제 canonical 근거가 있는 위6개 명령으로 한정합니다. 소스가 없는 unsupported metadata나 임의의 고객 효과에 일반화하지 않습니다. 관련 기준 EE-DATA-10·EE-SYS-11·EE-SYS-04·EE-MODEL-12의 최종 판정은 통합 소유자가 대사합니다.

실제 exported typed factory의 반환 등록 72개를 inventory했습니다. 14개 가족의 기존 HTTP 회귀와 신규 matrix를 함께 연결했으며 stateless preview/export에는 저장 결과1개 oracle를 적용하지 않습니다. 서버 writer flag의 실제 운영값은 조회하지 않았습니다. 시험에서는 명시적 demo capabilities를 주입하고 고객 원문·TCA 고객 저장·비활성 writer422/0rows 반례를 별도로 검증합니다.

| 현재 가족 / mutation 등록 수 | 확인한 oracle 묶음 | 남은 차이 |
| --- | --- | --- |
| enterprise-decisions-api.ts / 5 | 신규 5개 route 정상·동일key·본문충돌·role·membership + 개정/고정/결정 head 반례; 원천회수 5개 FAIL | canonical source rights 회수 차단; native 첫 저장·CAS 경합 |
| enterprise-evidence-api.ts / 5 | 신규 5개 route 정상·동일key·본문충돌·role·membership; state/rights head409; 기존 감사500/422 rollback·customer/writer차단 | sourceId가 있는 원천 정정 분기의 전체 HTTP matrix; native 첫 저장·CAS 경합 |
| enterprise-investment-comparisons-api.ts / 3 | 저장하지 않는 3개 비교 preview의 정상·범위·권한 반례를 기존 회귀에 연결 | 저장 oracle N/A; 각 preview의 membership 회수 후 동일 요청 독립 대조 |
| enterprise-investment-plans-api.ts / 4 | 소비·자본 가정 정상/정정, capital 동일key·role, 계약422 원자 rollback | 4개 route 각각의 다른body/samekey·membership 및 source rights 재전송 matrix |
| enterprise-investments-api.ts / 22 | 신규 조합결정/승인/예산: 정상·같은key·다른body·role·membership; 승인/예산 head 반례. 기존 자원/계약/원천/배부/사용/조합/예약분할/기준선 회귀. 조합결정 원천회수 replay FAIL | canonical source가 있는 승인·예산 양성 fixture의 rights 회수; 22개 route별 다른body/membership 전체 matrix; native 경합 |
| enterprise-observations-api.ts / 10 | measurement/revenue CSV 검증·확정/정정/replay, Economic1 replay/process 회수, membership, 실제 감사 SQL rollback | 10개 route별 다른body/samekey 및 membership/role matrix; rejected 검증 분기의 성공 replay rights 재검사 |
| enterprise-operations-api.ts / 7 | 모델·수요·재투입/사건 정상, 같은generation409, replay/role/process회수, 감사 append 뒤 rollback, 중복 재투입 원자 반례 | 7개 route별 다른body/samekey 및 membership matrix; native 동시 예약 경합 |
| enterprise-review-exports-api.ts / 1 | 신규 정상/동일key·다른body·지문충돌·role·membership·source rights403; 기존 다른key 같은logicalCommand 결과1 + renderer/감사 rollback | native RR output-rights race(별도 소유·재시험 없음) |
| enterprise-review-shares-api.ts / 2 | 정상 등록/취소·동일key와 다른key 같은logicalCommand 결과1, role/source회수, 감사 SQL 실패 원자 rollback | membership·동일key 다른body 별도 matrix |
| enterprise-service-outcomes-api.ts / 1 | 정의·요건 정상/같은key·role회수·서비스head 및 실제 감사 SQL rollback | 같은key 다른body·membership/두kind별 전체 matrix |
| enterprise-services-api.ts / 2 | 업무 생성/개정/고정조회, 동일key결과1·role회수 및 server metadata 거부 | revise 개별replay·같은key 다른body·membership·audit rollback matrix |
| enterprise-tca-api.ts / 3 | 고정 평가 동일key결과1·다른body409·stale지문409, process/철회 replay차단·감사 rollback·제한 출력 | freeze membership 회수; native 고정 동시 제출; stateless preview/export 저장 N/A |
| enterprise-tca-ledgers-api.ts / 2 | typed 원장/경계/행/감사 replay, 정정/CAS, process회수 replay, 감사 rollback, customer422/0rows 및 고정 공개단가 원천 회수 | 2개 route별 같은key 다른body·membership 전체 matrix; native CAS 경합 |
| enterprise-workload-mapping-api.ts / 5 | 등록/고정binding/정책 정상·반복·stale correction·role/process/보고권리회수 replay·감사 rollback·기본writer차단 | 5개 route별 같은key 다른body·membership 전체 matrix; native CAS 경합 |

기존24개 파일의 실제 결과는 172 PASS / 0 FAIL / 총172개입니다. 별도로 root 신규 security가 9개 포함됐으며 8 PASS / 1 FAIL입니다. root security owning 최종 검증과 구분합니다.

정확한 파일별 시험 이름·결과·criterion 상태·HTTP 상태·atomic counts·전후 hash·계보 ID/hash는 [mutation-findings.json](mutation-findings.json)에 있습니다. 전체 원문 행과 응답은 전용 worktree의 .data/evidence-mutation-full-oracle/logs/pre-fix-6ce5a8d/mutation-findings-raw.json에 보존했으며 SHA-256은 ee0d75ee2f2531b126cb43795f6adaddfd7007b05d1c17637df6f8ab7a0bae70입니다. 성공/실패의 원문 기대값을 변경하거나 실패 시험을 skip하지 않았습니다.

실행 명령은 .data/evidence-mutation-full-oracle/logs/owning-command.json과 .data/evidence-mutation-full-oracle/logs/existing-regression-command.json에 배열 형태로 보존했습니다. 신규 시험 명령은 pnpm test --project db test/integration/http/enterprise/evidence-mutation-full-oracle.test.ts --maxWorkers 1 --reporter verbose --reporter json --outputFile.json .data/evidence-mutation-full-oracle/logs/owning-result.json입니다. 전체 readonly 회귀는 전용 .data Vitest 설정으로 기존 createTestDatabase만 디스크 PGlite에 연결하고 pnpm exec vitest run --config .data/evidence-mutation-full-oracle/regression.config.mts --project db [기록된25파일] --maxWorkers 2 --reporter json --outputFile .data\evidence-mutation-full-oracle\logs\existing-regression.json로 실행했습니다. owning-final.log와 existing-regression.log가 실제 로그입니다.

두 소유TS의 scoped ESLint는 경고·오류0으로 통과했습니다. 최종 Markdown·JSON까지 Prettier를 검사하며 전체 typecheck·architecture는 root 담당입니다. DB는 전용 worktree .data 안의 정상 migration된 격리 PGlite만 사용합니다. actor·입력은 합성이며 실제 고객 연결이나 실현 성과 증거가 아닙니다. CUSTOMER-01~05는 보류 상태입니다.
