고정 TC CSV 후속 소유 구현과 공통 조립 인계

소스 커밋은 `8654ceb61de2179dcb026e5b68f92aaecf4d4a37`입니다. 기준 `5d9552131130aa0f23a382144ae3018e1a72fe97`, 전용 `enterprise-ui-v6v7`/`codex/windows-enterprise-ui-v6v7`에서 UI 소유 5개 파일만 변경했습니다. 공통 root/server-container/schema/SQL/Next wrapper와 다른 worktree는 수정하지 않았습니다.

기존 ExportedFile·EnterprisePostDownload를 사용하여 고정 TC의 full/restricted POST CSV를 Blob/anchor로 내려받습니다. 요청 직전과 파일 수신 뒤 현재 TC·고정 지문을 다시 조회합니다. full 권한이 회수되면 파일을 채택하지 않으며 새 조회·403·지문 오류·취소 시 이전 성공 파일과 금액을 비웁니다. 제한 메타 CSV는 명시 restricted 요청만 사용합니다. 서버 파일 export는 기존 idempotencyExempt이며 durable 재전송 파일 증거로 확대하지 않습니다.

검증은 소유 55개 파일의 209개 고유 시험 PASS, typecheck·소유 ESLint·lint:arch·소유 Prettier check PASS입니다. 새 CSV 시험은 9개입니다. 집중 시험 25개는 전체 209개에 포함되며 합산하지 않습니다. RED 5실패와 GREEN·원본 명령/log/JSON은 raw/에 동일 bytes로 보존했습니다. 이 후속의 API/UI 검증은 합성 fixture·mock adapter·jsdom 단위 검증이며 새 실제 브라우저 실행은 0회입니다. 안정적인 Host 단위 조립은 기존 ServerTcaPanel의 금액·CSV 제거를 확인하지만 canonical 공통 연결의 실제 브라우저 증거가 아닙니다.

앞선 실제 Next CF/shared R7 2PASS와 UX07 R3 1PASS는 각각 기존 ui-worker-counterfactual-shared-resource-browser 및 ui-worker-tca-lineage 보고에 보존되어 있습니다. 이번 보고는 기존 보고나 실패 이력을 변경하지 않습니다. 통합의 읽기 전용 HEAD `4ab5ff1fb09b596b8c5c1098b61b948f7c7826f8`에서 이전 소스/보고 4커밋의 수신을 확인했습니다. 후속 9개 단위 증거로 전체 180개 수용 기준을 상향하지 않았습니다.

canonical TC/CSV mount, EE-UX-08 fixed policy runtime, P02/P03/P06 공급상품의 기존 결정·원장·승인 연결은 아직 UNRUN입니다. 필요한 정확한 typed 파일·필드와 조립 사항은 connection-contract.md에 있습니다. 상위 Orchestrator와 통합 담당의 runtime closure·파일 경계를 받은 뒤 소유 UI를 이어 연결합니다. 새 브라우저는 통합 native 검증 일정과 저장량 사전 측정을 함께 조율한 뒤 실행합니다. 현재 신규 서버·브라우저·저장 guard를 시작하지 않았습니다.

수신 대상은 Orchestrator `01a11856-9de6-75b7-a70c-571e8d28803b`와 통합 `01a115b8-b66b-71c7-89b6-02a1af47d0b4`입니다. 현재 callable 도구에는 이 두 thread에 직접 보내는 기능이 없습니다. 이 로컬 인계 보고와 최종 반환을 통해 필요한 계약을 전달하며 외부 앱 메시지를 보내지 않았습니다.
증거 로그의 원본 CRLF와 마지막 빈 줄은 이 보고 전용 `.gitattributes`로 raw/ 내부에서만 보존합니다. 공통 Git 설정과 루트 `.gitattributes`는 변경하지 않았습니다.
