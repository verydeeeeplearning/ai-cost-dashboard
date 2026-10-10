import type { AnchorHTMLAttributes } from 'react'
// 실제 API·컴포넌트 검증에서 Next 라우터의 prefetch는 실행하지 않습니다.
export default function Link(props: AnchorHTMLAttributes<HTMLAnchorElement>) { return <a {...props} /> }
