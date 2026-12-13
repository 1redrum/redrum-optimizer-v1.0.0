#!/usr/bin/env bash
# Post-install script for the REDRUM Optimizer .deb package.
# Sets the SUID bit on Chromium's sandbox helper so Electron can create
# sandboxed renderer processes without requiring unprivileged user namespaces
# (which some distros like Linux Mint disable by default).

# electron-builder installs under /opt/<productName> verbatim, spaces and all
# (app-builder-lib: `${installPrefix}/${appInfo.sanitizedProductName}`), so this
# path has to track `productName` in electron-builder.yml. It said /opt/Kudu
# until the rebrand, and because the test below is a plain `-f`, a stale path
# makes this script do nothing at all rather than fail — which is how it went
# unnoticed. Keep the guard, but keep the path right.
SANDBOX="/opt/REDRUM Optimizer/chrome-sandbox"

if [ -f "$SANDBOX" ]; then
  chown root:root "$SANDBOX"
  chmod 4755 "$SANDBOX"
fi
