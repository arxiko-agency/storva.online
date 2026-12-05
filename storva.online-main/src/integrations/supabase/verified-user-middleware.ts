import { createMiddleware } from '@tanstack/react-start'
import { requireSupabaseAuth } from './auth-middleware'
import { MOBILE_NOT_VERIFIED, hasVerifiedMobileClaim } from '@/lib/mobile-verification'

export const requireVerifiedUser = createMiddleware({ type: 'function' })
  .middleware([requireSupabaseAuth])
  .server(async ({ next, context }) => {
    if (!hasVerifiedMobileClaim(context.claims)) {
      throw new Error(MOBILE_NOT_VERIFIED)
    }
    return next({ context })
  })
