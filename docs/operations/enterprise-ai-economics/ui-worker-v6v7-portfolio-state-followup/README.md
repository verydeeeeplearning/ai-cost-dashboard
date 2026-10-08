현재 투자 승인·예산 GET을 UI에 연결하고 재방문 시 서버 권한·고정 상태를 다시 확인한다. 기존 GET 두 경로로 승인 한도·한도 사용·등록된 지급·잔여, 과거 사건과 현재 배정을 표시한다. 새 조합 개정 후 과거 승인 원본을 유지하고 과거 평가로 새 개정을 승인하지 못하게 한다.

구현 커밋: `5e697df2d2bc69f7f02e2ebc5e538f787ccf0e0d`. 변경5파일은 [changed-files.txt](changed-files.txt). 부모는 이 구현과 본 보고 커밋만 받는다. 공통 수신 전용 `24d37646b77db56f5ac97cb5894956aa5c605fbb` / `abcad5a55fcfdd6fa3c8c4eb189df2e1a7acebb9`는 부모 소유 checkpoint의 exact blob 수신이며 UI cherry-pick 대상이 아니다.

검증한 공통 checkpoint: `ddbd48ddd41d9ed704928b517e9b42772d67308a`(root/CSV8c3207b·support-charge120da38 포함). 실행 중 전달된 c1b1925f/3bfcc377은 수신·재검증하지 않았다.

- 실제 Chromium31시험 PASS.11화면×5폭55계측·nativeChrome200%11화면 PASS.
- 소유25파일110시험 PASS. 타입·아키텍처(1630 modules/8370 dependencies)·5파일 lint/format PASS. 기존 React nested-p 경고 원문 stderr 보존.
- 부모 원본 current portfolio read26시험 PASS. TC 실제 Next route-entry3시험 PASS. [verification-results.json](verification-results.json)에서 두 증거를 구분했다. 실제Next API HTTP/compiler 경로 UNRUN.
- 첫 전체30PASS/1FAIL과 강화시험 fixture label FAIL의 rawtrace/screenshot을 보존했다. GET 계약이 생겨 없어진 pending 기대값만 stronger oracle로 교체했고 test count31 유지.

[원래32기준](criterion-results.json) 수용 문구와 [J01~J10](journey-results.json) oracle는 최초 보고와 정확히 같다. 전체14PASS/12FAIL/6UNRUN 및 J6PASS/3FAIL/1UNRUN을 보수적으로 유지했다. 남은 복합 acceptance와 역사적 실패 판정이며 이번 browser 실패12개라는 뜻이 아니다. root/CSV/currentGET 반례 해소를 current_observed/remaining에 반영했다. official180 진행표는 수정하지 않았다.

남은 차이는 J01 전체 공개후보, J06 두 독립 승인·canonical source mapping·올바른 allocation 연결 전체 UI, J07 청구 비교 UI, J08 mockclone 전체 여정이다. 공통 fixed ledger/billing/support 계약은 존재하지만 해당 UI 소비/전체 검증이 남았다. 실제 실행 reader=null, commercial 모든 report/CSV·전체 키보드/상태 행렬·실제NextHTTP 및 고객 인수 미실행. [remaining-dependencies.json](remaining-dependencies.json)에 경계를 기록했다.

과거 소유 보고2021파일을 Git blob과 exact-byte 비교해 보존했다. 신규 raw evidence835파일/116952988bytes를 SHA-256/복사후 byte 대조했다. native persistent profile/cache와 수신 전 common backup은 보고에 중복하지 않고 output 원본에 남겼다. 실제zoom 계측/스크린샷과 확장 source는 보존한다.

소유port3192 세 서버 정상shutdown/exit0/listener0. 격리DB·원본output 보존. 첫 shutdown ack-file 기록은 close 전 출력폴더 생성 경합으로 실패했으나 shutdown 자체와 server journal/exit0은 정상 확인했다. 이후 두 ack는 mkdir후 기록했다. 다른 서비스·worktree·DB·credentials·외부발송·실제모델·배포 변경 없음.
