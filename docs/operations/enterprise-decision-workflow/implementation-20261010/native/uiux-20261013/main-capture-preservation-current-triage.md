# Main 캡처 보존 영향의 현재 조사

**Main 실행에서 고정 출력 105개에 쓰기 영향이 확인됐습니다.** ROOT/captures PNG 102개와 ROOT/output/playwright의 PNG 3개입니다. 합계는 30,078,996 bytes입니다. 보호 51개 파일의 before/after SHA가 같다는 것은 이 별도 105개 파일의 보존을 보증하지 않습니다.

이번 조사에서는 제품·시험·runner·캡처·DB를 수정하지 않았고 테스트·서버·빌드·DA를 실행하지 않았습니다. 부모에게 고정 writer와 추가 3개 PNG를 발견하는 즉시 전달했습니다. _DELETE_REVIEW와 비밀 파일은 읽지 않았습니다. 현재 소스 읽기 시각은 2026-10-14T02:13:07.950405+00:00입니다.

## 1. 원인과 정확한 Main writer

fixture-stage-runner.mjs:86은 Playwright를 cwd=root로 실행합니다. fixture-stage.config.ts:23은 root=process.cwd()이며 :49 이후 outputDir와 JSON reporter를 stage.root 아래로 바꿉니다. 이 설정은 test가 직접 지정한 screenshot path를 재작성하지 않습니다. ENTERPRISE_UI_RUN_ROOT가 있어도 아래 네 파일은 namespace helper를 호출하지 않으므로 cwd 기준 기존 경로에 씁니다.

| writer | 실제 출력 대상 | 예상 수 |
| --- | --- | ---: |
| test/e2e/layout.spec.ts:16, :77 | captures/decision-workflow/dw7-3/local/${name}-${theme}-${width}x${height}.png | 7화면 × 2테마 × 5크기 = 70 |
| test/e2e/phase2a-carryovers.spec.ts:22, :24, :28 | captures/phase2b-5-9/summary-failure-current.png, summary-failure-dimmed.png | 2 |
| test/e2e/phase2a-carryovers.spec.ts:80, :115 | captures/phase2b-5-9/public/${name}-${width}x${height}.png | 6화면 × 5크기 = 30 |
| test/e2e/model-performance.spec.ts:32, :71 | output/playwright/dw-graph-empty.png, dw-graph-ready.png | 2 |
| test/e2e/new-review.spec.ts:19 | output/playwright/dw-analysis-nav.png | 1 |

layout의 7화면 이름은 home/workloads/models/hardware/cost/improvements/brief이며 크기는 1920×1080, 2560×1440, 1440×900, 1536×864, 390×844입니다. public 6화면은 summary/mix/crossover/experiments/catalog/report이고 같은 5크기입니다. 모든 이름이 고정돼 새 UUID 실행이어도 같은 파일을 덮습니다.

c076122d-3e7f-4835-a1d8-e79852cea601/main/playwright-results.json의 Main 시작은 2026-10-14T01:27:45.416Z입니다. stats는 expected=251, unexpected=1, skipped=0입니다. fixture-main.log에서 위 screenshot writer 시험은 실제 ok로 기록됐습니다(:63, :212, :214, :216, :219, :268). 현재 105개 파일의 수정 시각은 모두 그 실행 구간에 있으며 01:29:00.382558Z부터 01:32:56.100394Z까지입니다. 이 근거는 파일 쓰기를 뒷받침합니다. 사고 전 SHA가 없으므로 이전 bytes와의 차이까지 확정하는 증거는 아닙니다.

추가 3개 PNG의 현재 기록은 다음과 같습니다.

| 경로 | bytes | 수정 시각 UTC | 현재 SHA-256 |
| --- | ---: | --- | --- |
| output/playwright/dw-graph-empty.png | 99858 | 2026-10-14T01:31:45.340471+00:00 | `dfea2d00bd2d6a3755c34284ec3a1231aad321623545e9c4cbb06ebc4a42d026` |
| output/playwright/dw-graph-ready.png | 38332 | 2026-10-14T01:31:47.188018+00:00 | `866c33265026cff5a82e3250dc9cb37a6b1fb336ecc6fedd5a0385a314ce4fc4` |
| output/playwright/dw-analysis-nav.png | 105299 | 2026-10-14T01:31:48.668602+00:00 | `fb4fa547f5a3107a884b676555e28ada81fd056736d6939ef62cfb3b4f9f3eed` |

## 2. 사고 후 보존과 사전 원문 후보

부모가 보존한 mcap80-9a46bde1/manifest.json은 102개 ROOT/captures 항목을 기록합니다. 생성 시각은 2026-10-14T02:08:32.381696Z이며 scope는 current root captures retained; previous bytes not reconstructed입니다. SHA는 `17d12b2671cf2a252e0d5e17d12c333978b9db4622c506903da8ed4eb03e136f`입니다. 102개 실제 보존copy의 SHA와 bytes를 모두 대사했고 일치합니다. 합계 29,835,507 bytes이며 modifiedSinceCurrentMainStart=true가 102개, exactPreCommandHash=null이 102개입니다. **사고 후 bytes 보존이며 사고 전 bytes의 복구는 아닙니다.** 이 manifest는 추가 3개 output PNG를 포함하지 않습니다.

기존 UI baseline.json의 390개 목록에는 captures 또는 이번 output/playwright/dw-* PNG가 없습니다. integration docs/output의 같은 basename 후보 및 manifest/preservation/integrity/baseline 제한 검색에서는 원 PNG SHA와 통합 target을 이어 주는 사전 연결을 찾지 못했습니다. dwi42-test-assertion-index-v1/v2.json에는 해당 경로가 시험 소스 body 문자열로 존재합니다. 그 body·소스의 해시를 PNG 원문의 해시로 취급할 수 없습니다. 계획 문서의 링크도 캡처 bytes의 사전 동일성을 증명하지 않습니다.

알려진 두 workspace에서는 **같은 105개 상대 경로만** 읽기 조회했습니다. 사용자 홈 일반 검색은 하지 않았습니다.

| 후보 위치 | 존재 | 현재 통합 SHA와 같음 | 다름 | 판정 |
| --- | ---: | ---: | ---: | --- |
| C:/Users/aquap/Desktop/AI Cost Dashboard | 105 | 0 | 105 | 기존 원본 workspace의 같은 상대 경로 후보입니다. 사고 직전 통합 bytes와 연결한 사전 SHA·이관 manifest는 미확정입니다. |
| C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-ui-v6v7 | 0 | 0 | 0 | 동일 상대 경로 후보가 없습니다. |

Desktop의 docs/output에서 manifest/preservation/integrity/baseline/inventory 이름의 JSON을 제한 검색했지만 이 105개 basename을 담은 사전 연결을 찾지 못했습니다. Desktop 원본은 수정하지 않았습니다. 부모가 이 후보를 고유 번호 파일에 보존해 복구 제안을 만들 수는 있으나 **검증된 canonical 또는 사고 직전 원문으로 승격하면 안 됩니다.**

현재 분류는 정확한 사고 전 복구 확인 0개, 사고 직전 동일성 미확정 105개, 영구 복구 불가 확정 0개입니다. 같은 이름의 후보 bytes가 실제로 남아 있으므로 불가로 단정하지 않습니다. 어떤 시점의 후보를 선택해 복구할지는 사전 bytes의 확정과 별도 결정이며, 이번 조사에서는 복원하지 않았습니다.

## 3. 남은 10개 stage의 고정 writer 점검

c076 required-suite-plan.json이 배정한 아래 10개 stage의 spec을 읽었습니다. stage별 중복을 포함하면 36개 파일 항목, 고유 파일은 33개입니다. 직접 screenshot/PDF/JSON/CSV/download saveAs writer는 모두 enterpriseUiArtifactPath 또는 enterpriseUiOutputRoot로 만든 경로를 사용합니다. 같은 이름의 파일이라도 각 stage의 고유 root 안으로 이동합니다.

| stage | 파일 수 | 읽은 spec | 직접 writer 판단 |
| --- | ---: | --- | --- |
| server-demo | 2 | followup.spec.ts, screens.spec.ts | helper 경유; 직접 고정 writer 미발견 |
| v6 | 16 | baseline-mapping.spec.ts, boundaries.spec.ts, budget-link-journey.spec.ts, journeys.spec.ts, keyboard-fields.spec.ts, native-zoom.spec.ts, operations-policy.spec.ts, product-conditions.spec.ts, product-revenue.spec.ts, project-budget.spec.ts, repair.spec.ts, shell-context.spec.ts, source-adoption.spec.ts, states.spec.ts, tca-lineage.spec.ts, zz-current-rights.spec.ts | helper 경유; 직접 고정 writer 미발견 |
| native | 2 | next-http.spec.ts, public-api-candidates.spec.ts | helper 경유; 직접 고정 writer 미발견 |
| canonical | 4 | canonical-approval-amount.spec.ts, canonical-contract-tca.spec.ts, canonical-provider-input.spec.ts, canonical-service-bridge.spec.ts | helper 경유; 직접 고정 writer 미발견 |
| lineage | 1 | fixed-tca-lineage.spec.ts | helper 경유; 직접 고정 writer 미발견 |
| billing | 2 | billing-measurement-regression.spec.ts, billing-scope.spec.ts | helper 경유; 직접 고정 writer 미발견 |
| materials | 3 | customer-materials.spec.ts, customer-preparation.spec.ts, customer-review-server.spec.ts | helper 경유; 직접 고정 writer 미발견 |
| full-followup | 2 | billing-native-full.spec.ts, customer-materials-full-followup.spec.ts | helper 경유; 직접 고정 writer 미발견 |
| counter | 1 | counter-shared-native.spec.ts | helper 경유; 직접 고정 writer 미발견 |
| disabled | 3 | billing-scope.spec.ts, customer-materials.spec.ts, customer-review-server.spec.ts | helper 경유; 직접 고정 writer 미발견 |

server-demo의 screenshot·PDF는 enterpriseUiArtifactPath를 사용합니다(followup.spec.ts:58/88/161/198/208/227/269, screens.spec.ts:54/95/137/142/236). Chrome 프로필도 helper가 만든 stage의 native-zoom 아래에 mkdtemp로 생성합니다. v6의 native-zoom.spec.ts:18의 extension=resolve(test/support/...)는 **확장 소스 읽기**이며 프로필 출력은 helper가 만든 고유 output/profile-UUID입니다. fixed writer로 잘못 분류하지 않았습니다.

native/canonical/lineage entry는 자체 source path를 resolve해 별칭을 연결한 뒤 enterprise-ui-v6v7-server를 import합니다. installUiNextHttpConfig는 해당 프로세스의 loadConfig에 customConfig를 넣으며 디스크 config 쓰기를 하지 않습니다. server-demo의 enterprise-ui-server.ts:397 및 v6v7-server.ts:958의 종료 journal은 ENTERPRISE_UI_OUTPUT_DIRECTORY를 사용하는 enterpriseUiOutputRoot로 stage/server에 기록됩니다.

fixture-suite-run.py:126은 각 stage에 ENTERPRISE_UI_RUN_ROOT=stage.root, ENTERPRISE_UI_REPAIR_OUTPUT=stage.root/evidence, ENTERPRISE_UI_OUTPUT_DIRECTORY=stage.root/server를 명시합니다. helper enterpriseUiArtifactPath는 configured run root 아래 classification을 계산하고 workspace·실제 ancestor·root 탈출을 검사합니다. enterpriseUiOutputRoot는 override가 있으면 workspace 범위를 검사하며, **그 helper 자체가 override를 반드시 stage.root 아래로 강제하는 것은 아닙니다.** 이 실행에서는 runner가 override를 stage.root 하위로 고정하고 server entry가 관련 root 환경을 대사한 점까지 함께 판단했습니다.

DB 및 storage journal은 createEnterpriseTestPglite가 별도 .data/enterprise-test-runs/UUID namespace를 사용합니다. server-demo는 고유 durable disk 슬롯을 mkdir로 새로 만들고 v6v7는 기본 memory fixture입니다. 이 경로는 stage.root 밖이지만 고정 과거 캡처와 같은 경로를 덮는 writer는 아닙니다. 승인 예산과 소유 저장 root로 관리해야 하는 별도 쓰기입니다.

**확인한 소스 범위에서는 남은 10개 stage에 Main과 같은 직접 고정 캡처 writer를 추가로 찾지 못했습니다.** 이것은 실측 보존 통과나 전체 실행의 모든 파일·Next 생성물·DB 경계 검증이 아닙니다. 환경 값이 누락·변경되면 helper의 legacy fallback은 다시 기존 경로로 향하므로, 실행 직전 stage plan/env/소유 root 확인과 실행 뒤 namespace 밖 변경 대사는 필요합니다.

## 4. 최소 수리와 재개 경계

Main 네 파일의 위 screenshot 경로를 기존 enterpriseUiArtifactPath로 감싸는 것이 가장 좁은 수리 후보입니다. captures 분류 이름과 출력 파일명을 유지하되 실제 쓰기는 ENTERPRISE_UI_RUN_ROOT 아래로 이동시킵니다. layout·phase2a는 directory의 초기 resolve 전에 helper를 적용하고, model-performance/new-review는 path 문자열을 helper로 감쌉니다. 제품 동작과 assertion을 바꿀 필요가 없습니다.

Playwright outputDir 수정만으로 직접 writer를 해결할 수 없습니다. cwd를 임의로 바꾸는 방법도 resolve('src')·test/support 상대 소스 읽기를 깨뜨릴 수 있으므로 이 경로 수리의 대체로 제안하지 않습니다. async-library.spec.ts의 Vite build는 write=false이며 source resolve를 출력 writer로 오인하지 않았습니다.

최소 검증은 부모가 원 105개 bytes를 먼저 보존하고, 수정된 writer가 stage namespace로 향하는지 확인한 뒤 해당 Main screenshot 과업을 실제로 수행해 원 ROOT/captures 및 세 output PNG의 before/after SHA가 유지되는지 확인하는 것입니다. 원 실행 결과와 실패는 보존합니다. 이 조사에서는 수리·재시험을 하지 않았고, 기존 380건을 제외하거나 기대값을 낮추지 않았습니다.

추가 3개 PNG는 이번 102개 보존 manifest 밖에 있으므로 별도 고유 보존과 sourceHash 대사가 필요하다고 부모에게 즉시 전달했습니다. 보호 51개 확인을 ‘모든 기존 출력 무변경’으로 확대하는 완료 문구는 재검토해야 합니다. Main이 끝났거나 sourceUnchanged가 참이어도 원 캡처 보존 완료가 되지는 않습니다. 남은 helper stage의 소스 확인과 이번 Main 출력 영향의 복구·사용자 결정은 서로 구분합니다.

## 5. 105개 현재 bytes와 Desktop 후보 SHA

각 상대 경로는 두 workspace에서 동일합니다. 왼쪽 SHA는 사고 후 현재 통합 bytes, 오른쪽 SHA는 읽기 조회한 Desktop 후보입니다. 이 표는 후보의 존재와 구체적 bytes를 기록하며 복원 승인 또는 canonical 확정 목록이 아닙니다.

| 번호 | 상대 경로 | 현재 통합 SHA-256 | Desktop 후보 SHA-256 |
| --- | --- | --- | --- |
| 1 | captures/phase2b-5-9/summary-failure-current.png | `62f4b5fad533c5e0f5443629c82f85e2b8c1c61190ad7e2e72295b10c98cb52e` | `3e7317a61ef1f66aee058e7b2ab7bd1c88af216fd1596ae1820735a7e2ee330b` |
| 2 | captures/phase2b-5-9/summary-failure-dimmed.png | `cb510a7b11dc65045b001639ac8ddbd1f09daa1667cdafa5ec3df40de339746a` | `465fd7015b1c62a10200231924754751c7b4839923a08249087a871ebbe5ee92` |
| 3 | captures/decision-workflow/dw7-3/local/brief-dark-1440x900.png | `c73218447afdb2cbad3c90069de52307b75cc61cd3c0ac399bf0b3ba3e94a7b4` | `149a2b0ee27e7693019e65c4d69ce4354335dea164f49f6d92e5062fdddf67f9` |
| 4 | captures/decision-workflow/dw7-3/local/brief-dark-1536x864.png | `2e1aa22ce677b10b323889484fc6a694211cae8160918939774373624e41972d` | `86d7b2b205e7282868c0190adfcfc3558535692d8dccd0bf248cd1a41001c080` |
| 5 | captures/decision-workflow/dw7-3/local/brief-dark-1920x1080.png | `58e554e62674af1d397c0ceb7698b0d44cb85d53548d2fb1809876fc80a76725` | `634fed96372557121dd97d4b9cb303f84a6b97e3e0f4fabaada9f03d8b35f0ad` |
| 6 | captures/decision-workflow/dw7-3/local/brief-dark-2560x1440.png | `bb587b8ca93ce581a583772c13caa80018391336162d88e38640ec18f787bedf` | `4538b0ff6f2811c4ff74dd6b9df481d5af944b50ea8f287c485f8fac3379a859` |
| 7 | captures/decision-workflow/dw7-3/local/brief-dark-390x844.png | `62ded4e41e9129f7174b34eaed0d8e069488a4b4261fdf83d9a22160ab22c123` | `8ca82bd80867faa81b16098e47837b99a2b9bdbe3618f17a9b1feb9439d73095` |
| 8 | captures/decision-workflow/dw7-3/local/brief-light-1440x900.png | `22f551cc77561ef67938c82b74d3f3d42a0ae4235200138e6677f57b2ae574d8` | `b7de8a28d4cfad4b385a005b3c82d43ded044ad1bc7fcf8d36979d6b08b53600` |
| 9 | captures/decision-workflow/dw7-3/local/brief-light-1536x864.png | `06b62f9484685a8679d023d86cf87a5059fdb98d5d477c8e8463c69966fd6038` | `cc06c6c887a8607ea7bacde090fe06717382942843ffbe6fd5ec5c443fc7acaa` |
| 10 | captures/decision-workflow/dw7-3/local/brief-light-1920x1080.png | `889b9d406a42f9ede4f91188d4dd7beda251ffe1b13f19ecc25b49816f020cb1` | `e28a69ea182ea48b8b7d918147cd7bcf2eeb3540a8fdcb336a8a061ce9185a7b` |
| 11 | captures/decision-workflow/dw7-3/local/brief-light-2560x1440.png | `cfd1013a1e8d4e8de3c9c63e79c83e08af64906f580fde5feead39b06beded80` | `56a9f16753184c135846b47a35b6d432f8f52ae9fa116f0d4f6b6d2fb0e2c744` |
| 12 | captures/decision-workflow/dw7-3/local/brief-light-390x844.png | `1eede13f45b83181acdc63d1bdc0914f96236c2654da83632d5068bb60a17c56` | `e005561162b0b081834c4d7969909aac015e6340793c46630ff1f4aa59854eb3` |
| 13 | captures/decision-workflow/dw7-3/local/cost-dark-1440x900.png | `0a76ec8619c7993b82a301ef3b9a7b15835d4de2d77088e8c7ff2674b0a37a3e` | `e70fbf5688224d19b3554055770de3579a749bff1c91566b4f77a39223939aba` |
| 14 | captures/decision-workflow/dw7-3/local/cost-dark-1536x864.png | `bcd07fb80d99ef8e1a68306e669d628e257dae6dbda522e6d8b3b6d5339ca2db` | `82ff802ac22fa2392a83e8bef79a3314925e295a8a5c8b932998ce8d2df9f72f` |
| 15 | captures/decision-workflow/dw7-3/local/cost-dark-1920x1080.png | `532cb190dea3e0e9da669ac7f7267b2a99fb04e7fd479d93d0045807a3c36dee` | `2307129ea561d545a2fc2cf4c6007db1f3fabbe23f5f651e0d987d0fb776723f` |
| 16 | captures/decision-workflow/dw7-3/local/cost-dark-2560x1440.png | `b1a461f192da999bb4db7e1868d078d4a7b399e4d0317d85900674b4643fd2e5` | `87c1f210651d31fb45ffcd134b3bddd968da484ad29e1d2530d5f128d785e7f8` |
| 17 | captures/decision-workflow/dw7-3/local/cost-dark-390x844.png | `294b9c6dd4bc9f26bdf42254ea8e651592f5a2d999b57efeb2c21d7cabe74c09` | `0bc151124ed58d8c71db64a0c594d65135256cd24403b64d338d6b6cfa21e80f` |
| 18 | captures/decision-workflow/dw7-3/local/cost-light-1440x900.png | `9d0600e06a2f464a5fda7c2239255a6e2eb00783e33859fdbe811eba8d10f5d4` | `654ac48cc5997e473eeb51971696187f8d8b459804cae4dc91a8697d7bef06ce` |
| 19 | captures/decision-workflow/dw7-3/local/cost-light-1536x864.png | `1ca0ba0a6af319df706d79c63f600302c24a3d1a6da2c2ef79bbf9f15ddd6b54` | `6d3ed225a353a79a0f701e7e59116aea7e7266882b40053ebbc82bc5e9105e9c` |
| 20 | captures/decision-workflow/dw7-3/local/cost-light-1920x1080.png | `18b6e554d7c808be80a0bdb3d901653c0882f0e19dd23e41d7092dc3ebc52a80` | `53880b1d8ebad2609e29f53c08e9e7799740c6c0d724692665e9e9b4c938d975` |
| 21 | captures/decision-workflow/dw7-3/local/cost-light-2560x1440.png | `9cd63529e50c630e7238501d4c0fb2866b724609e5ac810ed008a52365ebe607` | `cecaed116cfe84dd9fb8668710c7cf96660a6c56eeaa3328a4ef52f7dddf838d` |
| 22 | captures/decision-workflow/dw7-3/local/cost-light-390x844.png | `416a8e3d864db1d3ad3d567c62c66ebd33dd7c25b840633994b55f83c40502f3` | `8493deaf3983ade59d7a57f9bc26daee288bf1b9764b876f49efb9a083c6e176` |
| 23 | captures/decision-workflow/dw7-3/local/hardware-dark-1440x900.png | `ca08e6c8f571b94ac9a59cb85947b116c2ab7a61dfa47fea6ae1d3c6915a1ae6` | `c9f84f35ff4824374ebf8609af97de032d47a693e2c87dc7af988bcd1616e3e9` |
| 24 | captures/decision-workflow/dw7-3/local/hardware-dark-1536x864.png | `54093a6e709c5b4043c1c9d02bbb00250e5e2dd1855a1741b3814f90cb948272` | `2bab9d7fbdc754e4e489bb77c0e42ac1b69b24ecf5d4d54f26392f8da76180a1` |
| 25 | captures/decision-workflow/dw7-3/local/hardware-dark-1920x1080.png | `7357df8c71dbcb9fc2f980279ba70955cfb35c5b5714047a79563c9b89398959` | `4c3497eaf0be1af355dcd3d71f91d3e616ca792391cf34a9d4e78fcd6bb9a307` |
| 26 | captures/decision-workflow/dw7-3/local/hardware-dark-2560x1440.png | `d9fa2a05968d69894a481cc0d49c8e5134593bd6afdbb848464055ff4cbff25c` | `b539aeacdaf102420ef7f86f3dde17d7b85bdac4f65bd124dd4a6a124d8c5ec6` |
| 27 | captures/decision-workflow/dw7-3/local/hardware-dark-390x844.png | `c19dc0220394cd086778f7484a07aed09d32f63979b7fd2faebc122efeb755f0` | `ebd7a785fba8b44ff5120df742f0338c7f830fc5ef8533c6ca86670f5059c27b` |
| 28 | captures/decision-workflow/dw7-3/local/hardware-light-1440x900.png | `1a4fe611ea8a88d3498ded85d62e95419e88971f5c5226bcb7486f4606ca245d` | `62b19ca0a72c5be773d05930c22327a53b99d8672fce778e969ac332be6637ce` |
| 29 | captures/decision-workflow/dw7-3/local/hardware-light-1536x864.png | `e667b4b55d59512471cf6ffae13b99e013aa9e8e169c1b38d09ba624c2f7be3d` | `b6f1d229f6fb8e2af70bf7df983d0eef8456e1c033612c99db961921ae0a24fa` |
| 30 | captures/decision-workflow/dw7-3/local/hardware-light-1920x1080.png | `794202f31ce3c0b3db845535fb9b28311fdcd6f75fd53e628f06285c818f9211` | `4c80f6d4ede4c4eec31103124b603fdabf10c58d3feb3b63f017fbda2fa77ecf` |
| 31 | captures/decision-workflow/dw7-3/local/hardware-light-2560x1440.png | `bd4bb2f5cca0d1abfed123eec8d7ac4b3a1bfccda968a45245a786a9e83f33a7` | `dba32e39046d73c512e08a4293eeeca2f36c0e14f7f6f7a6384964e2c4290e9a` |
| 32 | captures/decision-workflow/dw7-3/local/hardware-light-390x844.png | `07c666fe979842fe6d5147a5e68e6a4e119bf41416d15a5ace4bdcbd2fe0db81` | `135c52904cfc1f51c9caa12e751efac3700efebac834e7ae897f7f8041862184` |
| 33 | captures/decision-workflow/dw7-3/local/home-dark-1440x900.png | `4f557c56cad320436434e94804701164f75f43527456e5c4f210c57a404dde3c` | `e6e1a162d8d72370bf37af5d9db4a83ca535ab4ec285a8ba4f288abacee19e7e` |
| 34 | captures/decision-workflow/dw7-3/local/home-dark-1536x864.png | `165251fdae83174cd029080d7e84f769ec5d27f6e2143fdc5cc60a5832978107` | `787aee2d60a17b1e794fb9003b863dd5d9c175f964eb6247059a0be0014f958b` |
| 35 | captures/decision-workflow/dw7-3/local/home-dark-1920x1080.png | `c3cd3529275f0a7ddef040324b4850b6674e34c6e136025f7d25c42f09712e04` | `12515f8b32450f5528f3c6581e2bce54dfd713a1f54d704d54003665d38a1b9a` |
| 36 | captures/decision-workflow/dw7-3/local/home-dark-2560x1440.png | `50e3c22bbed74c3d8fa4530e5a431203c5ed63bdefddfd4a87114926514f7bdd` | `a1c9ee375f9f35ddb4cde5735cbfd55444b86f465433b004f1e2ddb105bea1cb` |
| 37 | captures/decision-workflow/dw7-3/local/home-dark-390x844.png | `b8411bc54feae5bf3f0c9e4100765b66bd6defac8c4337c442416febe91b66f8` | `9bafff07b40bae876b78bee064d1ec0bebc4815714bbf4f56959d750cdf8bcbd` |
| 38 | captures/decision-workflow/dw7-3/local/home-light-1440x900.png | `da220e2ba8dbcde743710bc3bdac29c827af78736ed3b53ad2d7ec6685c80cae` | `e41dd8d94cc5681ccd55c7dafac04fe2e284546fe9865157a1c0e587f76c8fdd` |
| 39 | captures/decision-workflow/dw7-3/local/home-light-1536x864.png | `a0b68635d17a9065f338f27057a1bb8868276616cbd69028571341a6a0fbef5f` | `b11fb850b4c9f672708b161ce912ce5ce528483c0a905ebba1558e227be71651` |
| 40 | captures/decision-workflow/dw7-3/local/home-light-1920x1080.png | `baeeb4bbcc5bb7a82e80318b327db629df04e853e4fd57646531fb42d225557b` | `50aa31b2a662b2aa15c7804b9fddd679cf2aae03e1523b4705e4f6b5e95c1504` |
| 41 | captures/decision-workflow/dw7-3/local/home-light-2560x1440.png | `f4823b54c6ba808fbe17eece5e57294cc40e5841ca2a5c214796c6bf43bde800` | `042c923f28686df11479f1667993f3ee7f2a7a5ff4bb7766fe1fcb05c958267e` |
| 42 | captures/decision-workflow/dw7-3/local/home-light-390x844.png | `b183835d29445fdae13688ce39a91bc3b50861c7e32f23d50e447779d889d16b` | `cdd6e1ecbb5e54cc53948041e107eb28ddcf1dade97a2066b9796ce02439f453` |
| 43 | captures/decision-workflow/dw7-3/local/improvements-dark-1440x900.png | `0f437714fc35aaf07c92b7a635d55ace9035c11020a40f3c14df9711f29ef830` | `a4607bb0bc6c8831fb5a4e468d1e281189226c1dd387a9a674724b0828d811fe` |
| 44 | captures/decision-workflow/dw7-3/local/improvements-dark-1536x864.png | `93e0037a080825e39a3688a82c7309f1000a6c1aaf6dd014b1aa7f48018a42fc` | `e8881afe998cab09c9f674d00fedf1409ce7134ac44b90cc9bed55b91c22facc` |
| 45 | captures/decision-workflow/dw7-3/local/improvements-dark-1920x1080.png | `c79f334cf41a352bdcec824c20274e8460d2b62e2094a5cd6986f449e2fce909` | `57c1407eb87ae80f1d4b853d26968b679a8279c91147e3489bb7a3229c0e4818` |
| 46 | captures/decision-workflow/dw7-3/local/improvements-dark-2560x1440.png | `8a885fb89a2ea48b4fb1bb66b4840128c3b1d881e3706dda55c97b51a49f57d6` | `c6f4f281aa1b5eeb96a92f9bfb6a2860436693c752abab9333bf7e0d347c2126` |
| 47 | captures/decision-workflow/dw7-3/local/improvements-dark-390x844.png | `f52f056399362f18fa135aface65939441b4ec030953fedfbfc3643e3cac2e45` | `45870196daed2a07f6088bf33c66113f3782d755e101facdde0a83991bbcd608` |
| 48 | captures/decision-workflow/dw7-3/local/improvements-light-1440x900.png | `0eed3d2718df808282a10bc7f2b0896a02ad272421fca8ec3bf0485d6b1ba59a` | `f3d8db3f50cd182d2a1bddf352abf38ad22b60720b98386b702abc2e1136d1dc` |
| 49 | captures/decision-workflow/dw7-3/local/improvements-light-1536x864.png | `071484a7288d2618e3ecb47e98c9edf4698ca1693414fc596ddc2e6f74dfe787` | `858c7244bdc51158dac8c09759d00dc7828e487e47fa6ca6f7c03003512cfd07` |
| 50 | captures/decision-workflow/dw7-3/local/improvements-light-1920x1080.png | `657de52836e6892b55b88f1d5e8cc5021574ff2bd4bf92278b563750fa0ce7eb` | `618af4931957029725ddc1ed7a0345488e94f47b3c4dbcf266894dce0a5acb80` |
| 51 | captures/decision-workflow/dw7-3/local/improvements-light-2560x1440.png | `600532dd0464a435e9d939852590444647574596ff35a8b8263c378cba596a20` | `72f18d3339c729e9f8c35a2da65e4a1fb5c5068a3339257c4925f29f71036c69` |
| 52 | captures/decision-workflow/dw7-3/local/improvements-light-390x844.png | `9bb1c800b9bf9522cd87baa60d3bd19419a48d5a40d15050cbb2a329d4ae8d1a` | `220f9b6809269625f64b82a7facc7674163294f14f7bf06bd5fc32531a083b26` |
| 53 | captures/decision-workflow/dw7-3/local/models-dark-1440x900.png | `f3a36c5cf9300698c766acea6b203a6e0e515b161a576d28eb217968e67d9c61` | `5ac977c1281875526d48f0fa3dfa815498d437e6b5395ba6764f82d3576679da` |
| 54 | captures/decision-workflow/dw7-3/local/models-dark-1536x864.png | `c0e41512c06305d87b147968a4e555cbdf1cf2266f3c6eeb3c6ad8511f153f3a` | `4bf03bc56bbaea812198fc32beaf32e489a3e4d7d79febab1254e790f543c10c` |
| 55 | captures/decision-workflow/dw7-3/local/models-dark-1920x1080.png | `7f964af883c0830a5487d64a20ded64a2478126310c8fca69d0f72f58c7c7858` | `9541f65e2cc7cf79bd7e6a60a18d0bd4a95df3266c9ce0c391ea775297bb9812` |
| 56 | captures/decision-workflow/dw7-3/local/models-dark-2560x1440.png | `2d0079cb655d8eb39d57192ff83f9c63b3cfc5ef053d0fc2558dc6a8e31a2d45` | `c91d1603e34f2ded823d63c8567a5da4043eb5d16b5b8780ee7aaf8bcd517ac8` |
| 57 | captures/decision-workflow/dw7-3/local/models-dark-390x844.png | `e5af39642f3a3bc233720cd0805dc158321e324bdaa0bc55a9aca3b39e33e2cb` | `46eaed4143dae5a2b7a7e9c70e57cdf262ee8186d0a0848238ee4e8d3c95e0e7` |
| 58 | captures/decision-workflow/dw7-3/local/models-light-1440x900.png | `c4118b596c638044bca2fb2a478bc31f45d67c06715ee9bf964d39805e38d57e` | `b34481c25734a96a5b78ea7eff6fe5ae9f2e29a7a435b0bc2e70470b90847ffd` |
| 59 | captures/decision-workflow/dw7-3/local/models-light-1536x864.png | `41c4fbf46c2c52f48b94109aa62a82120967d19c3591c4b7b576e2eb70dad832` | `21d152697ac1c129ac1821e17e99c75b2dfffcf301138116664bf14e3f16876a` |
| 60 | captures/decision-workflow/dw7-3/local/models-light-1920x1080.png | `9e4df6f666cd063d1645f8fff413f565c9baedebb5138e41ff3475b1f5f8e8db` | `a0ceb893b95cabf09c1c7a5444634b0387de252586fe48fe2eb1a8aff11b498c` |
| 61 | captures/decision-workflow/dw7-3/local/models-light-2560x1440.png | `b53da2a4a8e20f3c0daa4d7f6ed194ec93507d46d43e88714a5568a846e80643` | `49572780881e70ae1cad6f7dd83f2bdf51b3a646db8b2c621d92e97e4b8e364a` |
| 62 | captures/decision-workflow/dw7-3/local/models-light-390x844.png | `950ac7e55f0b487ced5b09491993898191ab3732319bb5d2086fc1c506db822e` | `0a985ee98fbc4b6cac5b151f13512b3334781290cdb349b1059f3ebe03697337` |
| 63 | captures/decision-workflow/dw7-3/local/workloads-dark-1440x900.png | `0fa901e6edfaaa325198ddff3763b5be377b53ae1b25790be0b14265acfb4f80` | `bc85fc3f3a35161140b904a2d0bb81052b9f25368300357920295f1e93768938` |
| 64 | captures/decision-workflow/dw7-3/local/workloads-dark-1536x864.png | `ac1b36ede09c56aa8c553d8ad2c52f7939cf2fe51ae25acd4f192d992e9f403e` | `e0f79153e11f1ad1263f4a218ed5d6df1b81302766b0379b2f13a4a530aeb2f8` |
| 65 | captures/decision-workflow/dw7-3/local/workloads-dark-1920x1080.png | `b6665642a60201b2320933745d68f5cb28aa9aff0ad45dd6eefe3f4c14fd492a` | `6fea226b76fdc237f7d8b643ba33f13c9dea8605dacd0be414abc7d8612daeaa` |
| 66 | captures/decision-workflow/dw7-3/local/workloads-dark-2560x1440.png | `65b12ad8b660125916f09fabf53fb773e05cb6dc47355b793743c466cc0f4660` | `cc9dae9486ce1ada160936a70e7a6fcca8bc8339c7c1152021b68741880e9101` |
| 67 | captures/decision-workflow/dw7-3/local/workloads-dark-390x844.png | `8d8687c26d175435a55d05572e3c6029ba7f198391a27aa4dbf1b78077c7e833` | `e44b0240e2517f0b41431767805883638464d52231464596e2ddd96b6dcd3165` |
| 68 | captures/decision-workflow/dw7-3/local/workloads-light-1440x900.png | `6512fdc15ba4937841eb4dd0536ce33503baa3313b23bdaf5a71e9581026a5bc` | `232a3fa5e453440562dd95c4abb04dcf6e463adc9125602574d7546625a47ae0` |
| 69 | captures/decision-workflow/dw7-3/local/workloads-light-1536x864.png | `9777803fe4db3fde8df223cef597601cd9739eb6c9bbd8afe99450432548f41a` | `7cc99bfc2639e1e7d802d60043ffe1f07ff5c28c730508bca2f2e4c3bf7274b3` |
| 70 | captures/decision-workflow/dw7-3/local/workloads-light-1920x1080.png | `ee24b90806be7698f10b348f4436d1c0d150b17862c5913046577e21cba27459` | `f521b134b88c808d7c00d493b579fee16c25fa75a1708f2c2fd3224628297d46` |
| 71 | captures/decision-workflow/dw7-3/local/workloads-light-2560x1440.png | `0497e5c59e9ad34e87b8a67a5840595a6529e3184435504952deae0aba81e23b` | `be47cad7fc8b4af30f6ab2eed2bbf7076794d85fc7db7dd8a209798672c41c26` |
| 72 | captures/decision-workflow/dw7-3/local/workloads-light-390x844.png | `a8119493d05e1631ba2a152990b40c37ece12deac84e24bc703a2c051b0b518d` | `471a6e80c30e47b9e9119692d44d73aa1d21b39712012d53f21be19c4c117fe6` |
| 73 | captures/phase2b-5-9/public/catalog-1440x900.png | `9bebcbaea6b2fb34ae9a5cf51ad8d8d29b320843d1fc002ed3d139ffd65fecdf` | `84eb1ba3476b818ee46e8d7f645cf93d777ceebd94fd630715b315b1a1a3a590` |
| 74 | captures/phase2b-5-9/public/catalog-1536x864.png | `1843750eded430bff382f4490ab2fe3f8d26f3265ff4cd28b7639391ab24e9ed` | `0c3b8575250d1a7b97e604da7ff447e7c855755cb4bc10da1a8f9c56808ac203` |
| 75 | captures/phase2b-5-9/public/catalog-1920x1080.png | `931fdca498098cefd5b2a4a90c326b82d068a0e300a0448811104b13bc2637dd` | `c662c4e0aaca5abb60dbe45989bdbfc3dff43f08669138ab4e467d3a9870900b` |
| 76 | captures/phase2b-5-9/public/catalog-2560x1440.png | `bb3fab4180aa020dd6690e23af1c871aad2af694bb5f5d9f5d19d0ad9e6d27dc` | `2d355fc55200603aa8e3fa3b0f03e0787fe72d9bbd65a9defb95f078bc2d37a3` |
| 77 | captures/phase2b-5-9/public/catalog-390x844.png | `bc5c5cf6928ff86794cce8d16947f253fca6f2c49e1ba24d2c98e14f23314eba` | `0956d5fd4cef5b1e9a64cf83cdc6f23703407a047846e2fd3806c521eb4ff452` |
| 78 | captures/phase2b-5-9/public/crossover-1440x900.png | `495a91f4c2366d7d0536220a7ec9b1781dbd43e964fba84528a79a8b77f95272` | `68d1154032897bc0c1fc9ff2e3cc57a063a7abd0d9716460470090b958cda75d` |
| 79 | captures/phase2b-5-9/public/crossover-1536x864.png | `7b193f8c16bbb1b8c1bdff5ded29ec01df4c77a38907cccbdc7c6f92864c2b5e` | `75b6cf0b0b5fa2bea1b03083dc790f8a4985e125423aa5ba702d620177af239d` |
| 80 | captures/phase2b-5-9/public/crossover-1920x1080.png | `0ed8bce3c67ca52d663050883d802ab139e284fe6b267b186305f0ff0209a4b6` | `293f95d8c69ec60926e06d95a711bcc3013ce8a9883ac0777c828cfc209fe1e5` |
| 81 | captures/phase2b-5-9/public/crossover-2560x1440.png | `75770c73acf3cf79707626450035bc45e804706acdbda966aaa38043e3c836c9` | `25fd2cd8d0bbf39ca9cf9225d6a7988a917162677c7c86bc4727674f2d8455a8` |
| 82 | captures/phase2b-5-9/public/crossover-390x844.png | `2c0c6868beffa739c4ecc8cb722eb9aced55ab3b22f851921f20fb33c6f6378b` | `363e448973dd4f1319ad29c608a1667c9e6c1b2db7aa5dac416f6b2ee8667d9f` |
| 83 | captures/phase2b-5-9/public/experiments-1440x900.png | `0f868b49c044bb487e8310415c54d33c9667f02e4283c784acc1bdfd099c41c1` | `78966cfec5d76724387b098a8cbd1e989de8b64a10ab0d320db55c65939728ed` |
| 84 | captures/phase2b-5-9/public/experiments-1536x864.png | `2b4d1601f24b4584308798ac3d69b507834e5f62fff10a6dd942112f28ff5056` | `9565bd62b440c1983c0a19730096d407057ce69bdb9b5134f1257fc5ad272a37` |
| 85 | captures/phase2b-5-9/public/experiments-1920x1080.png | `1fd159a9939c845c01610eeb79d10da4c9547536debd1aeb4ba63ac9227a9fe7` | `a21d47f07026c3e32234a098c11563cdd052265c2c85b842a9f9530f9f72fe43` |
| 86 | captures/phase2b-5-9/public/experiments-2560x1440.png | `3ad9a5a1ce4c2513fba626ed29d169f84e932b97d6f6d95926d43a98316db34d` | `48b82997d3c5a25e3690fbef6a4d428fd27c3a3e542efd0e3630e397564917c7` |
| 87 | captures/phase2b-5-9/public/experiments-390x844.png | `a25ff258771099110d3c470ac0f687cc08a3c62f2f48c231a95d5ccc19ed90cd` | `5d0a502e852b8ba2eaa26a0980a3431d1bfc533c48fc0eae13a6144b6a834520` |
| 88 | captures/phase2b-5-9/public/mix-1440x900.png | `a57db94faee19352ae9ed094b7e77e40ea7df19f9fbe9818c689772ca5777735` | `dd0d4c7a355894e3e1eabb054e9516cccde94e888ddf7e7802048d79226a6606` |
| 89 | captures/phase2b-5-9/public/mix-1536x864.png | `90c3ac2ae473d5345438d1271bdae54a61e29e731dcc07a1d99936181f2ada40` | `9157e276246dd85bab5cc77132dfd397a2d37556a398ddb479e338117b7f1aee` |
| 90 | captures/phase2b-5-9/public/mix-1920x1080.png | `8fe19407609a4216c8d18df07fe178b39900d6e02dca2500c4e92140b4a09f2d` | `7c691a4788b344e6f1f846292d2f88a9b2febcee63fa531e02457b11bfa49fd8` |
| 91 | captures/phase2b-5-9/public/mix-2560x1440.png | `cddd7a954325116b5a72fb12aba3bb0969a0689af158612ff43399e277c0783c` | `8728615d7a3ca44be86e42c8967d6b626ec8e000b06d977da35127f59a499afe` |
| 92 | captures/phase2b-5-9/public/mix-390x844.png | `14e8dbcb2a31f8cdbf93adf00636c0be99db5b784b0dc80eeff0ef7daa6d8ce9` | `754c99ded8f345336de6e9c597e69e6b4af3e408d825d1edd53b98745d6b5891` |
| 93 | captures/phase2b-5-9/public/report-1440x900.png | `147b05c80b7046189fc9925426e0b2511f4e44faee8334ff5b0953f10b086e9e` | `6ce2d0ed3ad6ccf2c40b87285947c3b4eea2be1778eab980f764b507eb513c4f` |
| 94 | captures/phase2b-5-9/public/report-1536x864.png | `9f4ad4c9e1488c4c231e98dcc0a1f92276334da077ade4a2c6265989325372c8` | `e252dad67e3cdd41e4cc7433e31e7cc572250ec284520ae437ddbe4c913d1429` |
| 95 | captures/phase2b-5-9/public/report-1920x1080.png | `9b50600c2ea5990857476ec07a9f2b68b2a52834dbb2855732c7f18d0cfd60f1` | `8578936b13d59124078ef21a6db6ee0b5a7b24f5f8e7552565be7ad5d0f1ebcf` |
| 96 | captures/phase2b-5-9/public/report-2560x1440.png | `4a3a3ab8238d298cda1ec5914da699e73daa59530d565a78ce5e0e98a245a59a` | `eafd36a572aab3151aad8d5a501bf3fabf2f17029cfdf63285ce2fff436fe1a6` |
| 97 | captures/phase2b-5-9/public/report-390x844.png | `67ea8a9db71f36769b390b7f6a001c8a4b54d13e156a08643bb2097fd26a058e` | `26992acb77d4f16d6367def9c50bf89013ede863d8ecde7e1fef0329bcd21d86` |
| 98 | captures/phase2b-5-9/public/summary-1440x900.png | `55b1e5d1d59e2b78c3c21891e93a49e16d962a8eb8b5dcb7c2b424da6077256f` | `31a5b08058d3cc680b21c205b9ee7d67ddf5575e379f7659c079577fd52f5add` |
| 99 | captures/phase2b-5-9/public/summary-1536x864.png | `5e3f7e4d264459def421a0e3923202761e4ab63a50c29fcf9374aa23ca2555b5` | `cdb7ee0f7f838ebc9d17e29b9177866715d52cb83df68f14cece8400c53458ca` |
| 100 | captures/phase2b-5-9/public/summary-1920x1080.png | `f212ec4a013819591dbf5b784db6690756899bbdf15d258217dfe633f01aa630` | `c1422183c3c82d556f5b7c8799f852017ac1ee1f7d9ee50f1aef6e1c2ed99c44` |
| 101 | captures/phase2b-5-9/public/summary-2560x1440.png | `8551f1163353229882c5d8af5aac03c5473b30b33b65128c01ce3796118f2d35` | `5a3f7a2bc85be4682238ec3b3b56c832e0765413f647cc6548456ac01d826a0d` |
| 102 | captures/phase2b-5-9/public/summary-390x844.png | `a7f72d76c45ee34168e401bb8a1a40156830be19cddfd73d57a427caaacad5a7` | `aa8974d7ad3a0d2e22b06911d788bb7807ff402d137543a3e3f05ddcf6333ad6` |
| 103 | output/playwright/dw-graph-empty.png | `dfea2d00bd2d6a3755c34284ec3a1231aad321623545e9c4cbb06ebc4a42d026` | `e68b633a3a0003061ec0c0688b840beba22172e6e04552f99607202bca909073` |
| 104 | output/playwright/dw-graph-ready.png | `866c33265026cff5a82e3250dc9cb37a6b1fb336ecc6fedd5a0385a314ce4fc4` | `f225d1aff8aaee49344828e2f8e69acfed01e71884c9f6da67fa203e55453deb` |
| 105 | output/playwright/dw-analysis-nav.png | `fb4fa547f5a3107a884b676555e28ada81fd056736d6939ef62cfb3b4f9f3eed` | `0c91918d5de6c65454e2c2fe40b5e014c9b6f478fc2a9f42db54b3aa7a25180d` |

## 읽은 소스의 SHA-256

| 소스 | SHA-256 |
| --- | --- |
| test/e2e/layout.spec.ts | `3c8afc9315fa14df9fb4b7b82d54859281b82edfce5e98e9abbbbc06b75c5662` |
| test/e2e/phase2a-carryovers.spec.ts | `de7f44fe5aa7941ec4bae337f7860f64598b0f22f590afbff5f2f29ba00b0ce9` |
| test/e2e/model-performance.spec.ts | `88e6bb5dfd285cb4d301725fd9727a777d0ab8135a3ab8ff69665e75b7abe0a5` |
| test/e2e/new-review.spec.ts | `64ec3ca6f89a397fe56370d52cfd650f9788349df0aa9ab158cbbd59d18325dd` |
| test/support/enterprise-ui-runtime-paths.ts | `6bc79d1aee2f7957e5b9c20ab119f2659eb88957a6b100da0a69d182a32ae7a3` |
| output/token-supply-chain-final-quality-20261013/fixture-stage.config.ts | `19bc22d16a731eb13a943043377480b7e55787fed655b1ce3a8976e92038d612` |
| output/token-supply-chain-final-quality-20261013/fixture-stage-runner.mjs | `6e87ae4a83f65bb200126dea6db8627d7a10db4512e50afcf9fbeae39301621e` |
| output/token-supply-chain-final-quality-20261013/fixture-suite-run.py | `36f8828aad6799c7ecd04d0cd65f41d963efac6410dc5fffe6b8b276a663e974` |
| docs/operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013/run-required-e2e.py | `e455404fa5625e992382a8bdb4da1bbc75fb50caca7b9aa647fc330eb6e17f21` |

다른 작업자가 후속 수리 중이므로 이 해시는 위 읽기 시각의 소스입니다. 이후 바뀐 파일을 이 조사에서 되돌리거나 조사자의 delta로 취급하지 않습니다.

