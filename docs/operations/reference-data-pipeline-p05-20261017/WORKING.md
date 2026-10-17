# P05 계속 진행

2026-10-17 사용자가 이 채팅에서 계속 작업하도록 지시했습니다. 운영 반영·환경 변경·고객 연결과 추가 push·배포를 실행하지 않습니다.

- 기존 실패 계약 2건은 선택 실행에서 2건 통과했습니다. 실행 `5190e6b1-ee72-4429-9c73-97f94bee40a7`, Vitest 71.60초, 나머지 29개는 선택 밖 미실행입니다. 두 시험 파일은 실행 전후 같았습니다. 전체 소스는 별도 작업 6경로가 달라 전체 고정 게이트 통과로 표시하지 않습니다. 저장 후검사 118,303,254,933바이트·guardStopped=false·후검사 오류 없음입니다.
- 두 계약에 미확인 값의 정확한 반환과 새 단위 대응 개정만 계산/과거 개정 보존, 권리 회수의 정확한 HTTP403/code와 명시적 재검토 후 같은 CSV 복구 검사를 추가했습니다. 새 `contract-recovery` 실행을 시작했으며 결과는 아직 없습니다. 원래 제한 시간·권리·금액·해시 단언을 유지합니다. 새 제품 결함을 RED로 재현한 변경으로 기록하지 않습니다.
- 현재 Playwright 목록은 기존 380개 ID와 정확히 같고 누락·추가가 없습니다. 확인 ID `7816b452-52fc-4d80-a7cf-091ddd6e613a`, 19개 전용 fixture 문맥을 유지합니다. 목록 대조이며 E2E 실행 통과가 아닙니다.
- 기존 P05 원문 6개의 manifest SHA가 모두 같습니다. 전역 format을 실패시킨 실제 시작·종료 원문 JSON 2개만 기존 원문 보존 정책에 따라 formatter 대상에서 제외했습니다. 새로 저작한 JSON은 계속 형식 검사를 받습니다.
- 실제 Next fixture 진입점 3개에서 기존 root webpack hook을 먼저 호출하도록 연결했습니다. 고정 ordinary workspace의 filesystem-cache=false를 유지하면서 기존 실제 HTTP 주입을 적용할 목적입니다. 최종 E2E에서는 컴파일 산출물과 캐시 생성을 직접 확인해야 합니다. root Next 설정·기존 빌드·DB를 수정하지 않습니다.
- 사용자가 다른 채팅과 조율하는 메시지 발신을 승인했습니다. 고객 시연 보완 채팅에 common ordinary build/light/static/전체 coverage/플랫폼 E2E를 중복 실행하지 않게 조율을 요청했습니다. 저는 계약·보존 회귀와 기존 380개 E2E 준비를 맡습니다. 무거운 DB·빌드·부하는 소유 실행의 상태를 확인해 순서대로 진행합니다.

기존 129/136개 P05 소유 파일은 이전 원문과 같습니다. 바뀐 7개는 공통 Enterprise UOW, package/journal, 계획, 시연 target reader, TCA panel, 저장 fixture입니다. 새 전체 품질 게이트 결과와 테스트한 소스 지문을 따로 대조해야 합니다. P05는 미완료입니다.

## 10:32 KST 후속

보강한 두 계약은 `38122797-195a-4a3f-a8a9-565d12a0f570`에서 모두 통과(2/2, 선택 밖29)했습니다. 79ff 실행의 CSV 실패는 제가 추가한 단언의 `body.error.code` 위치가 공통 응답 계약과 달랐던 시험 오류였으며 `body.code`와 `retryable=false`로 바로잡았습니다. 제품의 권리 차단·상태 코드는 바꾸지 않았습니다. 최종 선택 실행에서는 새 개정만 계산/과거 개정 보존, 권리 명시 재검토 후 같은 CSV 복구까지 확인했습니다. 외부 guard 종료0/후검사118306318833B/오류없음입니다. 공유 DB 소스3경로가 달라 원래 wrapper 전체 종료는source-check정책상1이며 전체 소스고정 통과가 아닙니다.

기존 fixture-suite-run.py에 `--workspace-build`를 추가했습니다. 성공한 runtime=null ordinary 빌드의 입력·기본설정·생산artifact/hash를 검사하고 같은 고정 src/test를사용합니다. 공개380개 ID와 기존19문맥·권리/금액·시간제한/종료조건은 그대로이며 새개발dist/DB만생성합니다. outer120GB/여유16GiB/서버1GiB예약·8fixture상한은유지합니다. mutable tsconfig/nextenv만실행전원문보관후정확히복원합니다. 디스크webpackcache실측0과검사누락거부도aggregate조건에포함합니다. 자가검사와구문검사통과, 실제새workspace실행은ordinary준비후수행합니다. 실패/주입fixture/범위밖workspace는거부하며 실제production03도ordinary로쓰지못함을확인했습니다.
