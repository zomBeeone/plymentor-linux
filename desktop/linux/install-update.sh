#!/bin/sh
# Plymentor's update helper for its .deb and .rpm packages, installed with them as /opt/Plymentor/resources/install-update
# (owned by root). The app runs it as root through pkexec — the system asks for the student's password — when the
# student says "Restart and update" (desktop/updates.js):
#   install-update <package file> <its SHA-512, in hex> <deb|rpm>
# The package is copied where only root can write, checked against the SHA-512 the app checked (the signed release's)
# and installed with the system's package manager. Plymentor itself starts again afterwards (the app's command does).
set -eu
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH

fail() {
  echo "install-update: $*" >&2
  exit 2
}
[ "$(id -u)" = 0 ] || fail "must run as root"
[ $# = 3 ] || fail "usage: install-update <package> <sha512> <deb|rpm>"
package=$1
sum=$2
kind=$3
case "$sum" in *[!0-9a-f]* | '') fail "not a SHA-512" ;; esac
[ ${#sum} = 128 ] || fail "not a SHA-512"
case "$kind" in deb | rpm) ;; *) fail "unknown kind of package" ;; esac
[ -f "$package" ] || fail "no such package"

dir=$(mktemp -d /tmp/plymentor-update.XXXXXXXX) # 0700, root's
trap 'rm -rf "$dir"' EXIT
copy="$dir/plymentor.$kind"
cp -- "$package" "$copy"
echo "$sum  $copy" | sha512sum -c --status - || {
  echo "install-update: the package is not the one Plymentor checked: not installed" >&2
  exit 3
}

if [ "$kind" = deb ]; then
  if command -v apt-get >/dev/null 2>&1; then
    DEBIAN_FRONTEND=noninteractive apt-get install -y "$copy"
  else
    dpkg -i "$copy"
  fi
elif command -v dnf >/dev/null 2>&1; then
  dnf install -y "$copy"
elif command -v zypper >/dev/null 2>&1; then
  zypper --non-interactive install --allow-unsigned-rpm "$copy"
else
  rpm -U --replacepkgs "$copy"
fi
