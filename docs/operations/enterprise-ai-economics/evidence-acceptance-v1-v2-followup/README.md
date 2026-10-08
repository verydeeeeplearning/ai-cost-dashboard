# V1/V2 원문 oracle 후속 독립검증

**38개 기준: PASS 1 / PARTIAL 27 / FAIL 8 / UNRUN 2.** C07은 현재05 범위 PASS입니다. 전체180 완료를 선언하지 않습니다. 전체 원문 oracle·이전 판정·새 증거·남은 차이는 [acceptance-findings.json](acceptance-findings.json)에 있습니다.

기준선4100210과 이전 검증6ce5a8d에 owner 수리8b692ba를 적용한 실제 검증 HEAD는 **b40be4c1063eae21d8d5757efe581bec4d72489e**입니다. 최신 통합e42bef3 전체 트리를 검증했다고 주장하지 않습니다. owner3제품파일/3충돌파일 blob과 이전42파일은 [동일성 증거](evidence/owner-fix-binding.json)로 보존했습니다.

## 수리 확인과 남은 반례

동일 native PostgreSQL16.14의 A snapshot→B 회수commit→A full출력 확정 반례는 닫혔습니다. B단일commit 뒤 writer callback2번째에서FORBIDDEN,receipt/artifact/audit/성공key는1/1/1/1 그대로,고정run/hash/bytes도 불변이며 replay/create/download403입니다. [native proof](evidence/native-postfix/independent-postfix-findings.json)와 [새 시험](../../../../test/integration/db/enterprise/evidence-rights-guard-postfix.test.ts)을 보십시오.

기존 시험은 수정하지 않았습니다. 재시도마다 B를 다시commit하는 원래callback은 최대retry후40001로 종료합니다. 원래 무권리full출력commit과 다른 결과이며 [원본 diagnostic](evidence/native-postfix/unchanged-original-results.json)을 PASS로 세지 않았습니다. 새 시험도 같은 zero-new-business-row oracle를 사용합니다. native HTTP reservation 경합은 **독립UNRUN**이며 owner7시퀀스와 구분합니다.

별도 source rights 회수 뒤 결정 create/revise/preview/freeze/record 및 portfolio decision의 성공 replay201/200이 남았습니다. 일부913725 canary가 노출되고 새 create/freeze는 업무·감사행도 증가합니다. 수리 적용 후 같은7개를 다시 실행해 review.export1PASS/나머지6FAIL을 확인했습니다. [postfix 결과](mutation-postfix-findings.json)와 [raw response/행/hash](evidence/mutation-postfix/mutation-findings-raw.json)에 정확한 delta가 있습니다. fresh revise/record/portfolio409는 권리거절403/404가 아니며 replay는201입니다.

이 원인은 EE-MODEL-11/12,EE-DATA-10,EE-SYS-04/05/11의 FAIL을 공유합니다. 기준6개가 서로 다른6개 원인은 아닙니다. source-use 변환이 canonical evidence/applicability/source control을 현재권리 검사에 연결하지 못합니다. [mutation report](mutation-findings.md)는14종 시험과72 route inventory의 공백을 보존합니다.

[P04/P05 provider report](provider-findings.md)는 서로 다른 지원 포함 범위에도 fullTca=true가 되는 gate와 calculator stand-in만으로 quote를 저장하는 반례를 기록합니다. 실제 ranking UI나 actual calculator/customer 원문을 관측했다고 주장하지 않습니다.

## 실행 결과

| 실행 | 기준선 | 결과 |
| --- | --- | --- |
| mutation49 | 6ce5a8d | 43PASS/6FAIL |
| source 회수7 subset | b40be4c | 1PASS/6FAIL;42 selection제외 |
| provider8 | 6ce5a8d | 6PASS/2FAIL |
| public s/raw첨부/import/mapping/FK10 | b40be4c | 10PASS |
| 실제 Next/Chromium public s3 | 6ce5a8d | 3PASS |
| 동일 native PG 반례 새 owning1 | b40be4c | 1PASS |
| 기존 mutation 관련24파일 | 6ce5a8d | 172PASS |
| 기존 public reference3파일 | 6ce5a8d | 75PASS |
| 기존 evidence repository1파일 | 6ce5a8d | 10PASS |

24파일 회귀 raw명령은 새 security9도 포함해181개 중180PASS/fixture42P01오류1개였습니다. 기존24파일172PASS를 [정확히 분리](evidence/related-regressions/historical-filtered.json)했고 security fixture table/generated-column 오류를 수정한 최종10개는 모두PASS입니다. browser releaseId/route-announcer 및 raw route helper 타입 오류도 fixture수정으로 해소했습니다.

전체typecheck·신규9TS ESLint·arch1544modules7778deps·db:check141tables/no-drift 모두PASS입니다. 없는 enterprise-common-schema.test.ts는 통과로 세지 않았습니다. raw bytes는 [artifact-manifest.json](artifact-manifest.json)의 길이/SHA256/Git blob에 대사합니다. TS/작성한report만 서식 검사합니다.

## 자료 경계와 통합 요청

공개 workbook/GPU price 번들은 실제 고정자료 그대로입니다. 제품 HTTP/UoW/Drizzle/diskPGlite/Next/Chromium/nativePG는 실제이며 org/actor/raw canary/사용량/support/customer형 입력은 합성입니다. 실제Clerk/customer API/원문/credentials/운영DB/외부발송/모델호출은 없습니다. CUSTOMER-01~05 보류로 합성 반례를 면제하지 않았습니다.

현재 source 권리/state와 성공 replay/새 평가의 연결, provider support/quote gating 및 독립상품/가격/평가적용/manifest 계약이 필요합니다. raw retention expiry와 parser/mapping manifest 연결은 통합owner 소유이며 verifier는 구현하지 않았습니다. 공식원장을 별도 갱신하지 않았습니다.

공통owner에게 raw byte 보존을 위한 .prettierignore 한 줄 patch를 요청합니다:

```gitignore
docs/operations/enterprise-ai-economics/evidence-acceptance-v1-v2-followup/evidence/
```

own3181 Next와 own5549 exact PG container를 종료하고 합성DB/evidence를 보존했습니다. 다른 worker의 프로세스/DB/환경은 건드리지 않았습니다.
