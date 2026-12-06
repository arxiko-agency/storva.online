import { createMiddleware } from '@tanstack/react-start'
import { requireSupabaseAuth } from './auth-middleware'
import { MOBILE_NOT_VERIFIED, hasVerifiedMobileClaim } from '@/lib/mobile-verification'

/**
 * Guards every merchant server function: the caller must be signed in (valid bearer token, via
 * requireSupabaseAuth) AND, when VITE_REQUIRE_MOBILE_VERIFICATION is "true", the signed token must
 * carry a confirmed `phone` claim. It passes the same context on: { supabase, userId, claims }.
 */
export const requireVerifiedUser = createMiddleware({ type: 'function' })
  .middleware([requireSupabaseAuth])
  .server(async ({ next, context }) => {
    if (!hasVerifiedMobileClaim(context.claims)) {
      throw new Error(MOBILE_NOT_VERIFIED)
    }
    return next({ context })
  })

