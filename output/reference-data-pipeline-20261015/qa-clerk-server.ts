import { NextResponse } from 'next/server'
export const clerkMiddleware = () => () => NextResponse.next()
export const auth = async () => {throw new Error('합성 currentActor 경계만 사용합니다.')}
export const clerkClient = async () => {throw new Error('외부 인증을 호출하지 않습니다.')}
