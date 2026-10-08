실제 Next TCP 독립 검증 결과

- baseline: d4b44b63c33f37fb3ab61cac283b50d81ad7423a
- Next 16.3.6, 실제 compiled App Router catch-all → 기존 typed factory → 제품 UoW/repository → 전용 migrated disk PGlite.
- 포트 3181은 소유 listener 127.0.0.1, client origin http://localhost:3181을 사용했습니다.
- 최종 Vitest 8 PASS / 0 FAIL / 0 SKIP, exit 0.
- decision create/revise/preview/freeze/record, portfolio.decision, review.export 모두 성공 후 같은 key의 두 TCP 재시도 성공, 동일 응답/사업/감사/idempotency rows, 다른 body 409, 현재 source rights 회수 후 replay/fresh 403, 사업/감사 해시 불변, canary 미노출, captureRights 불변을 확인했습니다.
- 각 경로의 두 실제 TCP 요청이 fixture barrier에 도착한 뒤 typed factory를 호출하도록 제어했습니다. 각 overlap journal의 inFlightAtStart 최대값 2를 assertion합니다. PGlite SQL 직렬화와 별개이며 native PostgreSQL race 증명이 아닙니다.
- production AppRouter wrappers/composition, Clerk 인증, 실제 고객/운영 연결은 UNRUN입니다. 권리 회수는 두 후속 요청 전에 commit했습니다. 요청 처리 도중 회수되는 guard/commit race는 이 suite에서 UNRUN입니다.
- actual Next compile manifest와 compiled route/source hash는 proof/에 있습니다.
- 실행 source 6개 SHA256는 command-receipt.json에 있으며 모두 실행 전후 같았습니다.
- 실제 Next worker PID69400에서 server/app.close 완료, port-availability.json으로 포트 해제 확인.
- 제품/auth/SQL/기존 RED/공식 기록 수정 없음. 신규 소유 TS 2개만 부모가 commit합니다.

재현: ENTERPRISE_EVIDENCE_D4_NEXT=1 및 NEXT_TELEMETRY_DISABLED=1로 pnpm exec vitest run test/integration/http/enterprise/evidence-d4-next-tcp.test.ts를 실행합니다. 이 opt-in이 없으면 로컬 port fixture를 시작하지 않습니다.

보존한 초기 시험:
- attempt-01: Next API에 x-powered-by가 존재한다는 fixture 가정 실패로 8 SKIP. 실제 App Router probe200는 성공. 헤더 가정을 실제 compiled manifest 검증으로 교체했습니다.
- attempt-02: custom Next Request.url의 localhost origin과 client127.0.0.1 origin 불일치 4, 짧은 keepalive 연결 reset3. 현재 권리 반례 판정은 UNRUN. origin/keepalive fixture만 정렬했습니다.
- attempt-03: 7개의 실제 positive와 동일 key 재시도/응답/rows는 통과했으나 Promise.all만으로 TCP 도착 중첩이 보장되지 않아 peak1 assertion에서 중단. 회수 판정은 UNRUN. 실제 두 요청 도착 barrier로 재현성을 확보했습니다.
- 기존 mutation fixture 및 제품 권리 assertions를 완화하지 않았습니다.
