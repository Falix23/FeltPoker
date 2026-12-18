#!/bin/zsh
set -euo pipefail
cd -- "${0:A:h}"

target="$PWD/德州扑克.app"
if [[ ! -f web/index.html ]]; then
    print -u2 "找不到 web/index.html，无法构建。"
    exit 1
fi
if [[ -e "$target" || -L "$target" ]]; then
    bundleID=$(/usr/bin/plutil -extract CFBundleIdentifier raw "$target/Contents/Info.plist" 2>/dev/null || true)
    if [[ -L "$target" || "$bundleID" != local.FeltPoker ]]; then
        print -u2 "已有同名文件，无法覆盖 $target"
        exit 1
    fi
fi

# Build and verify in a staging directory before replacing the existing app.
stage=$(/usr/bin/mktemp -d "$PWD/.felt-build.XXXXXXXX")
trap 'if [[ -d "$stage/Previous.app" && ! -e "$target" ]]; then
          /bin/mv "$stage/Previous.app" "$target" || exit 1
      fi
      /bin/rm -r -- "$stage"' EXIT
app="$stage/德州扑克.app"
contents="$app/Contents"
/bin/mkdir -p "$contents/MacOS" "$contents/Resources"
/bin/cp -X native/Info.plist "$contents/"
/usr/bin/ditto --norsrc --noextattr --noacl web "$contents/Resources/web"
if [[ -f native/AppIcon.icns ]]; then
    /bin/cp -X native/AppIcon.icns "$contents/Resources/"
else
    /usr/bin/plutil -remove CFBundleIconFile "$contents/Info.plist"
fi
/usr/bin/xcrun clang -fobjc-arc -O2 -Wall -Wextra -arch arm64 -arch x86_64 \
    -mmacosx-version-min=12.0 -framework Cocoa -framework WebKit \
    native/main.m -o "$contents/MacOS/FeltPoker"
/usr/bin/codesign --force --sign - --timestamp=none "$app"
/usr/bin/codesign --verify --strict "$app"
if [[ -e "$target" ]]; then
    /bin/mv "$target" "$stage/Previous.app"
fi
/bin/mv "$app" "$target"
print "构建完成 $target"
