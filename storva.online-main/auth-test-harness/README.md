# Offline auth UI harness (optional)

Drives the REAL `login.tsx`, `verify-mobile.tsx` and the route guards in headless Chromium with a fake auth backend
(pending phone, "texted" code, confirmed-phone state). Third-party packages are replaced by small stubs in `stubs/`
(router, icons, input-otp, supabase, OAuth broker). Tailwind is not compiled, so only the hand-written auth CSS is
checked for layout. It complements, and does not replace, `npm test` and a check on a real phone.

    bash build.sh && PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers node test.js

Paths in build.sh/test.js are for the machine it was written on; adjust P=, esbuild and playwright locations.
