# Scrapling HTML 가격표 수집 운영 절차

## 적용 범위와 처리 방식

2026-10-03 사용자 결정으로 웹 스크래핑은 [Scrapling](https://github.com/D4Vinci/Scrapling)을 사용한다. 기존 HTML 가격표 수집기 8개도 전환하며, 구현 계획은 [Scrapling 전환 계획](../plans/PLAN_scrapling-integration.md)이다. JSON/API, SDK, ZIP/CSV, Markdown 파일은 기존 수집 경로를 사용한다.

`RegisteredSourceConnectors`는 HTML 출처만 Python 함수 `/api/internal/scraping`으로 연결한다. 함수는 출처 키로 공통 등록부의 URL을 선택하고, Scrapling 정적 Fetcher로 원문을 조회한다. Next.js는 해제한 원문 바이트를 기존 `SourceHttpClient`와 공급업체 파서에 전달하며, 기존 원문 저장·단위 검사·후보·검토·발행 절차를 유지한다.

공통 등록부는 `src/infrastructure/ingestion/html/sources.json`이다. CoreWeave, Nebius, Crusoe, DigitalOcean, Hyperstack, Hot Aisle, RunPod, Google Cloud의 URL과 원문 한도를 포함한다. 이번 전환은 출처를 새로 활성화하거나 자동 발행하지 않으며, 기존 원문과 배포한 스냅숏을 변경하지 않는다.

## 로컬 실행과 검증

Python 3.10 이상과 uv를 사용할 수 있어야 한다. 의존성은 `requirements.txt`의 Scrapling 0.4.15이며, `scrapling install`로 브라우저를 설치하지 않는다. 공식 `fetchers` 의존성에는 정적 Fetcher가 가져오는 Python 모듈도 포함되므로, 의존성을 임의로 축소하지 않는다.

1. 로컬 `.env.platform.local`에서 `CRON_SECRET`을 설정하고, `SCRAPLING_SERVICE_URL`은 `http://127.0.0.1:5328/api/internal/scraping`으로 설정한다. 비밀 값은 문서·로그·커밋에 포함하지 않는다.
2. Python 함수를 실행한다. 환경 파일은 기존 로컬 설정이고, 실행 명령은 값을 출력하지 않는다.

   ```bash
   uv run --env-file .env.platform.local --with scrapling[fetchers]==0.4.15 python api/internal/scraping.py --port 5328
   ```

3. 별도 터미널에서 `pnpm dev:platform`을 실행하고, 기존 가격 관리 화면에서 등록된 HTML 출처의 수집을 실행한다.
4. 고정 원문으로 검증할 때는 `pnpm test:scraping`을 실행한다. 이 명령은 로컬 HTTP 서버·실제 Scrapling·TypeScript 어댑터·기존 파서의 8개 출처 결과를 대조하며, 실제 공급업체와 운영 DB를 사용하지 않는다.

## 운영 배포 검토

Vercel은 Next.js와 루트 `api/`의 Python 함수를 함께 배포할 수 있다. [공식 Python Runtime 문서](https://vercel.com/docs/functions/runtimes/python)와 [Python·JavaScript 공존 안내](https://vercel.com/kb/guide/how-to-use-python-and-javascript-in-the-same-application)를 따른다. `vercel.json`에는 Python 함수의 30초 제한·공통 등록부 포함·로컬 자료 및 시험 제외 규칙을 기록한다.

Production에서 Node와 Python 함수는 기존 `CRON_SECRET`을 공유한다. Node는 `VERCEL_PROJECT_PRODUCTION_URL`의 `/api/internal/scraping`을 호출하므로, 다른 배포의 보호 설정을 우회하는 키를 추가하지 않는다. 운영 도메인 또는 내부 인증이 설정되지 않았으면 `SCRAPLING_NOT_CONFIGURED`로 기록하고, 직접 HTML 요청으로 대체하지 않는다.

Python은 공급업체 원문을 gzip으로 전송하고, 전송 크기는 4MiB 이하로 제한한다. 원문 크기는 기본 5MiB, Google Cloud는 8MiB이며, Python 수집기와 Node HTTP 클라이언트가 각각 검사한다. 공인 IP 확인·리다이렉트 차단·15초 공급업체 요청·재시도 없음·내부 인증 비공개 규칙도 적용한다.

Linux x86_64·Python 3.12용 의존성 설치 결과는 344,956,442바이트다. 이는 의존성만의 크기이며 실제 Vercel 산출물 크기는 운영 빌드에서 별도로 확인한다. 로컬의 설치·고정 HTTP 검증은 운영 배포 확인을 대신하지 않는다.

운영 반영 전에 사용자의 main push 승인이 필요하다. 승인 후 배포에서 다음 사항을 확인하며, 화면에 반영할 새 자료의 발행은 기존 승인 절차를 따른다.

2026-10-03 사용자가 main push를 승인했다. 원격 main `de8e26a`를 통합한 코드의 품질 명령 11개·Python 시험 10개·일반 E2E 252개·플랫폼 E2E 46개를 통과한 뒤 배포를 확인한다. 승인 범위는 main 반영과 필요한 배포 확인이며, 예약/환경 설정·자료 발행·태그는 변경하지 않는다.

- [x] Python 함수가 포함된 배포의 빌드와 READY 상태를 확인한다.
- [ ] Node와 Python의 내부 인증·운영 도메인 설정을 확인한다. 값은 출력하지 않는다.
- [x] 인증 없는 Python 함수 POST가 401을 반환하고 외부 수집을 실행하지 않는지 확인한다.
- [ ] 활성화된 CoreWeave와 Hot Aisle의 기존 수집 실행이 Scrapling 경로로 완료되는지 확인한다.
- [ ] 원문 근거·조회 시각·가격 후보·검토 경로를 확인한다. 자동 발행 설정은 유지한다.

## 복구

이번 변경은 DB 마이그레이션을 추가하지 않는다. Python 함수가 배포되지 않았거나 동작하지 않으면 HTML 수집 실행만 오류로 기록되고, 기존 발행 가격과 다른 출처의 수집을 유지한다. 운영 전환에 문제가 있으면 이전 Vercel 배포로 복구하고, 기존 수집 실행·원문·후보를 보존한다.

## 로컬 검증 기록

2026-10-03 공통 품질 명령 11개와 Python 시험 10개를 통과했다. 커버리지 시험은 500개 파일·5,205개이며, 일반 E2E 251개와 플랫폼 E2E 46개가 통과했다. HTML 출처 8개의 실제 Scrapling 고정 HTTP 조회에서 기존 가격 행·제외 항목·원문 바이트가 같고, 공급업체 요청에 내부 인증이 포함되지 않는 것을 확인했다. Linux Python 의존성 22개에 알려진 취약점이 없었으며, 실제 운영 확인 5개는 승인 후 진행한다.

## 운영 반영 기록

2026-10-03 사용자 승인으로 원격 main의 기존 변경을 통합한 `e404658`을 push했다. 통합 코드에서도 품질 명령 11개·501개 파일·5,215개 시험·일반 E2E 252개·플랫폼 E2E 46개·Python 10개 시험을 통과했다. 배포 `dpl_CAGgq2juia4u7ZWYFxfNKTWYF6XD`는 Production READY이며, [운영 화면](https://ai-cost-dashboard-six.vercel.app)의 공개 HTTP 9개·모델 712개·기존 현재 자료·DB 건강 상태·인증 없는 Python POST의 401을 확인했다. 해당 배포의 error 로그는 0개다.

Vercel sensitive 키는 다운로드할 때 대체 값만 제공하며, 기존 로컬 환경 파일에는 실제 CRON_SECRET이 없다. 따라서 직접 인증 수집과 DB 후보 생성은 미확인으로 남긴다. 최초 확인 도구의 대체 값에 대한 401은 제품 수집 실패가 아니다. 환경·예약·출처·자료 발행·DB·기존 태그를 변경하지 않았다.
