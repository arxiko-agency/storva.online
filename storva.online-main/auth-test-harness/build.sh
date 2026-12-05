set -e
cd /tmp/h
export NODE_PATH=/home/claude/.npm-global/lib/node_modules
ES=/opt/npm-tools/node_modules/esbuild/bin/esbuild
P=/home/claude/proj
for e in login verify guards; do
$ES entry-$e.jsx --bundle --outfile=out/$e.js --format=iife --jsx=automatic --log-level=warning \
  --alias:@=$P/src \
  --alias:@tanstack/react-router=/tmp/h/stubs/router.js \
  --alias:lucide-react=/tmp/h/stubs/lucide.js \
  --alias:input-otp=/tmp/h/stubs/input-otp.js \
  --alias:@/integrations/supabase/client=/tmp/h/stubs/supabase.js \
  --alias:@/integrations/lovable/index=/tmp/h/stubs/lovable.js \
  --alias:@/lib/utils=/tmp/h/stubs/utils.js \
  --alias:@/lib/storva=/tmp/h/stubs/storva.js
done
# only the hand-written auth CSS (tailwind is not installable offline)
awk '/===== Auth buttons/{f=1} f' $P/src/styles.css > out/auth.css
ls -la out
