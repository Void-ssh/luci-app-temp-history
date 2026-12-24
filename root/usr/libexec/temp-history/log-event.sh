#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Void
# log-event.sh <err|warning|notice> <message> [epoch]
#
# The one place that records something worth knowing about later: a threshold
# crossing, a stalled fan, a cancelled override, a series set aside.
#
# An event goes to two places:
#
#   • syslog, as it always has, so logread and a remote syslog still see it;
#   • this package's own log. The system log is a ring buffer in RAM, so a
#     router that shut down from heat used to come back with no trace of why.
#
# The log follows the same rule as the readings: RAM first, then flash with
# the nightly flush. `err` is the exception and is written out at once. Those
# are the events a crash may follow within the minute, and a few dozen bytes a
# few times a year is not what wears a flash chip out.
#
# FILE FORMAT, tab separated:  epoch <TAB> level <TAB> message
# The first line of the flash file is a "#ev1" header.
#
# Callers fall back to plain `logger` when this file is not there, so a helper
# copied on its own to another router still works.

DATA_DIR="/root/website"
HISTORY_FILE="$DATA_DIR/temp-history.tsv"
EVENT_FILE="$DATA_DIR/events.tsv"
EVENT_BUF="/tmp/temp-history-events.log"

LVL="$1"
MSG="$2"
TS="$3"
case "$LVL" in err|warning|notice) ;; *) LVL="notice" ;; esac
case "$TS" in ''|*[!0-9]*) TS=$(date +%s) ;; esac
[ -n "$MSG" ] || exit 0

logger -t temp-history -p "daemon.$LVL" "$MSG"

# One event is one line, whatever a sensor or fan happens to be called.
MSG=$(printf '%s' "$MSG" | tr '\t\r\n' '   ')
printf '%s\t%s\t%s\n' "$TS" "$LVL" "$MSG" >> "$EVENT_BUF"

[ "$LVL" = "err" ] || exit 0

# Not while the clock is behind the data. A router with no battery clock wakes
# up at some older time until NTP answers, and that date would then be wrong on
# flash for good. Left in RAM, the collector corrects it and the nightly flush
# commits it.
[ "$HISTORY_FILE" -nt "$EVENT_BUF" ] && exit 0

# Renamed aside before it is read, so nothing appended meanwhile is lost. If
# the write fails the renamed copy stays, and the next flush picks it up.
mkdir -p "$DATA_DIR"
mv "$EVENT_BUF" "$EVENT_BUF.$$" 2>/dev/null || exit 0
[ -s "$EVENT_FILE" ] || printf '#ev1\tts\tlevel\tmessage\n' > "$EVENT_FILE"
if cat "$EVENT_BUF.$$" >> "$EVENT_FILE"; then
  rm -f "$EVENT_BUF.$$"
  fsync "$EVENT_FILE" 2>/dev/null || sync
fi
exit 0
