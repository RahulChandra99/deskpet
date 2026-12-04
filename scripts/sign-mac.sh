#!/bin/sh
# Signs the built app. With a "DeskPet Local" certificate in the keychain (see
# README), every build keeps the same identity, so macOS keeps the mic,
# Accessibility and browser permissions between builds. Without one, it signs
# ad hoc, which works but resets those permissions on every build.
APP="dist/mac-arm64/DeskPet.app"
if security find-certificate -c "DeskPet Local" >/dev/null 2>&1; then
  codesign --force --deep --sign "DeskPet Local" "$APP"
else
  echo "No DeskPet Local certificate, signing ad hoc (permissions will reset)"
  codesign --force --deep --sign - "$APP"
fi
