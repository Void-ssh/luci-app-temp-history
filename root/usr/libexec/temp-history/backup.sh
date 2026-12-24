#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright (C) 2026 Void
# backup.sh create           writes a .tar.gz to stdout
# backup.sh restore <file>   merges one back in, prints JSON
#
# For the one thing the package cannot protect the history from on its own: a
# factory reset. A reboot is covered by /etc/init.d/temp-history and a firmware
# upgrade by /lib/upgrade/keep.d/luci-app-temp-history.
#
# Used by the two buttons in the Settings panel, and from a script as
#     sh /usr/libexec/temp-history/setup.sh backup  <file>
#     sh /usr/libexec/temp-history/setup.sh restore <file>
#
# RESTORING MERGES. It is normally done on a router that has already been
# collecting for a while again, so what is there is kept and the backup fills
# in around it. Restoring the same file twice adds nothing the second time.
#
# THE SENSORS NEED NOT BE IN THE SAME PLACE. A new firmware can renumber
# hwmon devices, and a reset forgets a hand-edited sensor list. So:
#   • if everything on the backup's list exists here, that list is used again,
#     with its names and its order;
#   • if not, this router's list stays, and each sensor is found in the backup
#     by path, or failing that by name.
# Only when not a single one can be found is the backup refused.
#
# THE FILE IS NOT TRUSTED. It comes back in through a browser upload, so:
#   • members are read one at a time by name, to stdout. Nothing is unpacked,
#     so there is no path or link in it that could lead anywhere;
#   • readings must be numbers in rows of the right width;
#   • a fan entry must point at a pwm file under /sys. fan-control.sh writes to
#     that path as root;
#   • only known options are taken from the settings, and only plain numbers.
#
# NOT restored: the GL.iNet setpoints. They describe what was changed in the
# firmware the backup was made on, which is not the firmware there is now.

DATA_DIR="/root/website"
SENSOR_MAP="$DATA_DIR/temp-sensors.conf"
FAN_MAP="$DATA_DIR/fan-sensors.conf"
BUF_FILE="/tmp/temp-history-buf.log"
UPTIME_BUF="/tmp/uptime-history-buf.log"
FAN_BUF="/tmp/fan-history-buf.log"
SYS_BUF="/tmp/sys-history-buf.log"
EVENT_BUF="/tmp/temp-history-events.log"
LOCK_DIR="/tmp/temp-history-flush.lock"
WORK="/tmp/temp-history-backup.$$"
FLUSH_SCRIPT="/usr/libexec/temp-history/flush-temp-history.sh"
LOG_EVENT="/usr/libexec/temp-history/log-event.sh"
CONFIG_FILE="/etc/config/temp_history"
CGI="/www/cgi-bin/get-temp-history.cgi"

MAX_FILE=33554432        # 32 MB for one member, unpacked. A year is under 2.

exec 3>&1 1>&2           # stdout is the result and nothing else

ACTION="$1"
LOCKED=0
cleanup() {
  rm -rf "$WORK"
  [ "$LOCKED" = "1" ] && rmdir "$LOCK_DIR" 2>/dev/null
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP
mkdir -p "$WORK/in" "$WORK/out"

die() {  # die <message>
  [ "$ACTION" = "restore" ] && printf '{"status":"error","error":"%s"}\n' "$1" >&3
  printf '%s\n' "$1" >&2
  exit 1
}

# The lock the flush takes, so neither ever sees the other half done.
lock() {
  _lk=0
  until mkdir "$LOCK_DIR" 2>/dev/null; do
    _lk=$(( _lk + 1 ))
    [ "$_lk" -ge 10 ] && die "a flush is running, try again shortly"
    sleep 1
  done
  LOCKED=1
}
unlock() { rmdir "$LOCK_DIR" 2>/dev/null; LOCKED=0; }

lines() {
  [ -f "$1" ] || { printf '0'; return 0; }
  set -- $(wc -l < "$1" 2>/dev/null)
  printf '%s' "${1:-0}"
}

# ── create ────────────────────────────────────────────────────────────────
# Flash first, then what is still in RAM. Nothing on the router is changed.
create() {
  lock
  for _c in "temp-history.tsv $BUF_FILE"  "fan-history.tsv $FAN_BUF" \
            "sys-history.tsv $SYS_BUF"    "uptime-history.tsv $UPTIME_BUF" \
            "events.tsv $EVENT_BUF"       "temp-daily.tsv -" \
            "temp-sensors.conf -"         "fan-sensors.conf -" \
            "temp-reset.conf -"           "sys-reset.conf -"; do
    _cn="${_c%% *}"; _cr="${_c#* }"
    { [ -f "$DATA_DIR/$_cn" ] && cat "$DATA_DIR/$_cn"
      [ -f "$_cr" ] && cat "$_cr"
    } > "$WORK/out/$_cn" 2>/dev/null
    [ -s "$WORK/out/$_cn" ] || rm -f "$WORK/out/$_cn"
  done
  unlock
  [ -f "$CONFIG_FILE" ] && cp "$CONFIG_FILE" "$WORK/out/temp_history"

  _model=""
  read -r _model 2>/dev/null < /tmp/sysinfo/model
  _ver=$(sed -n 's/^PKG_VERSION="\([0-9.]*\)"$/\1/p' "$CGI" 2>/dev/null | head -n 1)
  {
    printf 'format=1\n'
    printf 'created=%s\n' "$(date +%s)"
    printf 'version=%s\n' "${_ver:-dev}"
    printf 'model=%s\n' "$_model"
  } > "$WORK/out/manifest"

  ( cd "$WORK/out" && tar -cf - * ) | gzip -c >&3
}

# ── Column maps ───────────────────────────────────────────────────────────
# clean_map <temp|fan> <file>: the usable lines of a map, with anything that
# does not look like one of ours left out.
clean_map() {
  [ -f "$2" ] || return 0
  awk -v kind="$1" '
  function good(p, re) { return p == "-" || (p ~ re && p !~ /\/\.\.\//) }
  BEGIN { FS = "\t"; OFS = "\t" }
  /^#/ { next }
  { gsub(/[\001-\010\013-\037]/, "") }
  kind == "temp" && NF >= 2 && $1 != "-" && good($1, "^/(sys|proc|tmp|var)/") { print $1, $2 }
  kind == "fan" && NF >= 2 {
    if ($3 == "") $3 = "-"
    if ($4 == "") $4 = "-"
    if (good($1, "^/sys/.*/fan[0-9]+_input$") && good($3, "^/sys/.*/pwm[0-9]+$") &&
        good($4, "^/sys/.*/pwm[0-9]+_enable$") && ($1 != "-" || $3 != "-"))
      print $1, $2, $3, $4
  }' "$2"
}

# True when every path the map names exists on this router.
map_is_here() {  # map_is_here <clean map>
  [ -s "$1" ] || return 1
  while IFS="	" read -r _p1 _p2 _p3 _p4; do
    for _p in "$_p1" "$_p3" "$_p4"; do
      case "$_p" in ''|-) continue ;; esac
      [ -e "$_p" ] || return 1
    done
  done < "$1"
  return 0
}

# match_columns <source map> <target map>
# For each target column, the source column that holds it: by path first, then
# by name among those not taken yet. "0" where there is none.
#
# (FILENAME rather than the usual NR == FNR: that one takes the second file for
# the first when the first is empty, and a router without a fan has one.)
match_columns() {
  awk '
  function id() { return ($1 == "-" && $3 != "") ? $3 : $1 }
  BEGIN { FS = "\t" }
  FILENAME == ARGV[1] { ns++; path[ns] = id(); name[ns] = $2; next }
  { nt++; tpath[nt] = id(); tname[nt] = $2 }
  END {
    for (t = 1; t <= nt; t++)
      for (s = 1; s <= ns; s++)
        if (!used[s] && path[s] == tpath[t]) { hit[t] = s; used[s] = 1; break }
    for (t = 1; t <= nt; t++) {
      if (hit[t]) continue
      for (s = 1; s <= ns; s++)
        if (!used[s] && name[s] == tname[t]) { hit[t] = s; used[s] = 1; break }
    }
    sep = ""
    for (t = 1; t <= nt; t++) { printf "%s%d", sep, hit[t]; sep = " " }
    printf "\n"
  }' "$1" "$2"
}

# map_header <tag> <target map>
map_header() {
  awk -v tag="$1" 'BEGIN { FS = "\t"; printf "%s", tag }
    { printf "\t%s", ($1 == "-" && $3 != "" ? $3 : $1) } END { printf "\n" }' "$2"
}

# ── Rows ──────────────────────────────────────────────────────────────────
# remap_rows <file> <source columns> <column list> <value for a missing one>
# Rows of numbers of the right width, their columns put in the target order.
# Nothing at all when not one column is wanted.
remap_rows() {
  case "$3" in *[1-9]*) ;; *) return 0 ;; esac
  [ -f "$1" ] || return 0
  awk -v cols="$2" -v list="$3" -v none="$4" -v hi="$(( NOW + 86400 ))" '
  BEGIN { FS = "\t"; n = split(list, src, " ") }
  NF != cols + 1 || $1 !~ /^[0-9]+$/ || $1 < 1000000000 || $1 > hi { next }
  {
    out = $1
    for (i = 1; i <= n; i++) {
      v = (src[i] > 0) ? $(src[i] + 1) : none
      if (v !~ /^-?[0-9]+(\.[0-9]+)?$/) v = none
      out = out "\t" v
    }
    print out
  }' "$1"
}

# merge_rows <current rows> <backup rows>: by time, one row per moment, and
# where both have one the current row is kept.
merge_rows() {
  awk 'BEGIN { FS = "\t" } !($1 in seen) { seen[$1] = 1; print }' "$1" "$2" \
    > "$WORK/merged"
  sort "$WORK/merged"
}

# remap_daily <file> <temp column list> <fan column list>
# The rollup names its rows by position in the map. A sensor that is no longer
# on the list keeps its rows, under a key nothing else will ever use.
remap_daily() {
  [ -f "$1" ] || return 0
  awk -v tl="$2" -v fl="$3" '
  BEGIN {
    FS = "\t"; OFS = "\t"
    n = split(tl, a, " "); for (i = 1; i <= n; i++) if (a[i] > 0) to[a[i] ""] = i ""
    n = split(fl, a, " "); for (i = 1; i <= n; i++) if (a[i] > 0) to["f" a[i]] = "f" i
    to["cpu"] = "cpu"; to["mem"] = "mem"; to["memc"] = "memc"
  }
  /^#/ || (NF != 6 && NF != 7) || $1 !~ /^20[0-9][0-9]-[01][0-9]-[0-3][0-9]$/ { next }
  $2 !~ /^(x?f?[0-9]+|cpu|mem|memc)$/ { next }
  $4 !~ /^[0-9.]+$/ || $5 !~ /^[0-9.]+$/ || $6 !~ /^[0-9.]+$/ { next }
  { if ($2 in to) $2 = to[$2]; else if ($2 !~ /^x/) $2 = "x" $2; print }' "$1"
}

put() {  # put <new file> <destination>
  if cat "$1" > "$2.tmp" 2>/dev/null; then
    fsync "$2.tmp" 2>/dev/null || sync
    mv "$2.tmp" "$2" && return 0
  fi
  rm -f "$2.tmp"
  die "cannot write $2 — is the flash full?"
}

data() { [ -f "$1" ] && grep -v '^#' "$1"; }

# A map as it was written, comments and all, provided clean_map found nothing
# in it to leave out. Otherwise the cleaned one.
original_or_clean() {  # original_or_clean <original> <clean>
  if [ "$(data "$1")" = "$(cat "$2")" ]; then cat "$1"; else cat "$2"; fi
}

# ── restore ───────────────────────────────────────────────────────────────
restore() {
  _f="$1"
  [ -s "$_f" ] || die "no such file"
  tar -tzf "$_f" > "$WORK/list" 2>/dev/null || die "not a .tar.gz file"

  for _m in manifest temp-history.tsv fan-history.tsv sys-history.tsv \
            uptime-history.tsv temp-daily.tsv events.tsv temp-sensors.conf \
            fan-sensors.conf temp-reset.conf sys-reset.conf temp_history; do
    _e=$(grep -x -e "$_m" -e "\./$_m" "$WORK/list" | head -n 1)
    [ -n "$_e" ] || continue
    tar -xzOf "$_f" "$_e" 2>/dev/null | head -c "$(( MAX_FILE + 1 ))" > "$WORK/in/$_m"
    set -- $(wc -c < "$WORK/in/$_m")
    [ "${1:-0}" -le "$MAX_FILE" ] || die "$_m in this file is too large"
  done
  grep -qx 'format=1' "$WORK/in/manifest" 2>/dev/null ||
    die "this is not a temperature history backup"
  CREATED=$(sed -n 's/^created=\([0-9][0-9]*\)$/\1/p' "$WORK/in/manifest" | head -n 1)
  CREATED="${CREATED:-0}"

  clean_map temp "$WORK/in/temp-sensors.conf" > "$WORK/b.temp"
  clean_map fan  "$WORK/in/fan-sensors.conf"  > "$WORK/b.fan"
  [ -s "$WORK/b.temp" ] || die "the backup holds no sensor list"

  # Everything still in RAM goes to flash first, so there is one set of files
  # to merge with. It also refuses to run before the clock has been set.
  _fl=$(sh "$FLUSH_SCRIPT" 2>/dev/null)
  case "$_fl" in
    *'"status":"clock"'*) die "the router clock has not been set yet, try again in a minute" ;;
  esac

  lock
  NOW=$(date +%s)
  mkdir -p "$DATA_DIR"
  clean_map temp "$SENSOR_MAP" > "$WORK/c.temp"
  clean_map fan  "$FAN_MAP"    > "$WORK/c.fan"

  # Which list of sensors to go on with, and where each column comes from.
  if [ ! -s "$WORK/c.temp" ] || map_is_here "$WORK/b.temp"; then
    original_or_clean "$WORK/in/temp-sensors.conf" "$WORK/b.temp" > "$WORK/new.temp"
  else
    # Ours, with the names the backup had for the same paths.
    awk 'BEGIN { FS = "\t"; OFS = "\t" }
      FILENAME == ARGV[1] { nm[$1] = $2; next }
      /^#/ { print; next }
      { if ($1 in nm) $2 = nm[$1]; print }' "$WORK/b.temp" "$SENSOR_MAP" > "$WORK/new.temp"
  fi
  if map_is_here "$WORK/b.fan"; then
    original_or_clean "$WORK/in/fan-sensors.conf" "$WORK/b.fan" > "$WORK/new.fan"
  elif [ -f "$FAN_MAP" ]; then
    cat "$FAN_MAP" > "$WORK/new.fan"
  fi
  clean_map temp "$WORK/new.temp" > "$WORK/t.temp"
  clean_map fan  "$WORK/new.fan"  > "$WORK/t.fan"

  BT=$(match_columns "$WORK/b.temp" "$WORK/t.temp")
  CT=$(match_columns "$WORK/c.temp" "$WORK/t.temp")
  BF=$(match_columns "$WORK/b.fan"  "$WORK/t.fan")
  CF=$(match_columns "$WORK/c.fan"  "$WORK/t.fan")
  FOUND=0
  for _x in $BT; do [ "$_x" != "0" ] && FOUND=$(( FOUND + 1 )); done
  [ "$FOUND" -gt 0 ] || die "none of the sensors in this backup exist on this router"

  # The four series
  for _s in "temp-history.tsv #th1 temp 0.0" "fan-history.tsv #fh1 fan -1" \
            "sys-history.tsv - 3 -1" "uptime-history.tsv - 1 0"; do
    set -- $_s
    _file="$1"; _tag="$2"; _kind="$3"; _none="$4"
    [ -s "$WORK/in/$_file" ] || continue
    case "$_kind" in
      temp) _bn=$(lines "$WORK/b.temp"); _cn=$(lines "$WORK/c.temp"); _bl="$BT"; _cl="$CT" ;;
      fan)  _bn=$(lines "$WORK/b.fan");  _cn=$(lines "$WORK/c.fan");  _bl="$BF"; _cl="$CF"
            [ -s "$WORK/t.fan" ] || continue ;;
      3)    _bn=3; _cn=3; _bl="1 2 3"; _cl="1 2 3" ;;
      1)    _bn=1; _cn=1; _bl="1"; _cl="1" ;;
    esac
    remap_rows "$DATA_DIR/$_file" "$_cn" "$_cl" "$_none" > "$WORK/cur"
    remap_rows "$WORK/in/$_file"  "$_bn" "$_bl" "$_none" > "$WORK/bak"
    {
      [ "$_tag" = "-" ] || map_header "$_tag" "$WORK/t.$_kind"
      merge_rows "$WORK/cur" "$WORK/bak"
    } > "$WORK/new"
    [ "$_kind" = "temp" ] && \
      ROWS=$(( $(lines "$WORK/new") - 1 - $(lines "$WORK/cur") ))
    put "$WORK/new" "$DATA_DIR/$_file"
  done

  # The daily rollup. Where both have a day, the row made from more samples.
  if [ -s "$WORK/in/temp-daily.tsv" ]; then
    remap_daily "$DATA_DIR/temp-daily.tsv"  "$CT" "$CF" > "$WORK/cur"
    remap_daily "$WORK/in/temp-daily.tsv"   "$BT" "$BF" > "$WORK/bak"
    awk 'BEGIN { FS = "\t" }
      { k = $1 "\t" $2; n = (NF >= 7) ? $7 + 0 : 0 }
      !(k in row) || n > cnt[k] { row[k] = $0; cnt[k] = n }
      END { for (k in row) print row[k] }' "$WORK/cur" "$WORK/bak" > "$WORK/merged"
    {
      printf '#tdh2\tday\tsensor\tname\tmin\tmax\tmean\tn\n'
      sort "$WORK/merged"
    } > "$WORK/new"
    DAYS=$(( $(cut -f1 "$WORK/merged" | sort -u | wc -l) - $(cut -f1 "$WORK/cur" | sort -u | wc -l) ))
    put "$WORK/new" "$DATA_DIR/temp-daily.tsv"
  fi

  # The event log: every line once.
  if [ -s "$WORK/in/events.tsv" ]; then
    data "$DATA_DIR/events.tsv" > "$WORK/cur"
    awk -F'\t' 'NF >= 3 && $1 ~ /^[0-9]+$/ && $2 ~ /^[a-z]+$/' "$WORK/in/events.tsv" > "$WORK/bak"
    cat "$WORK/cur" "$WORK/bak" | sort -u > "$WORK/merged"
    { printf '#ev1\tts\tlevel\tmessage\n'; cat "$WORK/merged"; } > "$WORK/new"
    EVENTS=$(( $(lines "$WORK/merged") - $(lines "$WORK/cur") ))
    put "$WORK/new" "$DATA_DIR/events.tsv"
  fi

  # The moments before which a sensor's records do not count. The later wins.
  # Positions in this file start at 0.
  for _r in "temp-reset.conf $BT" "sys-reset.conf 1 2 3"; do
    _rn="${_r%% *}"
    [ -s "$WORK/in/$_rn" ] || continue
    { data "$WORK/in/$_rn" | awk -v list="${_r#* }" '
        BEGIN { FS = "\t"; n = split(list, a, " "); for (i = 1; i <= n; i++) if (a[i] > 0) to[a[i] - 1] = i - 1 }
        $1 ~ /^[0-9]+$/ && $2 ~ /^[0-9]+$/ && ($1 + 0) in to { printf "%d\t%d\n", to[$1 + 0], $2 }'
      data "$DATA_DIR/$_rn"
    } | awk 'BEGIN { FS = "\t" } $2 + 0 > t[$1] + 0 { t[$1] = $2 }
             END { for (i in t) printf "%d\t%d\n", i, t[i] }' > "$WORK/new"
    [ -s "$WORK/new" ] && put "$WORK/new" "$DATA_DIR/$_rn"
  done

  # The lists last. Until here a failure leaves files whose header names the
  # list that is still in place.
  put "$WORK/new.temp" "$SENSOR_MAP"
  [ -s "$WORK/new.fan" ] && put "$WORK/new.fan" "$FAN_MAP"
  # A reading taken since the flush above has its columns in the old order.
  rm -f "$BUF_FILE" "$FAN_BUF"
  unlock

  # Settings
  if [ -s "$WORK/in/temp_history" ]; then
    mkdir -p "$WORK/uci" && cp "$WORK/in/temp_history" "$WORK/uci/temp_history"
    for _o in warn_temp crit_temp max_rows cgi_write fan_control \
              fan_min_percent fan_override_minutes; do
      _v=$(uci -c "$WORK/uci" -q get "temp_history.main.$_o" 2>/dev/null)
      case "$_o:$_v" in
        cgi_write:auto) ;;
        *:|*:*[!0-9]*|*:???????*) continue ;;   # not a number, or not a sane one
      esac
      uci -q set "temp_history.main.$_o=$_v" && SETTINGS=1
    done
    uci -q commit temp_history
  fi

  _when=$(date -d "@$CREATED" '+%Y-%m-%d %H:%M' 2>/dev/null || printf '%s' "$CREATED")
  [ -f "$LOG_EVENT" ] && sh "$LOG_EVENT" notice \
    "history restored from a backup of $_when: $ROWS readings, $DAYS days"

  # Fills in days that are now complete, and trims to max_rows.
  sh "$FLUSH_SCRIPT" >/dev/null 2>&1

  printf '{"status":"ok","created":%s,"rows":%d,"days":%d,"events":%d,"settings":%d,"sensors":%d,"sensors_in_backup":%d}\n' \
    "$CREATED" "$ROWS" "$DAYS" "$EVENTS" "$SETTINGS" "$FOUND" "$(lines "$WORK/b.temp")" >&3
}

ROWS=0; DAYS=0; EVENTS=0; SETTINGS=0
case "$ACTION" in
  create)  create ;;
  restore) restore "$2" ;;
  *)
    printf 'usage: %s create > file.tar.gz | restore <file.tar.gz>\n' "${0##*/}" >&2
    exit 1
    ;;
esac
exit 0
