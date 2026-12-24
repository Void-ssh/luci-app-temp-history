#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Void
# setup.sh install | remove
# setup.sh backup <file> | restore <file>
#
# Everything the package's postinst and prerm need to do, in a file that ships
# WITH the package rather than living only inside packaging metadata. Three
# reasons that matters:
#
#   • One copy of the truth. The OpenWrt Makefile and tools/build-ipk.sh both
#     produce control scripts that are three lines long and call this.
#   • It can be re-run. If the crontab is wiped — an uninstall, a restore, a
#     firmware upgrade that keeps /etc but not /etc/crontabs — then
#     `setup.sh install` puts collection back without reinstalling anything.
#   • It can be tested, and is.
#
# backup and restore are the Settings panel's two buttons as commands, for a
# script that sets a router up again after a factory reset:
#
#     apk add --allow-untrusted /tmp/luci-app-temp-history_*.apk
#     sh /usr/libexec/temp-history/setup.sh restore /tmp/temp-history-backup.tar.gz

HELPER_DIR="/usr/libexec/temp-history"
COLLECT="$HELPER_DIR/collect-temp-history.sh"
FLUSH="$HELPER_DIR/flush-temp-history.sh"
FANCTL="$HELPER_DIR/fan-control.sh"
SETPOINTS="$HELPER_DIR/glfan-setpoints.sh"
DEVINFO="$HELPER_DIR/device-info.sh"
EVENTS="$HELPER_DIR/events.sh"
RESETH="$HELPER_DIR/reset-history.sh"
LOGEVT="$HELPER_DIR/log-event.sh"
BACKUP="$HELPER_DIR/backup.sh"
CGI="/www/cgi-bin/get-temp-history.cgi"
RPCD_PLUGIN="/usr/libexec/rpcd/luci.temp-history"
INITD="/etc/init.d/temp-history"
DATA_DIR="/root/website"

# True once rpcd offers every method the installed plugin declares. Asking the
# plugin for its own list means a method added later is covered without anyone
# remembering to add it here.
rpcd_is_current() {
  _ric_live=$(ubus -v list luci.temp-history 2>/dev/null)
  [ -n "$_ric_live" ] || return 1
  # { "flush": { }, "reset": { "sensor": 0 } }  ->  flush reset
  for _ric_m in $("$RPCD_PLUGIN" list 2>/dev/null | \
                  sed -e 's/{[^{}]*}//g' -e 's/[^A-Za-z,]//g' -e 's/,/ /g'); do
    case "$_ric_live" in *"\"$_ric_m\""*) ;; *) return 1 ;; esac
  done
  return 0
}

# rpcd only looks at its plugins when it starts, so new methods do not exist
# until it does. A RELOAD is enough: on SIGHUP rpcd saves its sessions and
# executes itself again, plugins included. A restart does the same but throws
# every session away, which signs the admin out in the middle of an upgrade.
#
# Reload, then look. Only if the methods really are not there does it restart.
refresh_rpcd() {
  if /etc/init.d/rpcd reload >/dev/null 2>&1; then
    for _rr in 1 2 3; do
      sleep 1
      rpcd_is_current && return 0
    done
  fi
  /etc/init.d/rpcd restart >/dev/null 2>&1 || true
}

do_install() {
  # rpcd SKIPS any file in /usr/libexec/rpcd without the user-execute bit
  # (plugin.c: !(s.st_mode & S_IXUSR) -> continue), so this chmod is what
  # makes the authenticated flush/reset methods exist at all.
  # Every helper the backends gate on with [ -x ], not just the ones rpcd
  # loads directly: a non-executable events.sh makes getEvents report
  # supported:false, and the panel then says "nothing logged" — which is the
  # one thing it exists to never say wrongly.
  chmod 0755 "$COLLECT" "$FLUSH" "$FANCTL" "$SETPOINTS" "$DEVINFO" "$EVENTS" \
             "$RESETH" "$LOGEVT" "$BACKUP" "$CGI" "$RPCD_PLUGIN" "$INITD" \
             2>/dev/null

  mkdir -p "$DATA_DIR"

  # The collector and flush helpers used to live in /www/cgi-bin, which made
  # both callable over HTTP by anyone who could reach the web port. Remove
  # old copies on upgrade: leaving them would keep an unauthenticated flush
  # endpoint alive next to the fixed one.
  rm -f /www/cgi-bin/collect-temp-history.sh /www/cgi-bin/flush-temp-history.sh
  rm -f /www/luci-static/resources/svg/temperature.svg

  # ── UCI defaults ────────────────────────────────────────────────────────
  # /etc/config/temp_history ships with the package and is a conffile, so an
  # upgrade preserves edits. This only fills in what is MISSING, which covers
  # a config deleted by hand and any option added in a later release.
  [ -f /etc/config/temp_history ] || touch /etc/config/temp_history
  uci -q get temp_history.main >/dev/null 2>&1 || \
    uci -q set temp_history.main='temp-history'
  # glfan_ui_patch defaults to 0: the setpoint feature changes gl_fan's own
  # configuration out of the box and leaves GL's admin bundles alone. Patching
  # those is the risky half and is opted into from the Settings panel.
  for pair in warn_temp=65 crit_temp=80 max_rows=2880 cgi_write=auto \
              fan_control=1 fan_min_percent=25 fan_override_minutes=30 \
              glfan_ui_patch=0; do
    opt="${pair%%=*}"; val="${pair#*=}"
    [ -n "$(uci -q get "temp_history.main.$opt")" ] || \
      uci -q set "temp_history.main.$opt=$val"
  done
  uci -q commit temp_history

  # Rewrite the crontab in ONE pass. Doing it as three piped `crontab -`
  # calls leaves a window where the entries are missing entirely, and costs
  # three flash writes instead of one.
  {
    crontab -l 2>/dev/null | grep -v 'collect-temp-history\|flush-temp-history'
    echo "*/15 * * * * $COLLECT"
    echo "5 1 * * * $FLUSH"
  } | crontab - 2>/dev/null

  # Nothing collects if cron is not running, and cron is one of the first
  # services stripped from a debloated build — which otherwise leaves the
  # page showing "No data yet" forever with no clue why.
  /etc/init.d/cron enable  >/dev/null 2>&1
  /etc/init.d/cron restart >/dev/null 2>&1

  # The shutdown hook: flushes the RAM buffer when the router reboots.
  "$INITD" enable >/dev/null 2>&1

  # One collection immediately, so the page has something to show.
  "$COLLECT" >/dev/null 2>&1 &

  refresh_rpcd

  rm -f /tmp/luci-indexcache* 2>/dev/null
  rm -rf /tmp/luci-modulecache 2>/dev/null
  return 0
}

do_remove() {
  # Commit whatever is in the RAM buffer before the helper that knows how is
  # removed, so uninstalling does not silently discard up to a day of
  # readings. Data files in $DATA_DIR are intentionally left behind.
  [ -x "$FLUSH" ] && "$FLUSH" >/dev/null 2>&1

  # Never leave the fan pinned by an override whose guard is about to be
  # deleted. Kernel control is restored before anything is removed.
  [ -x "$FANCTL" ] && "$FANCTL" auto >/dev/null 2>&1

  [ -x "$INITD" ] && "$INITD" disable >/dev/null 2>&1

  crontab -l 2>/dev/null \
    | grep -v 'collect-temp-history\|flush-temp-history' \
    | crontab - 2>/dev/null || true

  rm -f /tmp/temp-history-buf.log /tmp/uptime-history-buf.log \
        /tmp/fan-history-buf.log /tmp/sys-history-buf.log \
        /tmp/temp-history-cpu.state /tmp/temp-history-cpu-live.state \
        /tmp/temp-history-cpu-widget.state \
        /tmp/temp-history-zero.warn /tmp/temp-history-reset.stamp \
        /tmp/temp-history-levels.state /tmp/temp-history-fan.stall \
        /tmp/temp-history-fan.state /tmp/temp-history-fan.saved \
        /tmp/temp-history-fan.pid /tmp/temp-history-events.log \
        /tmp/temp-history-clock.state /tmp/temp-history-restore.tar.gz
  rmdir /tmp/temp-history-flush.lock 2>/dev/null
  return 0
}

case "$1" in
  install) do_install ;;
  remove)  do_remove ;;
  backup)
    [ -n "$2" ] || { printf 'usage: %s backup <file>\n' "${0##*/}" >&2; exit 1; }
    sh "$BACKUP" create > "$2" || exit 1
    ;;
  restore)
    [ -n "$2" ] || { printf 'usage: %s restore <file>\n' "${0##*/}" >&2; exit 1; }
    sh "$BACKUP" restore "$2" || exit 1
    ;;
  *)
    printf 'usage: %s {install|remove|backup <file>|restore <file>}\n' "${0##*/}" >&2
    exit 1
    ;;
esac
exit 0
