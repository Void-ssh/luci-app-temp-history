#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Void
# flush-temp-history.sh [redate]
# Commits the RAM buffers to permanent storage in /root/website.
#
# Called by the nightly cron job (01:05), by /etc/init.d/temp-history when the
# router shuts down or reboots, by the ubus methods luci.temp-status.flush and
# luci.temp-history.flush, and — only where ubus is unavailable — by
# get-temp-history.cgi?flush=1.
#
# `redate` only corrects the dates of the rows still in RAM after the clock
# was set, and writes nothing to flash. The collector asks for it.
#
# DESIGN NOTES
#
#   • SELF-DESCRIBING FILES. The first line of each series records which
#     source produced each column:
#         #th1<TAB>path0<TAB>path1...      temperatures
#         #fh1<TAB>path0<TAB>path1...      fan RPM
#     Before appending, the header is compared against the live map. If they
#     differ the old file is ROTATED ASIDE rather than appended to, because
#     mixing two column layouts in one file silently corrupts every
#     historical row with no way to tell afterwards which rows meant what.
#     A file with no header (written before this existed) is migrated in
#     place when its column count matches, and rotated when it does not.
#
#   • NO LOST UPDATES. The buffer is renamed aside before being read, so a
#     concurrent collector append cannot fall into the gap between "cat" and
#     "truncate". Rename is atomic within /tmp. Measured before the fix: 19
#     rows lost in 1500.
#
#   • LITTLE FLASH WEAR. A normal night only ever appends. Trimming means
#     rewriting a whole file, so it waits until a series is a quarter over its
#     limit: with 30 days kept that is about every 8 days instead of every
#     night. Everything intermediate is built in RAM. Before this, storing 9 KB
#     of new readings wrote 519 KB, every night.
#
#   • NOTHING HALF WRITTEN. A file that has to be replaced is written next to
#     the original, forced out to the flash chip with fsync, and only then
#     renamed over it. Without the fsync a power cut at the wrong moment can
#     leave the new name pointing at an empty file.
#
#   • An mkdir-based lock stops a manual flush overlapping the nightly cron.
#
#   • No CGI headers are emitted here; the caller owns those.

DATA_DIR="/root/website"
HISTORY_FILE="$DATA_DIR/temp-history.tsv"
UPTIME_FILE="$DATA_DIR/uptime-history.tsv"
SENSOR_MAP="$DATA_DIR/temp-sensors.conf"
FAN_MAP="$DATA_DIR/fan-sensors.conf"
FAN_FILE="$DATA_DIR/fan-history.tsv"
# Never trimmed, by design — see roll_daily().
DAILY_FILE="$DATA_DIR/temp-daily.tsv"
# CPU and memory. Fixed three columns that never depend on the hardware, so
# unlike the sensor and fan series this one needs no schema header and can
# never rotate: there is nothing about it that a changed router could
# invalidate.
SYS_FILE="$DATA_DIR/sys-history.tsv"
EVENT_FILE="$DATA_DIR/events.tsv"
BUF_FILE="/tmp/temp-history-buf.log"
UPTIME_BUF="/tmp/uptime-history-buf.log"
FAN_BUF="/tmp/fan-history-buf.log"
SYS_BUF="/tmp/sys-history-buf.log"
EVENT_BUF="/tmp/temp-history-events.log"
CLOCK_STATE="/tmp/temp-history-clock.state"
LOCK_DIR="/tmp/temp-history-flush.lock"
WORK="/tmp/temp-history-flush.$$"       # intermediate files, never on flash
UPTIME_SRC="/proc/uptime"
LOG_EVENT="/usr/libexec/temp-history/log-event.sh"

MAX_EVENTS=500

# ── stdout is reserved for the result ──────────────────────────────────────
# The callers parse this script's ENTIRE stdout as one JSON object: the ucode
# backend does json(trim(out)) and reports "unexpected output from flush
# helper" if anything else rode along — a failure message for a flush that
# actually succeeded, which is the worst kind.
#
# Nothing here prints outside the final line, but this script calls uci, awk,
# sort, grep, find, logger and mv, on firmwares this was never run on. Any one
# of them writing a byte to stdout would break the contract. So take stdout
# away from the whole body: fd 3 is the result channel, fd 1 becomes stderr,
# and every caller already discards stderr. Anything added later is safe by
# construction rather than by review.
#
# Command substitution is unaffected — $(...) redirects fd 1 for its own
# subshell, so map_paths and the rest still capture normally.
exec 3>&1 1>&2

TAB="	"  # literal tab

TEMP_TAG="#th1"
FAN_TAG="#fh1"
EVENT_TAG="#ev1"
DAILY_HDR="#tdh2${TAB}day${TAB}sensor${TAB}name${TAB}min${TAB}max${TAB}mean${TAB}n"

MAX_ROWS=$(uci -q get temp_history.main.max_rows 2>/dev/null)
case "$MAX_ROWS" in ''|*[!0-9]*) MAX_ROWS=2880 ;; esac
[ "$MAX_ROWS" -lt 10 ] && MAX_ROWS=10

mkdir -p "$DATA_DIR"

FLUSHED_TEMP=0
FLUSHED_UPTIME=0
FLUSHED_SYS=0
FLUSHED_FAN=0
FLUSHED_EVENTS=0
DAILY_ROWS=0
ROTATED=""
FAILED=""
TOUCHED=""

# ── Lock ───────────────────────────────────────────────────────────────────
# A stale lock (killed mid-flush) would otherwise wedge the flush forever, so
# a lock older than 5 minutes is broken. A real flush takes milliseconds.
if ! mkdir "$LOCK_DIR" 2>/dev/null; then
  if [ -n "$(find "$LOCK_DIR" -maxdepth 0 -mmin +5 2>/dev/null)" ]; then
    rmdir "$LOCK_DIR" 2>/dev/null
    mkdir "$LOCK_DIR" 2>/dev/null || {
      printf '{"status":"busy","flushed_temp":0,"flushed_uptime":0}\n' >&3
      exit 0
    }
  else
    printf '{"status":"busy","flushed_temp":0,"flushed_uptime":0}\n' >&3
    exit 0
  fi
fi
trap 'rm -rf "$WORK"; rmdir "$LOCK_DIR" 2>/dev/null' EXIT
trap 'exit 1' INT TERM HUP
mkdir -p "$WORK"

event() {  # event <level> <message>
  if [ -f "$LOG_EVENT" ]; then
    sh "$LOG_EVENT" "$1" "$2"
  else
    logger -t temp-history -p "daemon.$1" "$2"
  fi
}

lines() {  # lines <file> -> number of lines, 0 if it is not there
  [ -f "$1" ] || { printf '0'; return 0; }
  set -- $(wc -l < "$1" 2>/dev/null)
  printf '%s' "${1:-0}"
}

# Out of the page cache and onto the chip.
durable() {
  [ $# -gt 0 ] || return 0
  fsync "$@" 2>/dev/null || sync
}

# replace <new content> <destination>: all of it, or none of it.
replace() {
  if cat "$1" > "$2.tmp" 2>/dev/null; then
    durable "$2.tmp"
    mv "$2.tmp" "$2" && return 0
  fi
  rm -f "$2.tmp"
  FAILED="$2"
  return 1
}

# ── The clock ──────────────────────────────────────────────────────────────
# Most of these routers have no battery clock. They wake up at the newest date
# they can find on flash and jump to the right one when NTP answers. Rows
# recorded in between carry a date in the past.
#
# The uptime does not jump, so (epoch - uptime) says by how much the clock was
# wrong, and the rows still in RAM can be put right. /tmp starts empty at
# every boot and each correction covers everything in it, so all the rows in
# the buffers always share one clock.
NOW=$(date +%s)
UP=""
read -r UP _ 2>/dev/null < "$UPTIME_SRC"
UP="${UP%%.*}"
case "$UP" in ''|*[!0-9]*) UP=0 ;; esac

redate_buffers() {
  _ct=""; _cu=""
  read -r _ct _cu _ 2>/dev/null < "$CLOCK_STATE" || return 0
  case "$_ct:$_cu" in :*|*:|*[!0-9:]*) return 0 ;; esac
  _step=$(( (NOW - UP) - (_ct - _cu) ))
  [ "$_step" -gt 120 ] || [ "$_step" -lt -120 ] || return 0

  for _rb in "$BUF_FILE" "$UPTIME_BUF" "$FAN_BUF" "$SYS_BUF" "$EVENT_BUF"; do
    [ -s "$_rb" ] || continue
    awk -v d="$_step" 'BEGIN { FS = "\t"; OFS = "\t" } { $1 = $1 + d; print }' \
      "$_rb" > "$WORK/redated" 2>/dev/null &&
      [ "$(lines "$WORK/redated")" = "$(lines "$_rb")" ] &&
      cat "$WORK/redated" > "$_rb.new" && mv "$_rb.new" "$_rb"
  done
  printf '%s %s\n' "$NOW" "$UP" > "$CLOCK_STATE"
  logger -t temp-history -p daemon.notice \
    "the clock moved by $_step s — corrected the readings not yet on flash"
}
redate_buffers

if [ "$1" = "redate" ]; then
  printf '{"status":"ok","redated":true}\n' >&3
  exit 0
fi

# Still behind the newest row on flash: the clock has not been set since boot,
# and these rows would go into the file days before the ones already in it.
# They stay in RAM until it has been. After six hours it evidently is not
# going to be, and a strange date is better than a full /tmp.
_last=""
[ -s "$HISTORY_FILE" ] && _last=$(tail -n 1 "$HISTORY_FILE" 2>/dev/null)
_last="${_last%%"$TAB"*}"
case "$_last" in ''|*[!0-9]*) _last=0 ;; esac
if [ "$_last" -gt "$(( NOW + 60 ))" ] && [ "$UP" -lt 21600 ]; then
  printf '{"status":"clock","error":"the router clock has not been set since it started","flushed_temp":0,"flushed_uptime":0}\n' >&3
  exit 0
fi

# ── Column layout of a map file, as a tab-joined path list ────────────────
map_paths() {  # map_paths <map-file>
  [ -f "$1" ] || return 0
  # Field 1 identifies the column. In the fan map a PWM-only entry has "-"
  # there, so fall back to its pwm path to keep the identity unique.
  awk 'BEGIN{FS="\t";sep=""} /^#/{next} NF>=1 && $1!="" {printf "%s%s",sep,($1=="-" && NF>=3 ? $3 : $1); sep="\t"}' "$1"
}
map_count() {  # map_count <map-file>
  [ -f "$1" ] || { printf '0'; return 0; }
  awk 'BEGIN{FS="\t";n=0} /^#/{next} NF>=1 && $1!="" {n++} END{print n+0}' "$1"
}
# Names, for the daily rollup: a row saying "sensor 3" ages far worse than one
# saying "CPU Temp", and that file outlives every other in the package.
map_names() {  # map_names <map-file>
  [ -f "$1" ] || return 0
  awk 'BEGIN{FS="\t";sep=""} /^#/{next} NF>=2 {printf "%s%s", sep, $2; sep="\t"}' "$1" 2>/dev/null
}

TEMP_PATHS=$(map_paths "$SENSOR_MAP"); TEMP_COUNT=$(map_count "$SENSOR_MAP")
TEMP_NAMES=$(map_names "$SENSOR_MAP")
FAN_PATHS=$(map_paths "$FAN_MAP");     FAN_COUNT=$(map_count "$FAN_MAP")
FAN_NAMES=$(map_names "$FAN_MAP")
case "$TEMP_COUNT" in ''|*[!0-9]*) TEMP_COUNT=0 ;; esac
case "$FAN_COUNT"  in ''|*[!0-9]*) FAN_COUNT=0  ;; esac

# ── Reconcile a data file with the current layout ─────────────────────────
# prepare_series <data-file> <tag> <paths> <count> <label>
# Outcome: the file carries a matching header and is safe to append to, or the
# old file is rotated aside and a fresh one started. Never appends across two
# layouts — mixing them corrupts every historical row with no way to tell
# afterwards which rows meant what.
prepare_series() {
  _ps_f="$1"; _ps_tag="$2"; _ps_paths="$3"; _ps_n="$4"; _ps_label="$5"
  [ -n "$_ps_paths" ] || return 0        # no map yet — nothing to check

  if [ ! -s "$_ps_f" ]; then
    printf '%s\t%s\n' "$_ps_tag" "$_ps_paths" > "$_ps_f"
    return 0
  fi

  _ps_first=""
  read -r _ps_first 2>/dev/null < "$_ps_f"

  case "$_ps_first" in
    "$_ps_tag"*)
      _ps_old="${_ps_first#*	}"
      [ "$_ps_old" = "$_ps_paths" ] && return 0
      rotate_series "$_ps_f" "$_ps_tag" "$_ps_paths" "$_ps_label layout changed"
      return 0
      ;;
  esac

  # No header: written before schema headers existed. Those rows came from
  # whatever layout was current at the time, which cannot be recovered — but
  # the column count of the last row catches the case that actually matters
  # (entries added or removed).
  _ps_cols=$(awk -v tag="$_ps_tag" '
    index($0, tag)==1 {next}
    NF>0 {c=NF}
    END{print c+0}' FS='\t' "$_ps_f")

  if [ "$_ps_cols" -eq "$(( _ps_n + 1 ))" ]; then
    {
      printf '%s\t%s\n' "$_ps_tag" "$_ps_paths"
      cat "$_ps_f"
    } > "$WORK/migrated" && replace "$WORK/migrated" "$_ps_f"
    logger -t temp-history -p daemon.notice \
      "migrated $_ps_f to schema $_ps_tag ($_ps_n $_ps_label)"
  else
    rotate_series "$_ps_f" "$_ps_tag" "$_ps_paths" \
      "column count $_ps_cols does not match $_ps_n $_ps_label"
  fi
}

rotate_series() {  # rotate_series <file> <tag> <paths> <reason>
  _rs_f="$1"; _rs_tag="$2"; _rs_paths="$3"; _rs_why="$4"
  _rot="${_rs_f}.$(date +%Y%m%d%H%M%S).old"
  mv "$_rs_f" "$_rot" 2>/dev/null
  printf '%s\t%s\n' "$_rs_tag" "$_rs_paths" > "$_rs_f"
  ROTATED="$_rot"
  event warning "$_rs_why — previous data kept as $_rot, started a fresh series"
}

# ── commit_buffer <buffer> <destination> <columns> ────────────────────────
# Appends the buffer to its file and leaves the number of rows in COMMITTED.
# <columns> is how many fields a row must have, 0 for any: the sensor map may
# have been replaced since the oldest row in RAM was written, and a row from
# the old layout must not end up under the new header.
COMMITTED=0
commit_buffer() {
  _cb="$1"; _cd="$2"; _cc="$3"; _cp="$1.flushing"
  COMMITTED=0

  # A .flushing file is left behind when a previous run was interrupted. It
  # goes first, so the order is kept.
  if [ -s "$_cb" ]; then
    if [ -s "$_cp" ]; then
      mv "$_cb" "$_cb.$$" 2>/dev/null && cat "$_cb.$$" >> "$_cp" && rm -f "$_cb.$$"
    else
      mv "$_cb" "$_cp" 2>/dev/null
    fi
  fi
  [ -s "$_cp" ] || { rm -f "$_cp"; return 0; }

  if [ "$_cc" -gt 0 ]; then
    awk -F'\t' -v n="$_cc" 'NF == n' "$_cp" > "$WORK/rows" 2>/dev/null
  else
    cat "$_cp" > "$WORK/rows"
  fi
  _cn=$(lines "$WORK/rows"); _all=$(lines "$_cp")
  [ "$_cn" -lt "$_all" ] && \
    event warning "$(( _all - _cn )) buffered rows did not fit the current columns of $_cd and were left out"

  if [ "$_cn" -gt 0 ]; then
    # An append cut short by a power failure leaves the file without a final
    # newline, and the next row would then be glued onto the broken one.
    [ -s "$_cd" ] && [ -n "$(tail -c 1 "$_cd" 2>/dev/null)" ] && echo >> "$_cd"
    if ! cat "$WORK/rows" >> "$_cd" 2>/dev/null; then
      # Back into the buffer, where the page still shows them and the next
      # flush tries again.
      { cat "$_cp"; if [ -f "$_cb" ]; then cat "$_cb"; fi; } > "$_cb.back" &&
        mv "$_cb.back" "$_cb" && rm -f "$_cp"
      FAILED="$_cd"
      return 1
    fi
    TOUCHED="$TOUCHED $_cd"
  fi
  rm -f "$_cp"
  COMMITTED="$_cn"
  return 0
}

# ── trim_series <file> <rows to keep> ─────────────────────────────────────
trim_series() {
  [ -s "$1" ] || return 0
  _tn=$(lines "$1"); _tf=""
  read -r _tf 2>/dev/null < "$1"
  case "$_tf" in '#'*) _tn=$(( _tn - 1 )) ;; *) _tf="" ;; esac
  [ "$_tn" -gt "$(( $2 + $2 / 4 ))" ] || return 0
  {
    [ -n "$_tf" ] && printf '%s\n' "$_tf"
    tail -n "$2" "$1"
  } > "$WORK/trimmed" && replace "$WORK/trimmed" "$1"
}

prepare_series "$HISTORY_FILE" "$TEMP_TAG" "$TEMP_PATHS" "$TEMP_COUNT" "sensors"
[ "$FAN_COUNT" -gt 0 ] && \
  prepare_series "$FAN_FILE" "$FAN_TAG" "$FAN_PATHS" "$FAN_COUNT" "fans"

_tc=0; [ "$TEMP_COUNT" -gt 0 ] && _tc=$(( TEMP_COUNT + 1 ))
_fc=0; [ "$FAN_COUNT"  -gt 0 ] && _fc=$(( FAN_COUNT + 1 ))
commit_buffer "$BUF_FILE"   "$HISTORY_FILE" "$_tc"; FLUSHED_TEMP=$COMMITTED
commit_buffer "$UPTIME_BUF" "$UPTIME_FILE"  2;      FLUSHED_UPTIME=$COMMITTED
commit_buffer "$SYS_BUF"    "$SYS_FILE"     4;      FLUSHED_SYS=$COMMITTED
# With nothing buffered this touches no file at all, so a fanless router never
# has a fan-history.tsv.
commit_buffer "$FAN_BUF"    "$FAN_FILE"     "$_fc"; FLUSHED_FAN=$COMMITTED

# ── Daily rollup ────────────────────────────────────────────────────
# max_rows caps the 15-minute series at 30 days, so everything older is gone
# for good — which makes the one question this data is really good for
# unanswerable: is this router running hotter than it did six months ago?
#
# One row per sensor per day, min/max/mean, in a file that is NEVER trimmed.
# Fans, CPU and memory have rows of their own: on a fan-cooled router the fan
# holds the temperature, so a clogged heatsink shows up as rising rpm long
# before it shows up as rising degrees. The last column is how many samples
# the row was made from (96 is a complete day), so a day the router was mostly
# off can be told apart. About half a kilobyte a day.
#
# FORMAT:  day  key  name  min  max  mean  n
#   key    1..N  temperature sensor, by position in temp-sensors.conf
#          f1..  fan, by position in fan-sensors.conf
#          cpu   CPU %       mem  RAM %       memc  RAM including cache %
#
# Long format rather than a wide row per day, because the sensor set can
# change: a wide layout would need the same rotate-on-change machinery as the
# main series, and a changed sensor set would orphan every historical column.
# In long format a new sensor is simply new rows. Rows written before 1.2.0
# have no seventh column and stay exactly as they are.
#
# TODAY IS DELIBERATELY EXCLUDED. Its average is not yet an average of
# anything, and rewriting the same day's row on every manual flush would be a
# flash write per flush for a number that keeps changing.
#
# Days already recorded are never recomputed: the rows behind them may since
# have been trimmed away, and the range would silently narrow.
roll_daily() {
  set --
  [ -s "$HISTORY_FILE" ] && set -- "$@" kind=t "$HISTORY_FILE"
  [ -s "$FAN_FILE" ]     && set -- "$@" kind=f "$FAN_FILE"
  [ -s "$SYS_FILE" ]     && set -- "$@" kind=s "$SYS_FILE"
  [ $# -gt 0 ] || return 0

  : > "$WORK/daily.new"
  _rd=$(awk -v tnames="$TEMP_NAMES" -v fnames="$FAN_NAMES" \
            -v today="$(date '+%Y-%m-%d')" -v daily="$DAILY_FILE" \
            -v rows="$WORK/daily.new" '
  BEGIN {
    FS = "\t"
    nt = split(tnames, tn, "\t")
    nf = split(fnames, fn, "\t")
    sk[1] = "cpu"; sk[2] = "mem"; sk[3] = "memc"
    sn[1] = "CPU Usage"; sn[2] = "RAM Used"; sn[3] = "RAM + Cache"
    newest = ""; old_format = 0
    while ((getline line < daily) > 0) {
      if (substr(line, 1, 1) == "#") {
        if (substr(line, 1, 5) != "#tdh2") old_format = 1
        continue
      }
      split(line, f, "\t")
      seen[f[1] "\t" f[2]] = 1
      if (f[1] "" > newest "") newest = f[1]
    }
    close(daily)
  }
  /^#/ { next }
  $1 + 0 <= 0 { next }
  {
    day = strftime("%Y-%m-%d", $1 + 0)
    if (day == today) next
    for (i = 2; i <= NF; i++) {
      if ($i == "") continue
      v = $i + 0
      # 0.0 degrees means unreadable, not cold. For the others only a negative
      # number means that: 0 rpm is a stopped fan and 0 % an idle CPU.
      if (kind == "t") { if (v <= 0) continue } else if (v < 0) continue
      c = i - 1
      if (kind == "t")      key = c ""
      else if (kind == "f") key = "f" c
      else                  key = sk[c]
      if (key == "") continue
      k = day "\t" key
      if (k in seen) continue
      if (!(k in cnt)) {
        if (kind == "t")      name[k] = (c <= nt) ? tn[c] : "sensor " c
        else if (kind == "f") name[k] = (c <= nf) ? fn[c] : "fan " c
        else                  name[k] = sn[c]
        unit[k] = kind
        mn[k] = v; mx[k] = v
      }
      if (v < mn[k]) mn[k] = v
      if (v > mx[k]) mx[k] = v
      sum[k] += v; cnt[k]++
    }
  }
  END {
    n = 0; backfill = 0
    for (k in cnt) {
      split(k, kf, "\t")
      fmt = (unit[k] == "f") ? "%s\t%s\t%s\t%d\t%d\t%.0f\t%d\n" : "%s\t%s\t%s\t%.1f\t%.1f\t%.1f\t%d\n"
      printf fmt, kf[1], kf[2], name[k], mn[k], mx[k], sum[k] / cnt[k], cnt[k] > rows
      if (kf[1] "" <= newest "") backfill = 1
      n++
    }
    close(rows)
    if (n == 0)                             print "none"
    else if (newest == "" || old_format || backfill) print "rebuild"
    else                                    print "append"
  }' "$@" 2>/dev/null)

  case "$_rd" in
    append)
      # Every new row is for a later day than anything recorded: add them at
      # the end and leave the rest of the file alone.
      sort_rows "$WORK/daily.new"
      [ -n "$(tail -c 1 "$DAILY_FILE" 2>/dev/null)" ] && echo >> "$DAILY_FILE"
      if cat "$WORK/daily.new" >> "$DAILY_FILE" 2>/dev/null; then
        TOUCHED="$TOUCHED $DAILY_FILE"
      else
        FAILED="$DAILY_FILE"
      fi
      ;;
    rebuild)
      # First run, or older days to fill in — the first flush after upgrading
      # adds 30 days of fan and CPU rows. Old and new rows are sorted together
      # in RAM, and the result replaces the file in one step.
      {
        [ -f "$DAILY_FILE" ] && grep -v '^#' "$DAILY_FILE"
        cat "$WORK/daily.new"
      } > "$WORK/daily.all"
      sort_rows "$WORK/daily.all"
      {
        printf '%s\n' "$DAILY_HDR"
        cat "$WORK/daily.all"
      } > "$WORK/daily.out"
      replace "$WORK/daily.out" "$DAILY_FILE"
      ;;
  esac

  DAILY_ROWS=$(grep -vc '^#' "$DAILY_FILE" 2>/dev/null)
  case "$DAILY_ROWS" in ''|*[!0-9]*) DAILY_ROWS=0 ;; esac
}

# Sorts a file in place, by whole lines, and only believes the result when no
# line went missing.
#
# WHOLE LINES because OpenWrt builds BusyBox without FEATURE_SORT_BIG. There
# -k, -t and -o are accepted, exit 0, and do nothing: an earlier version
# trusted `sort -o`, and replaced this file with an empty one every night.
# Each row starts with its date, so a plain sort is all that is needed.
sort_rows() {
  sort "$1" > "$WORK/sorted" 2>/dev/null
  if [ "$(lines "$WORK/sorted")" = "$(lines "$1")" ]; then
    cat "$WORK/sorted" > "$1"
  fi
}

# The rollup comes before the trim: with a small max_rows the rows it needs
# would otherwise be gone by the time it looks.
roll_daily

trim_series "$HISTORY_FILE" "$MAX_ROWS"
trim_series "$UPTIME_FILE"  "$MAX_ROWS"
trim_series "$SYS_FILE"     "$MAX_ROWS"
trim_series "$FAN_FILE"     "$MAX_ROWS"

# ── The event log ─────────────────────────────────────────────────────────
# Last, so that anything recorded above is in it. Copies named after a process
# id are events that log-event.sh could not write to flash itself.
for _le in "$EVENT_BUF".[0-9]*; do
  [ -f "$_le" ] && cat "$_le" >> "$EVENT_BUF.flushing" && rm -f "$_le"
done
if [ -s "$EVENT_BUF" ] || [ -s "$EVENT_BUF.flushing" ]; then
  [ -s "$EVENT_FILE" ] || printf '%s\tts\tlevel\tmessage\n' "$EVENT_TAG" > "$EVENT_FILE"
  commit_buffer "$EVENT_BUF" "$EVENT_FILE" 0
  FLUSHED_EVENTS=$COMMITTED
  trim_series "$EVENT_FILE" "$MAX_EVENTS"
fi

# shellcheck disable=SC2086  # a list of our own paths, none with a space
durable $TOUCHED

if [ -n "$FAILED" ]; then
  logger -t temp-history -p daemon.err "cannot write $FAILED — is the flash full?"
  printf '{"status":"error","error":"cannot write %s — is the flash full?"}\n' "$FAILED" >&3
  exit 0
fi

_rj=""
[ -n "$ROTATED" ] && _rj=",\"rotated\":\"$ROTATED\""
printf '{"status":"ok","flushed_temp":%d,"flushed_uptime":%d,"flushed_fan":%d,"flushed_sys":%d,"flushed_events":%d,"daily_rows":%d%s}\n' \
  "$FLUSHED_TEMP" "$FLUSHED_UPTIME" "$FLUSHED_FAN" "$FLUSHED_SYS" \
  "$FLUSHED_EVENTS" "$DAILY_ROWS" "$_rj" >&3
exit 0
