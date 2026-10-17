# DA 새 검증 run의 정상 절차

이 문서는 부모의 실행 준비용입니다. 검토자는 공식 CLI의 status와 --help 및 원본 코드만 읽었습니다. start·advance·lock-plan·audit·craft·gate·finalize, 서버·시험·빌드·보호 파일 변경은 실행하지 않았습니다. 기존 run 20261013-140423-e6be는 DELIVERED_WITH_LIMITATIONS로 보존합니다.

## 현재 확인과 계승 범위

현재 DA 프로젝트는 저장소 root가 아니라 C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/presentation입니다. 현재 지문은 `fs-b25b4c7bb1eac1a8`이며 기존 delivery의 마지막 지문과 같습니다. 기존 craft는 fs-c2f034517239b4b9으로 기록됐으므로 raw status의 review.craft=PASS가 최종 delivery의 stale 판정을 없애지는 않습니다. 일반 judgment gate를 종료 뒤 다시 기록한 것도 최종 판정 갱신은 아닙니다.

CLI에는 reopen·resume·inherit·import·judge가 없습니다. start로 새 run을 만들고 --run을 모든 후속 명령에 명시해야 합니다. “judge”는 별도 검토자가 판단한 뒤 gate로 기록하는 절차입니다. global 인자인 --project, --run, --json은 하위 명령보다 앞에 둡니다.

원 frozen plan.json SHA는 `7a6610567172d2ebb2b00734830039c18dccdf0caa0dae629c68ae7bf397d4e0`입니다. project/acceptance.json SHA는 `13bb3df8b26ff74d68c045c9b4dd80b7cd7743268eddcac469bc342e23374ed5`로 bytes는 다르지만 파싱한 내용은 같습니다. DA 계획은 entry·추가 pages 5개·기계 시나리오 5개·너비 320/390/768/1440/1920입니다. UIX 78개 기준이나 기존 제품 64개 기준 전체를 대체하지 않습니다.

| 계승 대상 | 새 run에 남길 연결 |
| --- | --- |
| 종료 run과 제한 | ID, delivery/report SHA, stale 이유를 start 요청 및 decide에 기록합니다. 종료 기록을 고치지 않습니다. |
| frozen acceptance | 기존 run의 plan.json을 lock-plan의 읽기 입력으로 사용하고 새 plan의 해시를 대사합니다. |
| 현재 UX 명세 | project/brief.json과 ux-spec.json 경로·SHA를 decide에 연결합니다. start가 내용을 자동 수입하거나 검증하지는 않습니다. |
| 승인된 방향 | presentation/DESIGN.md, root DESIGN.md, docs/design/acp-token-supply-chain-optimizer/README.md를 연결합니다. 별도 direction-contract.md는 지정 위치에 없으므로 존재한다고 기록하지 않습니다. |
| 마지막 28/40 | 기존 critique 파일·SHA·대표 파일 지문과 EVID/critique-combined-final-copy.md, facts-final-current-confirmation.md를 연결합니다. 라이브 시각 상호작용 실패·지정 캡처 범위의 제한도 보존합니다. |
| carry minor | 긴 평가 날짜, 모바일 상단 안내, D02 소개 밀도와 201×35px 입력 4곳의 미해결 이력을 유지합니다. 새 run의 빈 finding 목록을 해결 증거로 쓰지 않습니다. |
| presentation 밖의 코드 | app/application/infrastructure/test는 최신 owned-source manifest와 실제 품질 원장으로 별도 대사합니다. DA 지문 밖입니다. |

## 현재 80GB 사실과 과거 준비 기록

storage-cap-80gb-approval.json의 사용자 답변은 “아예 80GB로 진행하자”이며 승인 시각은 2026-10-14T01:22:50.738405Z입니다. 현재 상한은 **80,000,000,000 bytes(decimal)**, 최소 여유는 17,179,869,184 bytes, maxFixtures=8, maxFixtureBytes=536,870,912입니다. 80GiB로 바꿔 해석하지 않습니다.

승인 파일의 읽기 대사 SHA-256은 `01437af0d721331a2f20aaac9cffe5f471221f3417659c181f8e27f307faa40e`입니다. 보고서 작성 뒤 재대사한 DA·Impeccable 입력 11개는 모두 작성 전 해시와 같았습니다.

기존 project/brief.json은 당시 48GiB 사실을 포함합니다. prepare-design.py와 resume-record.py도 최초 준비용 historical이며 **재실행하지 않습니다.** 종료 run의 원문과 기존 brief는 보존합니다. 부모는 새 run의 현재 사실을 별도 brief source로 작성해 원 brief SHA와 80GB 승인 파일을 연결하고, decide와 새 검토자의 읽기 자료에 그 경로를 명시해야 합니다. 예를 들어 EVID/brief-design-reverification-current.json이라는 새 입력 파일에 원 brief를 계승하되 현재 저장 조건의 출처와 적용 시점을 추가합니다. 이 파일은 아직 생성하지 않았습니다.

새 reviewer가 기본 brief.json만 읽으면 과거 48GiB를 현재 사실로 오해할 수 있습니다. 부모는 현재 brief source를 명시적으로 읽게 하고, 결과에 “기존 brief는 당시 기록, 현재 저장 조건은 80GB 승인”이라고 구분해야 합니다. 방향·과업·고객 연결 보류는 바꾸지 않습니다. 이 문서는 현재 실행 중인 부모의 380 E2E를 완료했다고 기록하지 않습니다.

## start → lock-plan → audit

다음은 부모가 실행할 실제 PowerShell 인자입니다. 꺾쇠 부분은 실제 반환값으로 채워야 합니다. 경로 기준 폴더와 상대 경로를 나눴으며 보호 run 파일에 대한 쓰기 명령은 없습니다.

```powershell
$daRuntime = 'C:/Users/aquap/.codex/plugins/cache/design-autopilot-local/design-autopilot/0.3.1/runtime/da.py'
$daProject = 'C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration/src/presentation'
$daRecords = Join-Path $daProject '.design-autopilot'
$daFrozenPlan = Join-Path $daRecords 'runs/20261013-140423-e6be/plan.json'
$daPriorCritique = Join-Path $daProject '.impeccable/critique/2026-10-13T23-08-38Z__enterprise-portfolio-choice-selector-tsx.md'

python -B $daRuntime --project $daProject --run 20261013-140423-e6be --json status
python -B $daRuntime --project $daProject --json start --stack existing --request '승인된 현재 UI/UX의 재검증입니다. 종료 run 20261013-140423-e6be, 원 frozen acceptance, ACP 방향, 마지막 28/40 A/B와 minor 7건을 보존합니다. 새 run에서 stale craft를 대사하며 현재 80GB 승인과 별도 brief source를 연결합니다.'
$daNewRun = '<start 응답의 실제 run_id>'
python -B $daRuntime --project $daProject --run $daNewRun --json skills --mode operate --motion --existing-ui --record
python -B $daRuntime --project $daProject --run $daNewRun decide --topic '현재 사실과 이전 검증 계승' --choice '기존 ACP 방향·frozen 과업·minor 이력 유지' --why '종료 run 20261013-140423-e6be는 유지합니다. 원 plan SHA256 7a6610567172d2ebb2b00734830039c18dccdf0caa0dae629c68ae7bf397d4e0와 현재 UX/DESIGN SHA는 design-reverification-procedure.md에 기록했습니다. 현재 저장 조건은 storage-cap-80gb-approval.json의 80,000,000,000 bytes이며 기존 48GiB brief는 당시 기록입니다. 별도 현재 brief source를 연결해 읽습니다.'
python -B $daRuntime --project $daProject --run $daNewRun advance BRIEF_READY --reason '기존 brief와 별도 현재 사실 source를 대사했습니다. 새 제품 범위를 만들지 않습니다.'
python -B $daRuntime --project $daProject --run $daNewRun advance UX_SPEC_READY --reason '기존 UX 명세와 원 frozen 과업을 계승합니다.'
python -B $daRuntime --project $daProject --run $daNewRun advance DIRECTION_LOCKED --reason '기존 승인된 ACP 체계의 재검증이며 새 방향 선택·구현 변경이 없어 후보 비교를 생략합니다. presentation/DESIGN.md·root DESIGN.md·ACP 설계를 계승합니다.'
python -B $daRuntime --project $daProject --run $daNewRun --json lock-plan $daFrozenPlan
python -B $daRuntime --project $daProject --run $daNewRun advance IMPLEMENTED --reason '기존 구현을 현재 검증 대상으로 선언합니다. 원 구현 전 고정 계획의 이력을 보존하며 검사 조건을 바꾸지 않습니다.'
python -B $daRuntime --project $daProject --run $daNewRun --json audit --scope main
python -B $daRuntime --project $daProject --run $daNewRun --json status
```

decide의 why에는 부모가 실제 만든 현재 brief source 경로와 SHA를 추가합니다. 새 방향을 고르는 절차가 아니므로 승인된 계약을 읽고 사유를 기록하는 기존 화면 생략 전이를 사용합니다. advance는 명세 파일을 만들어 주거나 내용의 사실성을 검사하지 않습니다.

원 plan의 entry는 http://localhost:3201/enterprise/synthetic-server/screens/portfolio입니다. 부모가 같은 현재 구현의 소유 fixture를 준비한 뒤 audit를 수행해야 합니다. start의 새 스냅샷과 audit 증거도 80GB 저장 예산·명시적 소유 실행 절차 안에서 생성합니다.

다른 포트를 쓰면 새 run lock 전의 별도 plan 입력 사본에서 entry·pages·모든 scenario.start의 origin만 같은 소유 포트로 바꾸고 원본/사본 SHA 및 경로·선택자·과업·너비 불변을 기록합니다. frozen 원문은 수정하지 않습니다. **audit --entry를 포트 변경 수단으로 쓰지 않습니다.** RunAudit._plan은 --entry가 있으면 pages=()로 바꿔 추가 화면 검사가 빠집니다.

명령 실패 뒤 다음 mutation으로 진행하지 않습니다. audit exit 0은 모든 게이트 PASS와 같지 않으므로 실제 FAIL/ERROR·미실행을 확인합니다. main audit가 IMPLEMENTED→VERIFIED 전이를 수행하며 별도 advance VERIFIED로 검사를 대신하지 않습니다.

## audit → craft

기존 마지막 critique는 frontmatter에 28/40, P0=0, P1=0, Method: dual-agent를 기록합니다. 대표 파일 portfolio-choice-selector.tsx의 지문은 현재 실제 SHA와 같은 `316c940d31e427b7a3facc7479f3fd7b8fc72a2e5f32bf02bf5338a73cc19431`입니다. 다음은 검증한 실제 절대 경로 인자에 연결된 CLI입니다.

```powershell
python -B $daRuntime --project $daProject --run $daNewRun --json craft --scope main --critique $daPriorCritique
python -B $daRuntime --project $daProject --run $daNewRun --json evidence --kind critique --scope main
```

RecordCraft는 IMPLEMENTED/VERIFIED/REPAIRING에서만 허용하며 대상이 프로젝트 안인지, target_fingerprint가 현재 bytes와 같은지 검사합니다. 새 run에 critique evidence와 현재 presentation revision을 기록합니다. 평가 기준은 70%·P0 0입니다. CLI exit 0뿐 아니라 review.craft=PASS와 실제 reason을 확인합니다.

이는 **기존 28점 평가의 현재 동일 대상에 대한 재등록**이며 새 A/B 평가가 아닙니다. 마지막 A/B의 현재 소스 대사, 최신 owned-source 해시, 새 audit 캡처가 같은 평가 범위와 상태인지 부모가 확인해야 합니다. 평가 날짜와 등록 날짜를 나눠 보고합니다. 대표 파일만 같은 것으로 다른 표시·공통 CSS·자료 조건까지 새 평가를 했다고 주장하지 않습니다.

새 audit가 다른 상태를 드러내거나 마지막 코드 변경 뒤의 평가라는 연결을 입증하지 못하면 기존 파일을 재등록하지 않고 현재 소스에 대한 새 Impeccable A/B critique를 수행합니다. 기존 28점은 이력으로 연결하고 새 점수를 28로 강제하지 않습니다. 이는 공식 스킬의 “마지막 코드 변경 뒤 audit와 critique” 조건입니다. A/B에는 기존 점수나 상대 평가·detector 결론을 미리 주지 않고 공통 제품·명세·승인 방향·현재 화면을 줍니다.

Impeccable critique는 AI 평가를 자동 실행하는 단일 CLI가 아닙니다. SKILL.md와 reference/critique.md에 따른 독립 A/B·detector·브라우저 확인·합성 보고를 먼저 수행하고 공식 Windows launcher로 결과를 저장합니다. 부모가 새 평가를 수행할 경우의 실제 저장 인자는 다음과 같습니다.

```powershell
$impeccableLauncher = 'C:/Users/aquap/.agents/skills/impeccable/scripts/impeccable.cmd'
$daCritiqueTarget = Join-Path $daProject 'enterprise/portfolio-choice-selector.tsx'
# cwd=$daProject. 해당 세션에서 아직 수행하지 않았다면 context를 1회 호출합니다.
& $impeccableLauncher context --target $daCritiqueTarget
& $impeccableLauncher critique-storage slug $daCritiqueTarget
# 아래 값은 실제 새 A/B 결과로 채웁니다. 자리표시자를 그대로 실행하지 않습니다.
$env:IMPECCABLE_CRITIQUE_META = '{"target":"현재 S·D02·X01 및 공통 화면","total_score":<실제점수>,"max_score":<실제최대>,"na_heuristics":"","p0_count":<실제P0>,"p1_count":<실제P1>}'
& $impeccableLauncher critique-storage write $daCritiqueTarget '<실제 새 본문 절대 경로>'
$daCurrentCritique = '<write가 실제 반환한 결과 절대 경로>'
python -B $daRuntime --project $daProject --run $daNewRun --json craft --scope main --critique $daCurrentCritique
```

저장만 수행해 과거 점수를 새 점수로 바꾸는 것은 새 critique가 아닙니다. 단일 맥락이면 DEGRADED를 남기고 craft는 NOT_RUN 제한을 유지합니다. 새 평가의 질문은 기존 사용자의 승인·carry 범위를 우선하며 새 결정이 필요한 경우에만 원 절차를 적용합니다. 이 조사에서는 새 평가·저장 명령을 실행하지 않았습니다.

## carry minor → 현재 judgment → finalize

새 run은 기존 findings·confirmations를 자동 계승하지 않습니다. audit가 작은 입력 4곳을 다시 발견하면 새 m- IDs로 기록됩니다. 기계 finding은 수동 fixed/verified로 바꾸지 않습니다. 재현이 없다는 이유만으로 이전 open 문제를 해결됐다고 하지 않고 현재 캡처·크기로 대사합니다.

긴 평가 날짜(r-1), 모바일 상단 안내(r-2), D02 소개 밀도(r-3)는 현재도 미해결이면 새 finding에 연결합니다. 새 audit/reviewer가 이미 같은 문제를 기록했으면 중복 add하지 않습니다. 새 run의 실제 evidence ID를 사용하며 이전 ev IDs를 복사하지 않습니다.

```powershell
python -B $daRuntime --project $daProject --run $daNewRun decide --topic 'carry minor' --choice '미해결 7건의 상태를 현재 대사해 남깁니다.' --why '기존 날짜·모바일 안내·D02 밀도 및 201x35px 입력 4곳은 수리 완료로 표시하지 않습니다. 새 audit/finding ID와 현재 캡처를 연결하고 중복 기록하지 않습니다.'
python -B $daRuntime --project $daProject --run $daNewRun finding add --scope main --dimension craft --severity minor --claim 'S와 X01의 긴 평가 날짜 라벨이 반복 비교를 늦춥니다. 이전 r-1을 계승합니다.' --impact '반복 비교에서 평가 구별 시간이 늘어납니다.' --fix 'impeccable clarify: 날짜 요약과 정확한 원문 상세를 함께 제공합니다.' --evidence '<새 run의 실제 현재 캡처 또는 critique ID>'
```

r-2/r-3도 같은 원 claim·영향·수리 방향으로 기록합니다. carry는 미수리 상태를 남기는 선택이며 severity 하향이나 해결 표시가 아닙니다.

최신 새 run의 캡처를 직접 본 별도 reviewer가 review.task-fit/facts/consistency/copy/motion을 판단합니다. design-reviewer.md 및 review-rubric.md가 원본입니다. 별도 codex exec 호출의 DA 전체 명령에는 --run $daNewRun을 포함하며, 결과는 project/reviews의 새 파일로 작성합니다. 별도 프로세스를 실행하지 못하면 공식 대체 절차와 한계를 기록합니다.

```powershell
python -B $daRuntime --project $daProject --run $daNewRun --json evidence --kind screenshot --scope main
python -B $daRuntime --project $daProject --run $daNewRun --json findings --scope main --open
# 각 항목은 실제 판단으로 채웁니다. PASS를 미리 적용하지 않습니다.
python -B $daRuntime --project $daProject --run $daNewRun gate review.task-fit PASS --scope main --reason '<현재 과업 근거와 제한>' --evidence '<새 유효 증거 ID>'
python -B $daRuntime --project $daProject --run $daNewRun gate review.facts PASS --scope main --reason '<현재 사실 표시 근거와 제한>' --evidence '<새 유효 증거 ID>'
python -B $daRuntime --project $daProject --run $daNewRun gate review.consistency PASS --scope main --reason '<현재 화면 일관성 근거>' --evidence '<새 유효 증거 ID>'
python -B $daRuntime --project $daProject --run $daNewRun gate review.copy PASS --scope main --reason '<현재 한국어 문구 근거>' --evidence '<새 유효 증거 ID>'
python -B $daRuntime --project $daProject --run $daNewRun gate review.motion PASS --scope main --reason '<현재 움직임·감소 설정 근거와 범위>' --evidence '<새 유효 증거 ID>'
python -B $daRuntime --project $daProject --run $daNewRun --json status
python -B $daRuntime --project $daProject --run $daNewRun --json evidence --scope main
python -B $daRuntime --project $daProject --run $daNewRun --json findings --scope main --open
# 현재 source_revision·plan 무결성·증거와 실제 게이트를 대사한 뒤 한 번만 실행합니다.
python -B $daRuntime --project $daProject --run $daNewRun --json finalize
python -B $daRuntime --project $daProject --run $daNewRun --json status
```

부족은 FAIL, 불확실은 NOT_RUN입니다. motion NOT_APPLICABLE --reason '움직임 없음' --optional은 실제로 움직임이 없다고 확인한 경우에만 사용합니다. review.craft는 gate로 기록할 수 없으며 axe/hygiene/core-task/console/capture는 audit만 기록합니다.

audit·craft·judgment 사이의 presentation 코드 변경은 현재 지문으로 재검사해야 합니다. 증거 저장 폴더와 최상위 PRODUCT.md/DESIGN.md는 지문에서 제외되지만 app 등 바깥 계층은 별도로 대사해야 합니다. 기록 파일 생성과 코드 변경을 혼동하지 않습니다.

새 audit에서도 reference-input/public-reference의 ‘자료 근거’ 2건이 남으면 business-confirmation-pending 제한이 남을 수 있습니다. minor는 runtime의 info이므로 그 자체로 stale를 만들지는 않습니다. 새 결과에 evidence-stale이 없고 남은 이유가 현재 실제 제한이라면 **stale craft 기록 제한 해소**와 **사업 확인·minor의 잔여 제한**을 구분해 보고할 수 있습니다. DELIVERED를 얻으려고 확인 표시·minor를 지우지 않습니다.

## 원본 보호와 완료 경계

보호 hook은 apply_patch 본문 전체에서 보호 폴더 문자열을 검사하므로 첫 보고서 저장 시도도 예시 문자열 때문에 차단됐습니다. 실제 보호 파일 변경은 없었고, 아래 파일 표는 기준 폴더와 상대 경로를 분리해 표시했습니다. 이 문서의 쓰기 대상은 승인된 EVID/design-reverification-procedure.md 한 파일입니다.

새 run의 manifest/plan/delivery/report와 기존 원본 SHA를 각각 보존합니다. 종료 run과 스냅샷을 수동 편집하거나 재-finalize하지 않습니다. 새 CLI 결과도 UIX 78개·기존 제품 64개·전체 품질·고객 검증·운영 완료를 대신하지 않습니다.

다음 표에서 “.design-autopilot → runs/…”는 presentation의 .design-autopilot 기준 폴더 아래 runs 상대 경로를 뜻합니다.

| 읽은 원본 | SHA-256 |
| --- | --- |
| src/presentation/.design-autopilot → runs/20261013-140423-e6be/manifest.json | `d8522052e7703ea12f9ecf5a415a0508cece59397659de1c901f098e2453b3c9` |
| src/presentation/.design-autopilot → runs/20261013-140423-e6be/plan.json | `7a6610567172d2ebb2b00734830039c18dccdf0caa0dae629c68ae7bf397d4e0` |
| src/presentation/.design-autopilot → runs/20261013-140423-e6be/delivery.json | `c05907ef2232f2bbb9053cb3bee4a77e95a33b81c5da1bd9e4cb9e7db8fcfdf2` |
| src/presentation/.design-autopilot → runs/20261013-140423-e6be/report.html | `c92eec0e616a10e1ff91b4fe8e7835831ed15a43607c464098b4e96977a72b1b` |
| src/presentation/.design-autopilot → runs/20261013-140423-e6be/gates-main.json | `05d881a7938f0aa1f4f7aaa794b018804b83a24a9fe06cb5928ef3a08d0a1b8e` |
| src/presentation/.design-autopilot → runs/20261013-140423-e6be/findings-main.json | `2b3de977fe764eff4e171130a0ece2a5ec1d5aa38a892bf27e83cb6131c9b729` |
| src/presentation/.design-autopilot → runs/20261013-140423-e6be/decisions.jsonl | `1b7f986cca035555c416e82ba383d747ed328dc990c3f50a06e83d1f6cb8549a` |
| src/presentation/.design-autopilot/project/brief.json | `3c39772285aaa3b3c911e91afebd83a8e4598a555e7f414f559b42d7ea9b5bb6` |
| src/presentation/.design-autopilot/project/ux-spec.json | `31a0b544986c40c1e9f63a4236bbe55adaf8a190838eb59f9d16ce6eccbb7abc` |
| src/presentation/.design-autopilot/project/acceptance.json | `13bb3df8b26ff74d68c045c9b4dd80b7cd7743268eddcac469bc342e23374ed5` |
| src/presentation/DESIGN.md | `a7cb95177ccb50d016ccd2c1a7a16c7dc337027bf86901ed64e1624f44fa4a50` |
| DESIGN.md | `918227689cf03e8cefdfd70f7b39ad40815c862269f1a05de4a150fcacd6c89e` |
| docs/design/acp-token-supply-chain-optimizer/README.md | `dd387fbc45d104368c4bffd95f7140289cbe3c5f09a974bb7d8e4249ffb81e93` |
| src/presentation/.impeccable/critique/2026-10-13T23-08-38Z__enterprise-portfolio-choice-selector-tsx.md | `fc89b0f8d487ec1143688965e032a412d3c544ce61e7e168b79b18a4eb953855` |
| src/presentation/enterprise/portfolio-choice-selector.tsx | `316c940d31e427b7a3facc7479f3fd7b8fc72a2e5f32bf02bf5338a73cc19431` |

명령 근거는 plugin runtime presentation/cli.py:436 이후 인자 정의, application/use_cases.py의 StartRun·RunAudit·RecordCraft·SetJudgmentGate·FinalizeRun, domain/state.py·plan.py·verdict.py, design-autopilot/design-review SKILL.md, Impeccable reference/critique.md입니다. 이 보고서는 실행 준비이며 mutation 성공 증거가 아닙니다.

