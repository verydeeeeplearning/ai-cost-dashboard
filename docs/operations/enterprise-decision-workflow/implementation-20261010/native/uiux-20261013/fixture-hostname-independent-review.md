# Fixture hostname 독립 읽기 검토

origin 담당의 6개 파일을 regression-repair-before.json의 원문과 대사했습니다. runtime hostname 단위 시험은 runtime-hostname-unit-before.json의 원문과 대사했습니다. 코드·시험·서버·빌드를 수정하거나 실행하지 않았습니다. 한국어 문체 스킬의 의미 보존 기준을 적용했습니다.

검토 범위에서 production origin 보호의 완화나 기존 380 ID·port·guard·shutdown 검사의 삭제를 발견하지 않았습니다. 실제 Next/custom fixture의 hostname 계약을 일치시키는 변경입니다. 이 판정은 소스 계약 검토이며 전체 브라우저 GREEN 판정이 아닙니다.

| 파일 | 원문 대비 확인 |
| --- | --- |
| fixture-suite-run.py | actual Next 플래그에 따라 localhost,custom에는127.0.0.1을 stage env에 명시합니다. 기존 stage/ID/port/고유 경로와 예산 guard를 바꾸지 않았습니다. self-check에 hostname/env/owner 계약 확인을 추가했습니다. |
| fixture-stage.config.ts | 브라우저 baseURL을 같은 enterpriseUiOrigin으로 구성합니다. stage hostname/Next flag/port와 현재 env 일치를 assert합니다. 기존 requiredCount380과 reporter·test 범위는 유지했습니다. |
| fixture-stage-runner.mjs | actual Next entry와 Next flag를 대사하고 기대 hostname 및 현재 env를 assert합니다. preflight URL과 CLI hostname이 같은 값을 사용합니다. localhost와127의 필요한 binding probe를 추가했으며 기존3300~3309 제한을 유지합니다. owner port/hostname/origin 및 Next/native witness 일치 검사가 추가됐습니다. 기존 SQL/container witness,종료30초·SIGKILL 실패처리,exit0/signal없음,export 종료단계와 같은DB 판정은 유지했습니다. |
| fixture-server-entry.ts | plan의 실제 stage/entry/root/port/hostname/Next flag를 현재 env와 assert하고 owner 증거에 port/hostname/origin을 추가합니다. 기존 webpack·tsconfig·root 보호를 삭제하지 않았습니다. |
| enterprise-ui-runtime-paths.ts | stage가 관리하는 hostname이 다른 config의 유효 fallback보다 우선합니다. port는 기존 검증 reader를 계속 사용합니다. hostname은 localhost/127만 허용하고 빈 값·외부 주소·port/scheme 포함·IPv6 및 잘못된 fallback을 거절합니다. managed stage의 host 누락/Next flag 불일치도 throw합니다. 비관리 실행은 명시 fallback 또는 기존 환경에 따른 기본을 유지합니다. |
| enterprise-ui-v6v7-server.ts | 같은 hostname/origin이 Next 생성,Node 요청 URL,custom Request 경계,실제 listen 및 상태 witness에 연결됩니다. 기존 handler·DB seed·journal·counts·fixture/application close·종료code는 변경하지 않았습니다. |

단위 시험의 기존 env 초기화에 hostname/Next flag/stage를 추가해 시험 간 환경 누출을 차단했습니다. 새 4개 시험은 actual Next localhost와custom127,다른 config의 유효 fallback보다 managed 값이 우선하는 동작,stage host 누락·mismatch,외부/빈/비정상 host 및 fallback 거절을 검증합니다. 기존 port/output/path oracle는 유지했습니다. 유효 fallback을 override하는 것과 잘못된 fallback을 거절하는 것을 분리했습니다.

읽은 run-4054556b-8488-403e-9812-eb630e08cb40/regression-hostname.log는3files38PASS입니다. production origin negative를 유지한 focused 실행이라는 부모 보고와 일치합니다. fixture-suite-run.py self-check 통과는 부모 제공 증거이며 이 검토에서 재실행하지 않았습니다. native/canonical의 원6 실패 oracle는 수정하지 않았고 이후 전체 GREEN에서 실제 저장·CSV·권리·계산 assertion까지 확인해야 합니다.

제품 origin/proxy/설치 Next는 이번 6개 diff에 포함되지 않습니다. production 보호 및 정규화 원인·보존 해시는 native-origin-fixture-root-cause.md와 담당 agent 보고를 참조합니다. 이 보고서는 제품 해시를 새로 전수 검증했다거나 Request.url 정규화 값을 런타임에서 직접 관측했다고 주장하지 않습니다.

검토상 추가 차단 사항은 없습니다. API/browser/preflight/Request/Next/listener/owner env 전파는 소스에서 일관됩니다. 실제 hostname binding·실제 응답·원380 및6개 실패 oracle의 완료는 부모의 재검증이 필요합니다.