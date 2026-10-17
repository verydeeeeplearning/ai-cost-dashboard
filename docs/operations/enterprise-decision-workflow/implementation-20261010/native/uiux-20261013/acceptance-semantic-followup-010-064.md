# UXA-010·064 새 실행 근거의 의미 대사

두 기준의 후속 판정은 **UXA-010 sufficient, UXA-064 sufficient**입니다. 원 given/when/then/verification에 대해 앞선 감사에서 남긴 직접 근거 공백을 새 완료 실행이 보완했습니다. 이는 원장 승격이나 전체 품질 완료 판정이 아닙니다. 원장과 원 감사 보고서를 변경하지 않았으며, 테스트·서버·빌드·formatter를 실행하지 않았습니다.

## 확인한 실제 실행과 소스

주근거는 이 폴더의 `verification-gaps-21-green-proof.json`, `run-b11968b4-f3a4-4875-9f4c-8994a32b82ff/regression-verification-gaps-green-result.json`, 같은 run의 `.log`와 `source-manifest.json`입니다. 편의를 위해 이하 이 폴더를 E/로 표시합니다.

실제 명령은 `pnpm exec vitest run --project db test/integration/http/enterprise/decision-evaluation-options-api.test.ts test/integration/http/enterprise/portfolio-workflow-costs.test.ts --maxWorkers=1 --reporter=verbose`입니다. 원 result는 2026-10-14 05:56:21~05:57:40 UTC, exit 0, guardStopped=false, postflightError=null입니다. 원 log는 **2파일·21PASS**이고 proof에는 FAIL 0·skip 0으로 기록돼 있습니다. workflow는 **한 파일의 5개 시험**이며 파일 5개를 실행한 것이 아닙니다.

run 시작 manifest의 실제 177개 path→SHA와 proof의 177개 sourceHashes 사전이 같고, 현재 owned 목록의 집합도 같습니다. 현재 실파일 177개를 다시 해시해 불일치 0개를 확인했습니다. proof의 sourceUnchangedDuringFocusedProof 선언만으로 판정하지 않고 이 해시 연결과 실제 종료 result/log를 대사했습니다. 원 result의 sourceUnchanged 필드는 null이므로 이를 자동 검사의 true 결과로 바꿔 읽지 않습니다. 해시 대사는 기록 시점 사이의 동일성 근거입니다.

## UXA-010 — sufficient

원 조건은 다음과 같습니다.

- given: **21개 이상·동률 createdAt·세 형식의 데이터가 있는 경우입니다.**
- when: **끝까지 다음 목록을 읽습니다.**
- then: **안정적인 순서이며 누락·중복이 없고 nextCursor=null로 끝납니다.**
- verification: **실제 격리 SQL에서 확인합니다.**

`test/integration/http/enterprise/decision-evaluation-options-api.test.ts:265`의 새 시험과 이번 원 log의 같은 시험 PASS가 직접 근거입니다. 같은 안건 개정에 legacy·workflow·supply-chain이 있고, 원 workflow와 정상 repository로 추가한 clone을 포함해 25행·동률 23행을 확인합니다. 원 workflow payload/fingerprint를 바꾸거나 API 응답에서 기대 순서를 복사하지 않습니다.

별도 실제 SQL에서 `created_at desc,id desc` 순서를 읽어 첫 20개와 다음 5개의 API 결과 전체와 비교합니다. 고유 ID 25개·세 형식·각 DB header/payload 지문과 고정 개정·마지막 nextCursor=null도 직접 assert합니다. 이것이 이전 단일 형식 25건과 세 형식 3건을 별개로 합친 추론의 공백을 해소합니다.

실제 Drizzle logger는 같은 DB의 evaluation SELECT와 repeatable read read only 양성을 관찰하고 변경 SQL 0개를 요구합니다. 원 평가/대안의 SHA와 business table 원문·hash 전후 비교도 유지합니다. 기존 현재 권리 회수와 잘못된 query·미지원 형식 거절 시험 역시 이번 같은 파일에서 통과했습니다. 따라서 빈 query 관찰을 무쓰기 양성으로 해석하지 않습니다.

앞선 root client spy RED는 `E/run-5c56f1e8-8090-4945-b616-c7c37a5aeaef/regression-verification-gaps.log`로 보존합니다. 같은 실제 DB의 transaction client를 관찰하는 logger로 최소 수리한 뒤 이번 해당 시험이 통과했습니다. RED를 제품의 페이지 누락 실패나 과거 성공으로 바꾸지 않습니다.

**mixed 브라우저까지 요구하지 않습니다.** 원 verification은 실제 격리 SQL입니다. 기존 실제 Next J02(`E/run-a195862a-7b08-4e16-9a76-98c6a3e0d27c/browser-functional-04.log`의 해당 PASS)는 단일 legacy 25행의 UI 페이지 탐색·no-store·witness를 확인한 별도 근거입니다. 이번 SQL 세 형식 mixed25를 그 브라우저에서 실행했다고 주장하지 않습니다. 원문에 없는 mixed browser 조건이나 모든 형식×UI의 Cartesian 검증을 더하지 않습니다. 전체 최신 브라우저 여정은 UXA-067 등에서 별도로 판정합니다.

## UXA-064 — sufficient

원 조건은 다음과 같습니다.

- given: **과거 legacy/workflow와 현재 supply-chain이 있는 경우입니다.**
- when: **조합 조회/저장/고정을 실행합니다.**
- then: **원래 결과·지문·권한·구형 읽기가 유지됩니다.**
- verification: **통합 회귀를 확인합니다.**

이번 `test/integration/http/enterprise/portfolio-workflow-costs.test.ts`의 실제 5개 PASS는 앞선 감사에서 빠졌던 workflow 조합의 완료 로그입니다. 소스의 각 assertion과 원 log의 시험 이름을 연결했습니다.

| 실제 시험 | 원 조건에 대한 직접 근거 |
| --- | --- |
| 실제 E1 원가로 preview·freeze하고 component를 더하지 않으며 현금은 미확인입니다 | 정상 HTTP create 201 뒤 실제 E1 부분 원가를 조합 preview/고정에 연결합니다. 원 workflow totalCost·native TCA/ledger pin·경제 사건을 비교하고 component 중복 가산을 막습니다. partial/unknown·direct_only·현금 미확인·realizedRoi=false를 유지합니다. freeze 201, CSV 지문/부분값, 동일 키 재고정의 같은 결과·count 불변, GET/보고의 원 document 동일성도 검사합니다. membership 회수의 거부도 해당 시험에 포함합니다. |
| 원문을 다시 해시해도 부분 금액·완전성·native pin·부모 사건 변조는 SQL에서 거부합니다 | 변조한 내용에 맞춰 hash를 다시 계산해도 실제 SQL 저장에서 거절합니다. hash만 맞으면 통과시키는 계약으로 완화하지 않았고 전후 count를 유지합니다. |
| 공개 처리권만 회수하면 기존 고정 GET·보고는 유지하고 새 preview와 동일키 freeze도 거부합니다 | 읽기와 처리권을 분리해 기존 GET/보고 200, 신규 preview·freeze 403 및 무추가 사건을 확인합니다. 읽기 보존을 처리권 재허가로 확대하지 않습니다. |
| 첫 읽기 종료 후 원천 읽기권을 회수하면 마지막 snapshot이 고정 GET과 보고를 거부합니다 | 두 번째 snapshot의 실제 현재 권리 검사와 read/report 403, 전후 count 불변을 확인합니다. 예전 허가를 고정 document의 영구 허가로 취급하지 않습니다. |
| 보관 계산으로 만든 기존 문서를 신규 repository와 HTTP GET에서 그대로 읽습니다 | 실제 보관 계산으로 만든 v1 document를 SQL에 저장하고 현재 reader/HTTP의 200·원 응답 전체 동일성·version=1·workflow overlay 부재를 비교합니다. v1 요구를 v2 기대값으로 지우지 않습니다. |

이 새 근거와 기존 형식별 근거를 합쳐 원 범위를 해석합니다. legacy의 실제 선택·저장·preview/freeze·복원은 기존 J01과 고정 조회 회귀에, 세 형식의 전용 reader·원 지문과 현재 권리 및 이번 mixed SQL 목록은 evaluation-options 통합 시험에 연결돼 있습니다. 실제 Next의 legacy+supply-chain 저장·재조회는 기존 `mixed-format.spec.ts`의 해당 PASS와 원 `actual-next-mixed-result`에 연결됩니다. 이번 workflow HTTP 통합 5개는 그동안 완료 로그를 확인하지 못했던 저장·고정·원값·권리·v1 호환의 공백을 직접 보완합니다.

원 조건은 모든 형식을 같은 조합으로 섞어 모든 브라우저 행동을 실행하라는 조건이 아닙니다. **workflow+legacy+supply-chain을 한 브라우저 조합에서 저장·고정한 통과는 주장하지 않습니다.** 형식별 전용 reader와 정상 저장·고정 경로, 명시한 legacy+supply mixed 경계, 이번 workflow의 실제 HTTP/SQL 검증을 조합해 통합 회귀의 원 요구를 뒷받침합니다. 이는 기존 계획의 범위를 줄이거나 임의의 추가 조합을 요구하는 판단이 아닙니다.

## 이전 실패와 전체 인수의 제한

이번 2파일 21PASS는 종료된 집중 회귀의 통과입니다. 최초 전체 coverage의 workflow timeout과 다른 실패, skip 및 coverage threshold 미달은 그대로 별도 FAIL 기록으로 남습니다. 이번 결과로 전체 coverage의 exit를 바꾸거나 전체 품질을 PASS로 바꾸지 않습니다. proof도 wholeCoveragePassed=false, wholeQualityPassed=false, browserJourneysPassed=false, authoritativeAcceptancePromoted=false를 명시합니다.

실제 Next J02의 단일 legacy 범위와 이번 mixed SQL 범위, HTTP factory 통합과 브라우저 연결, 합성 fixture와 실제 고객 검증을 각각 구분합니다. 고객 연결·운영 승인·배포·전체 기능·접근성 인증을 완료했다고 주장하지 않습니다. 새 브라우저와 DA 검증 및 다른 남은 수용 기준은 이 보고서의 판정 밖입니다.

원장은 검토 당시 UXA-010/064가 in_progress이며 변경하지 않았습니다. 앞선 70개 감사의 partial 판단은 당시 증거에 대한 이력으로 보존합니다. 새 근거에 대한 두 기준의 sufficient 판단은 이 후속 보고서에만 남깁니다. 최종 원장 갱신은 부모의 요구사항별 대사와 전체 인수 절차에서 별도로 처리해야 합니다.

## 읽은 원시 근거 SHA256

| E/ 아래 경로 | SHA256 |
| --- | --- |
| verification-gaps-21-green-proof.json | `0248cd436c9d07fe6a29a576089cb31ca3ea84e1a2cf60e8450ca38d8473d793` |
| run-b11968b4-f3a4-4875-9f4c-8994a32b82ff/regression-verification-gaps-green.log | `d0dc5ec3a8599349dd96c69335976da63a9636eb02f15c3317a4ab9ae4a03bdf` |
| run-b11968b4-f3a4-4875-9f4c-8994a32b82ff/regression-verification-gaps-green-result.json | `38ab8af2131cb49482426b4e972f4af6470ca2392726b26634038187b48953ef` |
| run-b11968b4-f3a4-4875-9f4c-8994a32b82ff/source-manifest.json | `2bd5f4f43479de7e0996b812626793f6c71f3c290d8701cfd47f72e7d3ed2153` |
