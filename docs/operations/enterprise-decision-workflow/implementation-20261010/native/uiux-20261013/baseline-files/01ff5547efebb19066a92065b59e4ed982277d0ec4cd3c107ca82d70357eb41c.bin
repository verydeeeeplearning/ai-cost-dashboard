import { PlatformTable } from './platform-table'
import styles from './privacy-notice.module.css'

/** 2026-09-28, Clerk 미연결 상태의 로컬 빌드와 운영 공개 화면에서 관찰한 쿠키 이름이다. */
export const COOKIE_OBSERVATIONS = {
  local: [] as readonly string[],
  production: [] as readonly string[],
} as const

/** 2026-10-01 사용자가 정한 운영자 문의 이메일이다. */
const OPERATOR_CONTACT = 'aquaphobian1@gmail.com'

/** 서비스가 현재 처리하는 정보와 로그인 기능 연결 뒤의 추가 처리를 구분해 안내한다. */
export function PrivacyNotice() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1>개인정보 처리 안내</h1>
        <p>기준일: 2026-09-28</p>
        <p>
          이 안내는 서비스의 처리 사실을 설명한다. 로그인 기능과 외부 서비스의 연결 상태가 바뀌면,
          쿠키와 국외 이전 내용을 다시 확인해 갱신한다.
        </p>
      </header>

      <section aria-labelledby="privacy-information">
        <h2 id="privacy-information">처리하는 정보</h2>
        <PlatformTable label="처리하는 정보">
          <thead>
            <tr>
              <th scope="col">정보</th>
              <th scope="col">받는 시점</th>
              <th scope="col">용도</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">이메일 주소, 이름, Clerk 사용자 ID, 앱 사용자 ID</th>
              <td>로그인하고 계정을 만들 때</td>
              <td>로그인, 초대 확인, 작성자와 감사 기록 연결</td>
            </tr>
            <tr>
              <th scope="row">조직과 역할, 프로젝트, 시나리오 입력과 메모, 계산 결과, 승인 예산</th>
              <td>사용자가 저장하거나 관리할 때</td>
              <td>서비스 제공과 권한 확인</td>
            </tr>
            <tr>
              <th scope="row">접속 IP 주소와 브라우저 정보</th>
              <td>서비스에 접속할 때</td>
              <td>서비스 운영과 보안</td>
            </tr>
          </tbody>
        </PlatformTable>
      </section>

      <section aria-labelledby="privacy-purpose">
        <h2 id="privacy-purpose">처리 목적</h2>
        <p>
          계정과 로그인 상태를 확인하고, 조직의 프로젝트·시나리오를 저장하며, 승인 예산과 권한
          변경의 근거를 기록한다. 접속 정보는 서비스 운영과 부정 사용 방지에 사용한다.
        </p>
      </section>

      <section aria-labelledby="privacy-processors">
        <h2 id="privacy-processors">처리 위탁과 국외 이전</h2>
        <p>로그인과 저장 기능을 사용할 때 다음 외부 서비스가 관련 정보를 처리한다.</p>
        <PlatformTable label="외부 처리자">
          <thead>
            <tr>
              <th scope="col">처리자</th>
              <th scope="col">위치</th>
              <th scope="col">처리 목적과 정보</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Clerk</th>
              <td>미국 소재 사업자</td>
              <td>로그인과 세션 확인. 이메일, 이름, 사용자 ID와 인증 요청 정보를 처리한다.</td>
            </tr>
            <tr>
              <th scope="row">Neon</th>
              <td>데이터베이스 지역: 싱가포르</td>
              <td>계정, 조직, 프로젝트, 계산 결과, 승인 예산과 감사 기록을 저장한다.</td>
            </tr>
            <tr>
              <th scope="row">Vercel</th>
              <td>전 세계 CDN, API 함수 지역: 싱가포르</td>
              <td>화면과 API를 제공하고, 접속·함수 운영 정보를 처리한다.</td>
            </tr>
          </tbody>
        </PlatformTable>
        <p>
          각 서비스로 전송되는 정보의 상세 항목, 이전 시점과 방법, 보유 기간과 거부 절차는 로그인
          연동과 운영 설정을 확인한 뒤 이 안내에 반영한다.
        </p>
      </section>

      <section aria-labelledby="privacy-retention">
        <h2 id="privacy-retention">보관 기간과 삭제</h2>
        <p>
          계정 삭제 시 이름과 이메일을 삭제한다. 삭제한 사용자에게 보낸 대기 중인 초대의 이메일도
          삭제한다. Clerk 계정은 계정 관리 창에서 삭제할 수 있다.
        </p>
        <p>
          프로젝트, 시나리오, 개정본, 계산 기록, 승인 예산과 감사 기록은 조직의 기록으로 보존한다.
          계정을 삭제해도 이 기록과 작성자 식별 ID는 남는다. 조직 자료의 별도 삭제가 필요한 경우에는
          운영자에게 요청한다.
        </p>
        <p>접속 로그의 보존 기간은 외부 서비스의 운영 설정을 확인한 뒤 갱신한다.</p>
      </section>

      <section aria-labelledby="privacy-cookies">
        <h2 id="privacy-cookies">쿠키와 브라우저 저장 정보</h2>
        <p>
          2026-09-28 로컬 빌드와 운영 주소의 Clerk 미연결 공개 화면에서 방문자 쿠키는 관찰되지
          않았다. 요청 대상도 각 서비스 주소뿐이었다.
        </p>
        <p>
          Clerk 로그인 기능을 연결하면, 로그인 상태 확인에 필요한 쿠키가 사용될 수 있다. Clerk
          문서에는 <code>__session</code>, <code>__client_uat</code> 등이 안내돼 있다. Clerk 연결 뒤
          로그인 전후의 실제 쿠키와 외부 요청을 다시 확인하고 이 목록을 갱신한다.
        </p>
        <p>
          브라우저에 저장한 시나리오는 <code>localStorage</code>에, 편집 중 입력은{' '}
          <code>sessionStorage</code>에 보관한다. 사용자가 해당 시나리오를 삭제하거나 브라우저 저장
          정보를 지우면, 브라우저에 보관한 사본이 삭제된다.
        </p>
      </section>

      <section aria-labelledby="privacy-sharing">
        <h2 id="privacy-sharing">공개 링크와 공유 링크</h2>
        <p>
          공개 링크를 발급하면, 링크를 가진 사람은 로그인 없이 해당 개정본의 입력과 저장한 계산
          결과를 볼 수 있다. 조직 이름과 작성자 정보는 공개하지 않는다. 다만 입력과 업무 이름에 직접
          작성한 정보는 공개 대상이므로, 발급 전에 내용을 확인해야 한다.
        </p>
        <p>
          조직의 권한 있는 사용자는 공개 링크를 폐기할 수 있다. 폐기 뒤에는 링크로 다시 조회할 수
          없지만, 방문자가 이미 내려받거나 복사한 파일과 브라우저 사본은 회수할 수 없다. 공개
          주소에는 접근 토큰이 포함되므로, 주소를 전달할 때 공개 범위를 확인해야 한다.
        </p>
        <p>
          기존 공유 링크는 주소에 시나리오 입력을 포함하고, 서버에 입력을 저장하지 않는다. 주소를
          전달하면, 입력도 함께 전달되며, 브라우저 방문 기록과 주소를 보관하는 서비스에 남을 수
          있다. 해당 입력을 로그인 뒤 프로젝트에 저장하면, 조직 자료로 보관한다.
        </p>
      </section>

      <section aria-labelledby="privacy-import">
        <h2 id="privacy-import">브라우저 시나리오 가져오기</h2>
        <p>
          사용자가 선택한 브라우저 시나리오의 이름과 입력을 프로젝트 저장소에 전송한다. 가져오기를
          마친 뒤 삭제를 선택하면, 저장하거나 중복으로 확인한 브라우저 사본만 삭제한다. 읽지 못한
          항목, 저장에 실패한 항목과 가져오기 중 바뀐 항목은 브라우저에 유지한다.
        </p>
      </section>

      <section aria-labelledby="privacy-billing">
        <h2 id="privacy-billing">청구 실적 자료</h2>
        <p>
          조직 관리자가 입력한 청구 CSV와 공급업체 비용 API의 결과를 조직 자료로 보관한다. 공급업체
          관리자 키는 서버 설정에만 두고, 데이터베이스와 화면, 파일에 저장하지 않는다. 또한 원문
          파일과 공급업체 응답을 근거로 보관하므로, 확정한 실적의 금액과 기간을 나중에 확인할 수
          있다.
        </p>
        <p>
          실적 행에는 사용자 이름과 이메일을 기록하지 않는다. 키 원문이나 이메일로 보이는 값이 있는
          파일은 저장하지 않고 거부한다. 계정을 삭제해도 조직의 실적 자료와 변경 이력은 사용자 식별
          ID와 함께 남으며, 실적 자료의 영구 삭제는 조직 관리자의 요청을 확인한 뒤 운영자가
          처리한다.
        </p>
        <p>
          실적 자료는 조직 관리자가 삭제를 요청할 때까지 보관한다. 백업 사본은 아래 백업 규칙을
          따르며, 데이터베이스와 API 함수의 지역은 싱가포르다.
        </p>
      </section>

      <section aria-labelledby="privacy-backup">
        <h2 id="privacy-backup">백업과 복원</h2>
        <p>
          운영 백업은 방식과 보관 위치를 확정한 뒤 적용한다. 예정된 방식은 데이터베이스의 내용을
          암호화한 백업으로 보관하고, 90일이 지난 사본을 삭제하는 것이다. 백업에는 계정 정보, 조직
          자료와 감사 기록이 포함되며, 접근은 운영자에게 제한한다.
        </p>
        <p>
          백업을 복원하면, 백업 시점 뒤의 계정 삭제를 다시 적용해야 한다. 또한 조직 자료의 삭제
          요청이 처리되었으면, 복원한 자료에서도 같은 삭제를 적용한다. 보관 위치와 실제 보관 기간은
          운영 백업 설정을 마친 뒤 이 안내에 반영한다.
        </p>
      </section>

      <section aria-labelledby="privacy-contact">
        <h2 id="privacy-contact">문의</h2>
        <p>
          개인정보 처리, 계정 삭제, 조직 자료의 삭제 요청은 운영자 이메일(
          <a href={`mailto:${OPERATOR_CONTACT}`}>{OPERATOR_CONTACT}</a>)로 문의한다.
        </p>
      </section>
    </div>
  )
}
