# 현재 인증 공유의 실제 브라우저·복원 검증

고정 출력에서 공유 참조 생성·조회·원본 다운로드·작성자 취소를 연결했습니다. 참조 URL은 새 권한을 주지 않습니다. 공유가 취소되면 공유 다운로드는404이고 receipt와 원본 파일·고정 실행은 보존됩니다. UI는 공유 endpoint의 현재 상태를 확인하며 receipt 직접 다운로드로 우회하지 않습니다.

실제 Chromium4시험은 2026-10-08T00:48:41.0659335Z~00:50:00.5800212Z exit0입니다. 반복 클릭/ESC/돌아가기/재방문/320px·현재 source 권리403·조직 자격404·익명401·등록 감사500 전체 rollback과 같은 명령 retry를 확인했습니다. 기존 S09/P01 출력5회귀는00:51:46.1496271Z~00:53:51.7616818Z exit0이며 actual PDF/CSV 원본 해시·현재 권리·제한 출력 고정·stale fingerprint409를 유지합니다.

초기 Chromium2PASS/2FAIL은 fixture stats GET의 ECONNRESET입니다. RED와 trace 원본을 .data/local-share-browser/red에 보존했습니다. 자신의 Node localhost server keep-alive를60초로 교정했고 새 DB에서 같은4시험을 재실행했습니다. 계측 API 오류를 제품 권한시험 PASS로 바꾸지 않았습니다. 일반 exec helper는 setup refresh 오류가 지속하지만 승인된 PowerShell 경로와 hidden native runner가 실제 성공했습니다.

정상 종료한 자신의 물리 PGlite DB를 다시 열어 production HTTP reader로 활성 공유200/원본 bytes, 취소 공유200(receipt:null)/download404, 기존 CSV 동일bytes를 확인했습니다. writer=false/rendererCalls=0이고 shares/events/receipts/artifacts/audit/completed-key counts가 읽기 전후 같습니다. [재개방](evidence/reopened-shares.json)과 [원본 CSV](evidence/reopened-original.csv)를 사용합니다. 실제 고객/실인증 검증은 아닙니다.

unit adapter15PASS, 현재 typed workload mapping29PASS, 전체 타입/전체lint(0errors,기존58warnings)/변경lint0warnings/arch1544·7777를 확인했습니다. 현재 build(01:05:15.1056614Z~01:06:37.7200268Z)/db:check141/static 현재95fe·보관a57/전체format도PASS입니다. 최신 전체coverage는 이어 실행합니다. raw 결과는 [manifest](evidence-manifest.json)로 실제 Git bytes를 검사합니다.

원문 oracle EE-MODEL-01/02/03·EE-DATA-02는 현재29시험의 명시 binding/분할 보존/타 조직·업무 거부/구형JSON·해시·결과·승인불변으로, C06은 현재 실제 출력5시험의 fingerprint409/새출력0건으로 PASS를 판정했습니다. 전체180은55 local exact PASS/125PARTIAL입니다. 시험수를 기능 수로 환산하지 않으며 전체55납품 완료를 선언하지 않습니다. 자동 원장 bridge, public/cache/첨부 경계 전체, 독립PG경합·남은여정·최신gate를 계속 진행합니다. CUSTOMER-01~05는 별도 보류입니다.

자신의3196 server는00:56:30.2120902Z exit0으로 종료했습니다. 다른 작업자 프로세스/DB/출력과 Desktop 원본을 수정하지 않았으며 Next가 추가한 설정만 대사하여 원래tsconfig bytes를 복원했습니다. 사용자의 완료조건부 main 반영 승인과 기존 운영DB 백업·복구 보류를 별도로 기록합니다.
