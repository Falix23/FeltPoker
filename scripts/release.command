#!/bin/zsh
set -euo pipefail
cd -- "${0:A:h:h}"

node --test tests/*.test.js
node scripts/bundle.mjs
./build.command

# Confirm the extracted app retains its signature and executable mode.
stage=$(/usr/bin/mktemp -d "$PWD/dist/.release.XXXXXXXX")
trap '/bin/rm -rf -- "$stage"' EXIT
zip="FeltPoker-macOS.zip"
/usr/bin/ditto -c -k --norsrc --noextattr --noacl --keepParent "德州扑克.app" "$stage/$zip"
/usr/bin/ditto -x -k "$stage/$zip" "$stage/check"
[[ -x "$stage/check/德州扑克.app/Contents/MacOS/FeltPoker" ]]
/usr/bin/codesign --verify --strict "$stage/check/德州扑克.app"
/bin/mv -f "$stage/$zip" "dist/$zip"
cd dist
/usr/bin/shasum -a 256 FeltPoker.html "$zip" > SHA256SUMS.txt
/usr/bin/shasum -a 256 -c SHA256SUMS.txt
print "发布文件已生成 $PWD"
