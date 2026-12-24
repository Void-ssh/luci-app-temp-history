#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Void
# events.sh [limit]
# The threshold crossings, fan stalls and other events this package records,
# for the Events panel on the Temperature page.
#
# TWO SOURCES
#
#   • the package's own log, written by log-event.sh: events.tsv on flash plus
#     the RAM buffer the nightly flush has not committed yet. It survives a
#     reboot, which is the point: a router that shut down from heat can say so
#     when it comes back.
#
#   • the system log, for anything older than that log. Before 1.2.0 it was
#     the only place these events went, so right after an upgrade it is where
#     they still are.
#
# NOT web-reachable, and deliberately so. Reached only through ubus
# (luci.temp-status.getEvents / luci.temp-history.getEvents), which LuCI
# authenticates. The unauthenticated CGI does NOT carry events: the system log
# is the one place on a router where unrelated daemons write unpredictable
# text, and /www/cgi-bin is readable by anyone who can reach port 80.
#
# OUTPUT  {"supported":bool,"events":[{"t":epoch,"ts":"…","level":"…","msg":"…"}],"total":n}
# Newest first. "t" is null for a syslog line whose date could not be read;
# "ts" is always there, in the router's own time.

DATA_DIR="/root/website"
EVENT_FILE="$DATA_DIR/events.tsv"
EVENT_BUF="/tmp/temp-history-events.log"

LIMIT="${1:-60}"
case "$LIMIT" in ''|*[!0-9]*) LIMIT=60 ;; esac
[ "$LIMIT" -lt 1 ] && LIMIT=1
[ "$LIMIT" -gt 500 ] && LIMIT=500

HAVE_LOGREAD=0
command -v logread >/dev/null 2>&1 && HAVE_LOGREAD=1

set --
[ -s "$EVENT_FILE" ] && set -- "$@" "$EVENT_FILE"
[ -s "$EVENT_BUF" ]  && set -- "$@" "$EVENT_BUF"

# No logread and nothing recorded — a cut-down build, or syslog replaced. Not
# an error: the panel says so instead of claiming nothing ever happened.
if [ "$HAVE_LOGREAD" = "0" ] && [ $# -eq 0 ]; then
  printf '{"supported":false,"reason":"logread not present","events":[]}\n'
  exit 0
fi

# The whole ring buffer, filtered in awk rather than with `logread -e`: -e is
# missing from some busybox builds and silently returns nothing when it is,
# which would look exactly like a router that has never run hot.
{ [ "$HAVE_LOGREAD" = "1" ] && logread 2>/dev/null; } | awk -v limit="$LIMIT" '
  # JSON string escaping. Verified to behave identically under busybox awk and
  # gawk: one backslash in becomes two out, a quote becomes backslash-quote.
  function jesc(s) {
    gsub(/\\/, "\\\\", s)
    gsub(/"/, "\\\"", s)
    gsub(/[\001-\037]/, "", s)
    return s
  }

  # "Tue Sep 2 19:44:01 2026" -> epoch, or 0 for any other way of writing it.
  function when(s,   p, c, m) {
    if (split(s, p, " ") != 5) return 0
    m = index("JanFebMarAprMayJunJulAugSepOctNovDec", p[2])
    if (length(p[2]) != 3 || m == 0 || split(p[4], c, ":") != 3) return 0
    m = mktime(p[5] " " ((m + 2) / 3) " " p[3] " " c[1] " " c[2] " " c[3])
    return (m > 0) ? m : 0
  }

  # ── The package log: epoch <TAB> level <TAB> message ────────────────────
  FILENAME != "" && FILENAME != "-" {
    if (substr($0, 1, 1) == "#") next
    if (split($0, f, "\t") < 3 || f[1] + 0 <= 0) next
    n++
    E[n] = f[1] + 0; L[n] = f[2]
    T[n] = strftime("%a %b %d %H:%M:%S %Y", E[n])
    # Whatever follows the second tab, so a tab in a message costs nothing.
    M[n] = substr($0, length(f[1]) + length(f[2]) + 3)
    if (oldest == 0 || E[n] < oldest) oldest = E[n]
    next
  }

  # ── The system log ──────────────────────────────────────────────────────
  # Lines look like
  #   Tue Sep  2 19:44:01 2026 daemon.err temp-history: CPU Temp reached ...
  # but the leading timestamp is formatted differently by busybox syslogd,
  # ubox logread and syslog-ng, and some builds insert a hostname. So the
  # facility.level field is found BY SHAPE and everything before it taken as
  # the timestamp, rather than counting fields from the left and breaking on
  # the first router that formats its dates differently.
  #
  # The FIRST field with that shape decides. Everything after it was written
  # by whichever daemon logged the line, and a message that happens to contain
  # "daemon.err temp-history:" is not one of ours.
  {
    fac = 0
    for (i = 1; i < NF; i++) {
      if ($i ~ /^[a-z][a-z0-9]*\.[a-z]+$/) { fac = i; break }
    }
    if (fac == 0 || $(fac + 1) !~ /^temp-history(\[[0-9]+\])?:$/) next

    lvl = $fac
    sub(/^[^.]*\./, "", lvl)

    # Built with an if rather than `ts (i > 1 ? ... )`: BusyBox awk reads an
    # identifier immediately followed by a parenthesis as a call to a function
    # that does not exist, so the neat form works everywhere except on the
    # routers this actually ships to.
    ts = ""
    for (i = 1; i < fac; i++) {
      if (ts != "") ts = ts " "
      ts = ts $i
    }

    msg = ""
    for (i = fac + 2; i <= NF; i++) {
      if (msg != "") msg = msg " "
      msg = msg $i
    }
    if (msg == "") next

    # Everything recorded since the package log began is in both places. Only
    # what is older than it is news, and a line whose date cannot be read
    # cannot be shown to be older.
    e = when(ts)
    if (oldest > 0 && (e == 0 || e >= oldest)) next

    sn++
    SE[sn] = e; SL[sn] = lvl; ST[sn] = ts; SM[sn] = msg
  }

  function emit(e, ts, lvl, msg) {
    printf "%s{\"t\":%s,\"ts\":\"%s\",\"level\":\"%s\",\"msg\":\"%s\"}", \
      sep, (e > 0 ? e : "null"), jesc(ts), jesc(lvl), jesc(msg)
    sep = ","
    left--
  }

  END {
    printf "{\"supported\":true,\"events\":["
    sep = ""; left = limit
    # Newest first: the last line read is the most recent event, and nothing
    # taken from the system log is newer than the package log.
    for (i = n;  i >= 1 && left > 0; i--) emit(E[i],  T[i],  L[i],  M[i])
    for (i = sn; i >= 1 && left > 0; i--) emit(SE[i], ST[i], SL[i], SM[i])
    printf "],\"total\":%d}\n", n + sn
  }
' "$@" -
exit 0
