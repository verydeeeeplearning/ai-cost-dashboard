# 독립 후속 작업과 공통 소유권

기준 HEAD는 `d367d566d0f443f9a2e8aa7719015431cd2169f2`다. 부모가 기존 담당자에게 아래 두 작업을 배정했다. 이 문서는 새 세션 생성이나 실행 완료를 뜻하지 않는다. 워커의 실제 명령 결과와 로컬 커밋을 수신한 뒤 검증한다.

| 배정 담당 | 기준선 | 허용 변경 | 검증 대상 |
| --- | --- | --- | --- |
| 기존 observations 담당 | d367d56의 별도 새 worktree | 신규 owning test/fixture/report만 | observation·actual·Economic1·operating·demand·redeployment application 경계 |
| 기존 evidence 담당 | d367d56의 별도 새 worktree | 신규 owning test/fixture/report만 | evidence·access·audit application 및 infrastructure 경계 |

공통 source/계약/UoW/composition/schema/번호 SQL/journal/snapshot/backup/감사 사전/공식 원장은 통합 담당만 변경한다. 각 워커는 고유 DB·포트·작업폴더를 사용하고 다른 세션의 프로세스를 종료하지 않는다. 기존 dirty 변경을 보존한다. 의존성은 필요한 경우 로컬 cache의 offline/frozen lockfile로만 준비하고 환경파일·.data·.next를 복사하지 않는다.

Native 전체 회귀는 35f28ba에서 6738 PASS/2 SKIP/0 FAIL이나 coverage gate exit 1이다. application 88.0286%, infrastructure 79.8864%다. 부족 분기 180/12는 당시 분모 기준이며 d367d56 이후 source 추가를 포함한 최종 회귀에서 다시 계산해야 한다. owning 경계 시험은 기능 완료 수로 환산하지 않는다.

## 준비된 UI 연결 계약

UI 58d1013은 321476e에 통합됐다. 현재 report factory·5 Next·실제 A4 PDF는 9db8348, portfolio current-decision GET은 5979653, 실제 PF-Q4/P01은 d367d56에 있다. UI 후속 담당은 아직 이 문서에서 배정하지 않는다. 부모가 배정하면 reviews client/panel·S08 현재 선택·P01/S09 browser·소유 test/support/enterprise-ui-server.ts 범위로 연결할 수 있다.

PDF helper의 response.text()는 arrayBuffer의 원본 bytes 전달로 바꿔야 한다. Node 응답 SHA는 원본 bytes로 계산해야 한다. 공통 server composition/UoW/schema/SQL 소유권은 유지한다. binary download·권리 회수·저장/재방문·뒤로가기·200% 확대를 실제 Chromium으로 확인한다.

## 영속 내보내기 계약

`src/application/enterprise/ports/enterprise-review-export.ts`와 `durable-review-exports/api-contract.md`는 별도 ExportUoW·receipt/artifact·hash·권리·논리 명령 계약이다. 통합 담당이 command/factory/repository/0037/strict backup/3Next를 연결해 로컬42시험과 actual production build를 검증했다. 기존 read-only ReviewUoW는 확대하지 않는다. 새 저장 endpoint의 화면 연결·로컬 공유 취소는 후속이다. 기존 인증·권리로 보호한 로컬 mock 참조만 허용하며 실제 token/grant/외부 발송은 이번 승인 범위 밖이다.

55개 작업과 180개 기준은 실제 공개 자료/합성 자료/로컬 DB/브라우저/실고객 경계를 나눠 기록한다. CUSTOMER-01~05 보류를 mock 기능 미구현의 사유로 사용하지 않는다.


0037 durable export는a86793b로 통합했고 두 test worker 후속도67d350f까지 모두 통합했다. 0038 local share는 공통 owner의 별도 작업이며 UI는 공유 API를 임의로 추측하거나 공통 코드를 수정하지 않는다. 최신 whole coverage는 두 delta를 합산하지 않고 동일 최신 source의 native 결과로 다시 판정한다.
