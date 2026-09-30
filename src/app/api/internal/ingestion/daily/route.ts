import { ingestionRoute } from '@/infrastructure/http/routes/platform-composition'

export const dynamic = 'force-dynamic'
/** 일일 예약 수집은 240초 예산으로 진행하므로, 함수 제한을 300초로 둔다. */
export const maxDuration = 300
export const GET = ingestionRoute('I6')
