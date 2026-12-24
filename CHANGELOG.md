# Changelog

Notable changes to this project, newest first. Format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[semantic versioning](https://semver.org/).

## [1.2.1] — 2026-12-24

### Fixed

- **The fan's card contradicted itself when the fan had been off at every
  reading so far.** Its record comes from one reading every 15 minutes, so with
  the fan at 5228 rpm the card still said "highest 0", with the date of the
  first of the zeros, over an empty bar. What the fan does right now counts as
  well, a fan that was never seen running says so, and with a manual speed the
  bar shows that share.
- The small line of a fan at rest ran through the middle of its box, as if it
  were at half of something. It runs along the bottom now, and that of an idle
  CPU close to it.
- "Manual until …" stayed on the card for up to ten minutes after that time.
  The page now asks again as soon as it is over.

## [1.2.0] — 2026-12-24

A new look that follows the LuCI theme, a long-term view, and a history that
survives reboots, firmware upgrades and, with a backup, a factory reset.

### Changed

- **The page looks like the rest of LuCI.** Cards, buttons and forms are the
  theme's own instead of imitations, and every colour is read off a real card
  and a real progress bar when the page opens, light or dark. A switch between
  the two is followed at once. The tiny monospace capitals are gone; lettering
  has the theme's font and size.
- **The cards say more in less room**: the last 24 hours as a small line in the
  colour the sensor has in the chart, then the records with their dates lined
  up. Pointing at a card makes its line stand out below. "Temp" is left off the
  names, unless two would then read the same.
- **The fan has a strip of its own under the temperatures.** It used to be
  drawn across them against a second scale on the right, which had nothing to
  do with the first. Its card shows who is in control, and a manual speed
  stands out there until it ends.
- **One range control for all the charts.** They always show the same stretch
  of time, so a moment on one is directly above the same moment on the next,
  and the pointer marks it on all of them.
- Fan control, events and settings moved below the charts, and settings are
  ordinary LuCI form rows with their explanations visible.
- Line colours come from a set tested for colour blindness, one for light cards
  and one for dark.
- **The nightly flush writes about 9 KB instead of 519 KB.** It only appends.
  Cutting a series back to `max_rows` means rewriting the file, so that waits
  until it is a quarter over the limit.
- **A sensor sitting right on a threshold no longer fills the event log.** It
  counts as recovered once it is 2 °C below. A day of hovering around 65 °C
  used to be 35 events and is now one.
- An upgrade no longer signs you out: rpcd is reloaded, and only restarted if
  the new methods do not appear.
- A page in a background tab stops asking the router for readings, and catches
  up when it is looked at again.
- Setting or cancelling a manual fan speed takes effect in about a second
  instead of up to three.
- Settings takes at most 8640 history rows, which is 90 days.

### Added

- **Long-term view** (*1y*): the daily summary, finally as a chart. Average per
  day, the range shaded around it, and the highest reading ever recorded.
- **The daily summary covers fans, CPU and memory too**, and how many readings
  each day was made from. Days still in the 15-minute history are filled in by
  the first flush after the upgrade.
- **Backup and restore**, from Settings or as `setup.sh backup <file>` and
  `setup.sh restore <file>`. Restoring adds to what is there, and finds sensors
  again when a new firmware has numbered them differently.
- **Readings still in RAM are saved when the router reboots or shuts down.**
  Every reboot used to lose everything since 01:05.
- **A firmware upgrade with settings kept now keeps the history.** It used to
  delete all of it.
- **An event log of its own**, which survives a reboot. Critical events are
  written to flash at once, because a crash may follow.
- Every series can be exported, readings still in RAM included. The export used
  to end at the last flush, and CPU and memory could not be exported at all.
- Charts can be read with a finger, and the buttons that clear a card's records
  are visible on touch screens.
- The README has a Home Assistant example for `?live=1`.

### Fixed

- **An upgrade with apk ran no install script at all.** apk runs `post-install`
  on a first install only, and `post-upgrade` after that, which the package did
  not have. **This is what was behind the missing `resetHistory` in 1.1.1**, not
  the reload blamed there: rpcd was never told anything. opkg was not affected.
- **The chart hid peaks older than two days.** Older readings are thinned to one
  per hour, then one per four hours, and that one was the first instead of the
  highest. 84.6 °C twelve days ago was on the card and nowhere on the chart.
- **Pointing and zooming were off on routers with a fan**, by up to several
  hours: neither knew that the rpm scale had made the plot narrower.
- **Time was not drawn to scale.** The last two days took up 43 % of a 30-day
  chart, and a 36-hour outage was an ordinary step. Points are now placed by
  time, and an outage is a gap.
- **Names and values were white on white** in a theme that is always light, on a
  computer set to dark.
- **Restarts shortly after another one were not marked**, so most of a crash
  loop was invisible.
- **In themes that change pages without reloading, leaving this page reloaded
  all of LuCI**, because it left its tooltip behind.
- **"Flush failed" and the reason for it were gone after two seconds**, wiped
  off by the refresh that follows a flush. The same happened to the note that a
  series had been set aside. A message about something you did now stays for a
  minute.
- A login with read-only rights is told that it may not change anything. It
  used to be advised to "use the authenticated ubus method".
- The number beside the fan slider was the speed the fan was running at, which
  below the floor is not what *Set* would apply.
- Reset Zoom lit the wrong button, and left the CPU and memory chart zoomed.
- **Text in the events list was treated as HTML**, and a message of another
  program could pass for one of this package's. The same went for sensor and
  fan names.
- A stalled fan with a quotation mark in its name made the page fail with a
  parse error instead of reporting the fan.
- Readings taken after a start but before the clock was set kept the wrong date.
- The dialog for clearing a card's records called them "all-time"; they are
  those of the last 30 days.
- Building with the OpenWrt SDK stopped at `can't read … get-temp-history.cgi`.

## [1.1.2] — 2026-09-26

### Fixed

- **The Fan Settings dialog's minimum-temperature slider and its tick marks
  ignored a new setpoint on GL 4.11.0 beta1 (confirmed on a GL-BE14000 /
  OpenWrt 25.12-SNAPSHOT).** `glfan-setpoints.sh`'s web-UI patch had a
  context guard requiring the word "temperature" within 40 characters of a
  match, added to stop one substitution from corrupting an unrelated
  expression elsewhere in the bundle. On this firmware the guard also caught
  two substitutions it was never meant to: the slider's own bounds
  (`attrs:{min:...,max:...}`) and its tick-mark labels (`marks:t.tMarks`)
  both sit in plain Vue slider config next to `"show-tooltip"` and
  `"main-slider"`, with no "temperature" text nearby — so both were silently
  skipped. The banner text and the drag-clamp logic updated correctly
  (their matches sit right next to `this.temperature=`), which made the
  partial failure easy to miss: the dialog looked right until you actually
  tried to drag past the old bound or read the labels under the track.

  Root cause, on this firmware specifically: the computed property the whole
  live-config approach relied on (`minimumTemperature(){const{minimum_
  temperature:t}=this.softwareFeature;...}`) is gone. GL 4.11.0 beta1
  hardcodes the display range as literals instead of reading it from
  config at all, so `ui_patch` is no longer optional on this build — the
  no-bundle-patching path confirmed working back on GL 4.9.1 / OpenWrt
  21.02 does not carry forward.

  Fixed by dropping the guard on just these two substitutions and applying
  them unconditionally, on the strength of the pattern shape alone
  (`attrs:{min:NN,max:NN,"show-tooltip"...}` and the literal identifier
  `t.tMarks` are specific enough on their own that they don't need it).
  Verified against the router's own `check` dry-run output before and after,
  and confirmed on hardware: both the slider and its tick labels now track
  the configured minimum.

## [1.1.1] — 2026-09-18

### Fixed

- **New ubus methods were not registered until rpcd was restarted by hand.**
  Install ran `/etc/init.d/rpcd reload`, which re-reads the ACLs but leaves a
  newly added method missing from the plugin's table — confirmed on a live
  router, where `resetHistory` was absent from `ubus -v list luci.temp-status`
  until rpcd was restarted. Methods with a CGI fallback degraded quietly; the
  ones without (fan control, setpoints, reset) simply failed.

  Install now restarts rpcd, falling back to a reload if that fails. The cost
  is that ubus sessions are dropped, so an admin signed in during an upgrade
  may have to sign in again — a far smaller surprise than a control that does
  nothing until someone thinks to restart a daemon.

- The matching error message now says what to do — restart rpcd and sign in
  again — instead of suggesting `ubus list`, which confirms a method is missing
  without hinting at the cause.

## [1.1.0] — 2026-09-18

### Added

- **Start a fresh series, from Settings.** Two buttons, because the two
  actions differ in kind and one combined "wipe" would have to be as
  frightening as its worst half:

  - **Rebuild daily summary** sets `temp-daily.tsv` aside. This is a *repair*,
    not a loss — the next flush recomputes every complete day still present in
    the 15-minute series. No confirmation, because nothing meaningful is at
    risk.
  - **Wipe all history** sets every series aside as well: temperatures, fan,
    CPU/memory, uptime and the rollup. Confirmed, and the dialog names the
    recorded row count so the number itself gives you pause. It also clears
    the RAM buffers — leaving them would let the next flush append readings
    from before the reset onto the fresh file, exactly the mixing the schema
    header exists to prevent — and the per-sensor min/max cutoffs, which with
    no readings left could only hide the new series from itself.

  **Nothing is deleted.** Each file is renamed to `<name>.<timestamp>.old`,
  the same thing a sensor-set change has always done. A mis-click costs an
  `mv` over SSH rather than six months of readings, and the page reports the
  paths so they can be removed deliberately.

  The helper takes the **same lock as the flush**: renaming a series out from
  under a running flush would let it append to a file nobody will read again.
  `resetHistory` is on both rpcd backends and, like the setpoints, deliberately
  absent from the CGI — destructive and unauthenticated do not belong in the
  same endpoint.

## [1.0.2] — 2026-09-18

### Fixed

- **The daily rollup was being destroyed on every flush.** On OpenWrt 25.12
  this build of `sort` accepts `-o`, exits 0, writes the sorted text to
  **stdout**, and creates no file. The rollup code took that exit status as
  success, truncated `temp-daily.tsv`, and refilled it from the file that was
  never written — leaving a bare header. So the one file in this package that
  is *never trimmed*, the one that exists to answer "is this router hotter
  than it was six months ago", accumulated nothing at all. Silently, while the
  flush reported success.

  The stray stdout from that same `sort` is what produced the
  "unexpected output from flush helper" banner in 1.0.1.

  Two changes: the sort writes through a plain redirect rather than `-o`, and
  the result is built in a third file and moved into place only once it is
  known good. The old code destroyed the data *before* knowing the replacement
  was usable, which is what turned an unsupported option into data loss.

  The regression test stubs a `sort` that behaves exactly like that one. It has
  to run under **dash**: BusyBox ash resolves `sort` as a built-in applet and
  never consults `PATH`, so under ash the stub is invisible.

## [1.0.1] — 2026-09-18

### Fixed

- **"Flush failed: unexpected output from flush helper" on a flush that
  actually succeeded.** Seen on OpenWrt 25.12: the rows reached flash and the
  RAM buffer emptied, but the page reported a failure — the worst kind of
  wrong, because it teaches you to distrust a working flush.

  The ucode backend parses the helper's *entire* stdout as one JSON object, so
  a single stray byte from any command the script calls breaks it. The script
  itself never printed outside the final line, but it calls `uci`, `awk`,
  `sort`, `grep`, `find`, `logger`, `mkdir` and `mv` — on firmware this was
  never run against.

  Rather than chase which one is chatty on which build, stdout is now reserved
  for the result: the script hands its JSON out on fd 3 and points fd 1 at
  stderr, which every caller already discards. Anything added later is safe by
  construction instead of by review. Command substitution is unaffected, since
  `$(...)` redirects fd 1 for its own subshell.

  The regression test poisons `mkdir` — one of the few commands whose output
  is not already swallowed by a `$( )` — and asserts the result still parses,
  is one line, says `ok`, and that the row was written.

## [1.0.0] — 2026-09-03

First release.

### Added

- **Temperature history.** A reading from every sensor every 15 minutes, 30
  days of it, plus a daily min/max/mean rollup that is never trimmed. Buffered
  in RAM and written to flash once a day — ~365 flash writes a year instead of
  ~35 000.

- **A page under *Status → Temperature*.** A live card per sensor with today's
  min, max and average; a 30-day chart with drag-to-zoom and per-sensor legend
  toggles; an uptime strip marking reboots, with the current uptime on its
  title line.

- **Fan monitoring and manual control**, where the hardware has a tachometer
  and a writable PWM. Fan RPM shares the temperature chart on its own
  right-hand axis. A manual speed expires on its own, is handed back to the
  kernel if any sensor reaches the critical threshold or if the guard process
  dies, and cannot be used to stall the fan.

- **CPU and memory**, live and over 30 days, on a fixed 0–100 % axis beside the
  temperature series — so *it was hot* can be told apart from *it was hot and
  working*.

- **Thermal setpoints on GL.iNet firmware.** Where the fan is run by GL's
  `gl_fan` daemon rather than the kernel governor, the Settings panel sets its
  minimum and maximum setpoints and restores the factory values. Every change
  starts from the factory baseline rather than from an already-patched file,
  and `glfan-setpoints.sh check` is a read-only pre-flight that reports what
  each substitution would match on *your* firmware before anything is written.
  Hidden entirely on other hardware.

- **An Events panel** reading back the threshold crossings and fan stalls the
  collector logs to syslog, newest first, colour-coded by level.

- **Watchdogs for the failures that are otherwise silent**: a fan driven but
  not turning, collection that has stopped, and a sensor map that no longer
  matches the recorded columns. The age of the newest sample is always on
  screen, because a frozen history looks exactly like a quiet one — the live
  cards keep updating from a direct sensor read either way.

- **A Status Overview widget** taking its bar and reading colours from the
  active LuCI theme at runtime, so it matches whatever theme the router wears.

- **Three backends, so every OpenWrt version from 21.02 gets the same page**: a
  ucode rpcd plugin (22.03+), an rpcd *shell* plugin (all versions), and a
  read-only CGI for the data itself. Every mutating operation runs over ubus,
  where LuCI authenticates it; the CGI's write verbs are a break-glass route
  that closes automatically whenever rpcd answers.
