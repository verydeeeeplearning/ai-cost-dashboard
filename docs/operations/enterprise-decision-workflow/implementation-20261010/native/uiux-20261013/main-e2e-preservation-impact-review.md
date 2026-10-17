# 일반 E2E 실행의 보존 영향 독립 검토

**기존 출력 경로51개에 쓰기 영향이 있습니다. 원래 통합 출력의 직전 bytes를 확정해서 복원할 수 있는 파일은 현재0개입니다.** 다만 같은 이름의 기존 canonical 보관 기록51개는 별도 docs 폴더에서 모두 찾았고, 각 보관 manifest의 SHA-256과 현재 bytes가 일치합니다. 보관 기록의 생존과 덮인 mutable 출력의 정확한 복원 가능성은 서로 다릅니다.

원출력·제품·시험을 수정하거나 삭제·복원하지 않았고 시험·서버·build를 실행하지 않았습니다. 통합 worktree의 docs/output, 알려진 worker의 docs/output, 허용받은 Desktop 원본의 동일51개 상대 경로만 조회했습니다. 사용자 홈 전체 검색은 하지 않았습니다. 다른 작업자의 안전장치 수리는 되돌리지 않습니다.

## 1. 실행과 영향 범위

실행은 `70e5be68-9887-4399-bc38-5751a69fced8`, 영향 기록의 시간은2026-10-13T23:44:33Z~23:49:42Z입니다. main-e2e-result의 exitCode는1입니다. 부모가 소유 PW PID289368과 소유 자식만 중지하고 sourceUnchanged를 확인했다고 통지했습니다. result 자체에는 sourceUnchanged 필드가 없으므로 이를 독립적인 전출력 불변 증거로 해석하지 않습니다.

main-e2e-output-impact.json은 시간대가 다른 표기를 포함하지만 시각은 UTC로 비교했습니다. 시작·종료 구간의 원소855개 중 createdBeforeCommand=true는51개, false는804개입니다. 시간 정보는 원래 내용의 manifest가 아니므로51개 모두의 이전 SHA가 확보됐다는 뜻은 아닙니다.

| 기존 경로 묶음 | 수와 유형 | 이번 쓰기 뒤 bytes |
| --- | --- | --- |
| output/enterprise-ui-v6v7/final/evidence |20개: JSON10·PNG10 | 영향 파일을 고정 이름으로 다시 쓴 정황입니다. |
| output/playwright/enterprise-ui |31개: PNG30·PDF1 | 화면·후속 패널·인쇄 출력을 고정 이름으로 다시 쓴 정황입니다. |
| 합계 |51개: JSON10·PNG40·PDF1 |8,498,454bytes입니다. |

현재 bytes는 부모가 main-e2e-written-artifacts/manifest.json에 경로→해시→복사본으로 보존했습니다.51개 항목의 보존본을 직접 해시 대사했고 모두 일치합니다. 같은 bytes를 가진 normal-commercial.png/normal-customer.png가 있어 물리 복사본은50개입니다. 이 보존은 **잘못된 실행 후 bytes**이며 작업 전 원문 복구를 대신하지 않습니다.

## 2. 원문과 후보의 구분

| 판단 대상 | 확인 결과 |
| --- | --- |
| 작업 전 통합 output 경로의 정확한 SHA와 복사본 연결 | UI baseline.json의390개 보존 목록에는 영향51경로가 없습니다. 조사한 문서 manifest와 이관 근거에서도 해당 통합 target의 직전 bytes를 특정하는 연결은 확인하지 못했습니다. |
| 알려진 worker의 동일 상대 파일 | final/evidence20개는 존재하고 모두 현재 덮인 파일과 다른 SHA입니다. playwright/enterprise-ui31개는 없습니다. 존재하는20개가 통합본의 직전 bytes였다는 것은 미확정입니다. |
| Desktop 원본의 동일 상대 파일 |51개 모두 해당 경로에 없습니다. Desktop 전체의 부재를 주장하는 것은 아니며 다른 사용자 폴더를 검색하지 않았습니다. |
| 통합 docs의 canonical 기록 |20개는 ui-worker-v6v7/evidence/browser,31개는 full-regression/font-evidence입니다.51개 모두 해당 기존 manifest의 SHA와 현재 bytes가 일치합니다. |
| 원래 통합 output의 확정 복원 가능 |0개입니다. |
| 원래 통합 output의 복원 미확정 |51개입니다. |
| 영구 복원 불가로 확정 |0개입니다. 현재 자료로 복원하지 못한다는 사실을 영구 소실로 단정하지 않습니다. |

**확정:**51경로는 이번 실행이 다시 쓰는 mutable 출력 경로이며, 같은 이름의 기록된 canonical bytes는 별도 문서 폴더에서 살아 있습니다. **추정:** 이51개의 작업 전 내용이 이미 해당 canonical과 동일한 복사본이었다는 점은 입증되지 않았습니다. 원래 통합 경로에 최신 미보관 재생본이 있었을 가능성도 배제하지 않습니다.

새 출력과 다른 시점의 재생 이미지를 비슷하다는 이유로 원본으로 삼지 않았습니다. canonical을 해당 output 경로에 덮어 넣는 것은 정확한 복원이 아니라 다른 시점 기록으로의 교체가 될 수 있으므로 수행하지 않았습니다.

## 3. manifest의 root·이관 의미 해석

문자열 exact path나 basename만 비교한 것은 아닙니다.11개 후보 manifest의 상대 경로를 해당 문서 폴더 또는 저장소 root로 해석하고 실제 파일·bytes·SHA를 확인했습니다. 같은 파일명 관련616개 항목을 읽었으며 복수 시점의 해시가 있는 이름도 있습니다.

- ui-worker-v6v7/evidence-manifest.json의 `evidence/browser/...`는 그 문서 폴더를 기준으로 풀립니다. 보관본의20개와 worker의 final/evidence20개가 이 보관 SHA에 일치합니다.
- full-regression/font-evidence-manifest.json의 `font-evidence/...`는 full-regression을 기준으로 풀립니다. 기록된31개의 실제 bytes가 존재합니다.
- shell-followup/artifact-manifest.json의 source는 shell-followup의 별도 실행 출력입니다. source→문서 evidence 이관은 확인할 수 있지만 이번 target인 final/evidence 또는 playwright/enterprise-ui의 직전 내용으로 이어지는 이관은 아닙니다.
- repair/original-report-preservation과 j01/j08·journey/followup의 보존 기록은 Git/document 보관 경로·commit·정규화 bytes를 보증합니다. 이것을 ignored mutable output의 사전 SHA로 변환하지 않았습니다.
- 다른 worker/컴퓨터 root 표기는 동일 프로젝트 상대 경로로 해석할 수 있으나, 그 alias 해석만으로 어느 시점의 파일이 통합 target에 복사됐는지 증명되지는 않습니다. target과 source, 시각, 원래 SHA를 묶은 copy/from→to 근거는 추가로 필요합니다.

따라서 아래 SHA는 **지정 canonical 기록의 원문 bytes**를 식별합니다. 이번 사고 이전 통합 output의 SHA라고 쓰지 않습니다.

## 4. 기존 영향51개 목록과 보관 SHA

첫20개의 mutable prefix는 `output/enterprise-ui-v6v7/final/evidence/`입니다. 대응 canonical prefix는 `docs/operations/enterprise-ai-economics/ui-worker-v6v7/evidence/browser/`이며 manifest는 같은 문서 폴더의 evidence-manifest.json입니다.

| 파일 | 확인한 canonical SHA-256 |
| --- | --- |
| C10-demo-plan.json | `71a13d669731ecdbbc48803d5eae3048be764b00900ecb06a2018de415287129` |
| C10-demo-plan.png | `f4d9be1d46c17926fbf008d838720bc0418bc4df8d891e640e6fe3d25abc9a30` |
| legacy-crossover.json | `4b1f73f684d66a5bd6580f9e083a9740c70b19e5cb6d17814a6c0dc0f9c94cb3` |
| legacy-crossover.png | `9f15a8809672a5e8ee7e3bfded2fed5f472c677b0809bb9a8e7a249d9923de8d` |
| legacy-experiments.json | `9b7851d876f583197ff9c9573e9ec57c8682eac5dafddc29596c7bbaa5c5ba9a` |
| legacy-experiments.png | `f7ad614b5a7e48c40217b99f3df708d5489645193f2e78c7f75c48207a82a108` |
| legacy-hardware.json | `4d2e6971968f06266938fe1e96a8d15b72f5f802036af703123e0fac140dbee7` |
| legacy-hardware.png | `0f2f31f04826df858aadc0a71f366c79baa5c84df52882d5e3d491e972328243` |
| legacy-mix.json | `0866c4ae7b35b7d0e45be281996935ce6a6c933629469280042da5d5ab81af4f` |
| legacy-mix.png | `de468d3903d1ec0ff081d53a06391a28591ae4d947c6175cc26e91a3f92a5948` |
| legacy-models.json | `8b4552f5532852618821f86c0e70416360cea4d5fe1b6c874ef1fe1a4e6780e9` |
| legacy-models.png | `a06c6e5c7d004910f241806859709447caff5e0187852cdc41adfa273fd637f7` |
| legacy-report.json | `56ba87b23e9bb1b283787c5010c1be618a13ee445209ca9618066a9f93321dae` |
| legacy-report.png | `a3aaea936af2490ab95b5a8254f899c47b0c6c9c7d77b989dd74e855ef98230a` |
| legacy-workloads.json | `7d7bedb7ec95a8ed84906bdd3bbc189ad90bfdea25e4d2ef1136a7c4178200e4` |
| legacy-workloads.png | `d5a9a4b750f2eb3b78923c69a450a16cd8a9349655ff7a85857f1f107b035225` |
| normal-commercial.json | `60291efcd2620d16792b24acdd7000ec4ac1061a2e9395b768eb1229a1eea9a3` |
| normal-commercial.png | `47f9416d454db3852cae086fa6030fc6a29464300d9be0d6171bd38f14b3d4ff` |
| normal-customer.json | `d7142a2f630a0c16372d6c518167f8c2302a0c93ce882292c19ec0f01936884b` |
| normal-customer.png | `47f9416d454db3852cae086fa6030fc6a29464300d9be0d6171bd38f14b3d4ff` |

나머지31개의 mutable prefix는 `output/playwright/enterprise-ui/`입니다. 대응 canonical prefix는 `docs/operations/enterprise-ai-economics/full-regression/font-evidence/`이며 manifest는 full-regression/font-evidence-manifest.json입니다.

| 파일 | 확인한 canonical SHA-256 |
| --- | --- |
| followup-contract-mobile.png | `72077a2b44e16ba299c88d139e7ec42b26e222a766b73cb97b39631f8350a707` |
| followup-demand-mobile.png | `00674a440549f213968237d3963673193907692a3ffb84906b48bfaaf088c481` |
| followup-goodput-mobile.png | `717a0d504324aa89e11dd42ea09092796d15faadb06363889a6d6345ea32dfce` |
| followup-redeployment-mobile.png | `75ffa06aff6ff1376fe02648321eeaf5eff4b6fee1cf1a7f2759c8b694164524` |
| followup-technical-desktop.png | `413045ed43472e18044897354d9a457ed32b3acb9e56c7aeb8bab49eaabfaa34` |
| followup-technical-mobile.png | `5658c1383494a9d030b4dc68c4f2478069b5967f2dd4d9cc1c52816cf100416a` |
| P01-frozen-review.pdf | `440f25098c113fb9a7a40d4b7e275ce22c9a31671d138f4c96ef7eabbee01b71` |
| P01-print.png | `ac28905b1b4a8acbc113f58038ef84444ae28b7ca26e081f79de573b44ba5a6e` |
| S01-1440.png | `59b9e3a92981e4911cdc45f49c54a7ab42f865d4ca8e9dd36402a4f8a4ea112b` |
| S01-390.png | `c11f765577f9241d8dbe1f0bcd3dec874ef99cca7c3b330d1342cee8d8d29903` |
| S02-1440.png | `23731fae0ea43cfac85f1d44a372c5e0b5397853fd30b286aa5eb5b553eb2187` |
| S02-390.png | `0c7f61ac9507fffceb43679b3380b75dc8c71de6384e625491d1c1d8323b4411` |
| S03-1440.png | `a3f344ac56520cb1ba598b5a0240aef1e72d136126df872468b8f940a3783e4f` |
| S03-390.png | `cc6c8ae4a799543d8ecd3c197076c6b0f36724a3805a6cf831084cbac003ab8e` |
| S04-1440.png | `758e01623ef4aaeda7dda5f6199f763e0c62d8527d3ad33d33a7f214084517df` |
| S04-390.png | `91e117d47d4c4ea4813adc4de53bb12d6622fac1afc699cdb9994988a4a9b435` |
| S05-1440.png | `9f6b093f24afa534e16c42628e0bc1e4a75f7e60833b7ab4c6c32157f663cf84` |
| S05-390.png | `01a2b4d52365ed2096fa6f816684b895276e872d4f6d98c870e46d510c769c47` |
| S06-1440.png | `8043e839f92326d44fbac4d3cb76335b31327f12fc81bff17647bf1b9e57e389` |
| S06-390.png | `7ca11c57f23f199f54007d4ba71f53077d014f142e3128ee887c782042958758` |
| S07-1440.png | `a2006c46598aba6fde2a5dc9f9c1c716ecd54f64ee95489b06b122efe05a0d09` |
| S07-390.png | `78e86419ef6f13213776c9d47ca2f20c0bf06ec103bafd5319a78e99069d4f3d` |
| S08-1440.png | `5a10d151282aaf1f914e0f72bb103ad5413d536e75d5caf34e50545115f423f5` |
| S08-390.png | `adc7306cbc0dc9823358a28784521a0650e2685dc85a8a65ef3bc62aef2b8b7a` |
| S09-1440.png | `b4839a9a88149cee510d332391db9e83e785de71639329e7b3cc15bcebdda7b6` |
| S09-390.png | `32fb2f58b062989101e28f3a3be9abb1669036817c89a477acb9b99988a85aef` |
| S10-1440.png | `84618757cd30cda7dbaae41e8faad9318a3738f3f50a5a33edd4b72b8ee4dff1` |
| S10-390.png | `1dd016645564eb68b95d2f0cc803b286e19ae816035f46f8ec1f50bf3c6ea9a1` |
| S10-correction-390.png | `9fb0a0ed4651ee44c52541c080d6dd4319b30ff9d1f05d20226a90f007a8e4c3` |
| S11-1440.png | `ca5c584c98e695dcc9a90232aff93968603f89fd3aa6bb9165d609c59db25c5a` |
| S11-390.png | `370c80a3780d8dff4e8e24380080c490c8c9a789d162ad9c26e0abc90ed2e38f` |

각 파일의 쓰기 뒤 SHA·시간·크기는 main-e2e-output-impact.json과 main-e2e-written-artifacts/manifest.json에 있습니다. 이 표는 전51개 이름을 빠짐없이 열거하며 복원 승인 목록은 아닙니다.

## 5. JSON·로그와 기존380 기준선

impact목록에는 기존 `fixture-suites-93ff9932-7c95-40a1-b343-a2d1b557eb62` 경로가 없습니다. 해당 required-suite-aggregate.json은 별도로 존재하고 modifiedUtc는 사고보다 앞선2026-10-13T11:42:26Z입니다. 원380 중377개 ID, interrupted=true, allRequiredPassed=false와 baselineSha256=`971d488cff386a5a3a38d25c146554f328de68f7f747912da4c2221c2fb63ed9`를 읽었습니다. 기존336통과·41실패·3미실행의 판정은 바꾸지 않습니다.

부모가 원380 JSON의 사전·사후 SHA가 같다고 통지했습니다. 독립 조사에서는 해당 파일과 원자료가 여전히 존재하고 영향 목록 밖임을 확인했으며, 아래 현재 SHA를 남깁니다. 사전 SHA를 이 조사에서 별도로 측정한 것처럼 표현하지 않습니다.

| 자료 | 현재 SHA-256와 의미 |
| --- | --- |
| 원93ff required-suite-aggregate.json | `772a90ee9981c9d0a9fea19c96259f05bbfc903eca64c6876905956ade2d59b1`: 원380의 별도 집계 |
|70e5 main-e2e.log | `f0b10dd3fc5bcde871dda9adf279f5eca30d5881a1cf0dc0f1d06216d4e3f26f`: 이번 잘못된 실행의 원로그 |
| main-e2e-output-impact.json | `6f6f62f0d8b71a6d0ca3ea740372e68c2638725af234bd077cfc02023a4f5359`: 시간·쓰기 뒤 해시 기록 |
| main-e2e-written-artifacts/manifest.json | `66d3eff19b0656e7f5ef996511a360e2a5d5e3ad7d4ee32b8748d437a40cbc58`: 쓰기 뒤 bytes의 보존 |
| UI baseline.json | `9ca8cb58e9810f703bbd1f71c7eebb55adc7f24102e98e2855125cc5b47506ef`:390개 소스·문서 보존, 이번 출력51개의 사전 archive는 아님 |

기존 docs/evidence의 JSON SHA와 canonical bytes 보존은 확인됐습니다. mutable output의 JSON10개가 재작성된 영향은 별도이며, 문서의 원기록까지 모두 소실됐다는 뜻은 아닙니다. 원로그·trace·실패 기록을 새 PASS로 재작성하지 않습니다.

## 6. 보호 포트와 guard 범위

main-e2e-protected-port-trace-review.json을 읽었습니다.76개 trace의 browser network에3192 GET1건 status-1이 있습니다. status-1 자체만으로 접속 거부를 단정하지 않습니다. 별도 protected-api-trace-review.json의 명시 before/after2건은 모두3192이며 connectionRefused=true입니다. 이 자료에서 성공은 관찰되지 않았습니다.3193의 시도는 이 두 기록에서 확인하지 못했습니다.

부모가 확인한 시점의3100/3192/3193 listener 부재는 과거 미접근의 증거가 아닙니다. 누락 trace·상대 API 요청·기록되지 않은 호출은 남아 있어 **“보호 포트에 접근하지 않았다”는 주장은 불가**합니다. 허용되는 표현은 “확인한3192 접속 시도는 실패했으며, 조사한 자료에서는 보호 서버의 변경을 관찰하지 못했다”입니다.

70e5의 preflight root 목록과855개 절대 경로를 대조했습니다. **505개가 그때 기록된 guard root 밖**입니다: enterprise-ui-server/demo-native-zoom318개, enterprise-ui-v6v7/final20개, enterprise-ui-v6v7/repair167개입니다. 기존51개 중20개가 이 root 목록 밖에 있습니다. 이것은 quota를 실제 초과했다는 판정은 아니지만, 이번 쓰기 전체가 기존 guard에서 계산됐다는 완료 주장에는 맞지 않습니다. 부모의 중앙 root 보강은 별도 후속 수리이며 과거 receipt를 소급 수정하지 않습니다.

## 7. 완료 주장 재검토

| 기준 | 이번 사고 뒤 유지할 판단 |
| --- | --- |
| UXA-001 기준선 보존 |390개 소스 보존 근거는 좁게 유지할 수 있습니다. 이를 전체 기존 출력 무변경으로 확대할 수 없습니다. mutable51개 영향과 사전 bytes 미확정을 기록해야 합니다. |
| UXA-004 상한 준수 | 기존 승인48GiB와 receipt는 보존하지만505개 경로의 root 누락이 있습니다. “모든 root 포함” 주장은 사고 기록·후속 guard 대사 전 보류합니다. |
| UXA-005 소유 실행 | 소유 PW만 중지한 사실과 출력/포트의 환경 경계를 놓친 사실은 다릅니다. 고유UUID 하나로 기존 output과 default 포트가 격리됐다고 쓰지 않습니다. |
| UXA-069 안전 종료 | 이전 정상 UI서버 종료 receipt는 그 실행의 근거입니다. 이번70e5는 중지·exit1이며 전체정상종료·원출력불변으로 바꾸지 않습니다. |
| UXA-077 보존과 복원 | 사고 뒤 bytes 보존은 완료됐지만 직전 통합 출력의 확정 복원은0개입니다. 증명 없는 대체·일괄 restore는 금지하며 기존 무변경 완료 표현은 철회·수정해야 합니다. |

이 조사는 원장을 직접 바꾸지 않습니다. 후속 fail-closed proof의 exit2·stoppedBeforeOutput 기록은 수리 뒤 진입 차단의 근거일 수 있지만,70e5의 쓰기 영향을 없애거나51개 복원이 완료됐다는 증거가 아닙니다.

**최종 결론:** 원기록 canonical51개와 별도380 집계는 보존됐습니다. 기존 mutable 출력51개에 대한 쓰기 영향은 숨길 수 없습니다. 그 직전 bytes의 동일성을 증명하지 못했으므로 복원하지 않았으며, 원문 복구는51개 모두 미확정으로 남깁니다. 보존 영향·실행 격리·guard 범위가 정리되기 전 전체 완료 또는 보존 무결성을 선언할 수 없습니다.

## 후속 안전장치와 구체적인 제안

부모가 후속 읽기 대사로 guard 밖505개가30,990,263bytes임을 확인했다고 통지했습니다. output/enterprise-ui-server와 output/enterprise-ui-v6v7를 중앙 extra-retained-roots manifest에 추가하고 기본guard가 이를 읽도록 보완했습니다. 2026-10-14T00:02:51Z의 전체 측정은50,043,659,928bytes에 예약369,098,752bytes를 더한50,412,758,680bytes로 승인 상한51,539,607,552bytes 안입니다. 이는 부모의 후속 수리·측정 기록이며 이 조사에서 새guard나QA를 실행한 결과가 아닙니다. 과거 root 누락과 쓰기 영향을 소급해서 없애지 않습니다.

main-e2e-canonical-recovery-proposal.json에51개별 canonical/sourceHash/destination을 저장했습니다. 모든 source는 위기존manifest와byte일치를 확인한 대상입니다. preCommandDestinationHash는null이며 정확한 원통합 직전 동일성은unconfirmed로 남겼습니다. restoreExecuted=false, decisionState는 ‘사용자 결정 전 미복원’입니다.

사용자가 검토한 canonical 시점으로 되돌리기로 결정한다면 해당 제안의sourceHash와현재destinationHash를 다시 확인하고, 영향bytes 보존본을 유지한 채 선택한파일만 처리할 수 있습니다. 이는 검증된 과거canonical로의교체이며 입증되지않은사고직전복원으로표시해서는안됩니다. 이문서와제안작성은복원·삭제·추가QA를실행하거나승인하지않습니다.

