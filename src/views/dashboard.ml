let fmt = Printf.sprintf

let escape text =
  let out = Buffer.create (String.length text) in
  String.iter (function
    | '&' -> Buffer.add_string out "&amp;"
    | '<' -> Buffer.add_string out "&lt;"
    | '>' -> Buffer.add_string out "&gt;"
    | '"' -> Buffer.add_string out "&quot;"
    | '\'' -> Buffer.add_string out "&#39;"
    | c -> Buffer.add_char out c) text;
  Buffer.contents out

let icon name =
  fmt {|<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><use href="/icons.svg#%s"></use></svg>|} name

(* Calendar days are already in the user's zone. Never convert them to timestamps. *)
module Date = struct
  let months = [|"January"; "February"; "March"; "April"; "May"; "June";
                 "July"; "August"; "September"; "October"; "November"; "December"|]
  let weekdays = [|"Sunday"; "Monday"; "Tuesday"; "Wednesday"; "Thursday"; "Friday"; "Saturday"|]
  let parts iso =
    let number start size = int_of_string (String.sub iso start size) in
    number 0 4, number 5 2, number 8 2

  let next iso =
    let y,m,d = parts iso in
    let leap = y mod 4 = 0 && (y mod 100 <> 0 || y mod 400 = 0) in
    let last = match m with
      | 2 -> if leap then 29 else 28
      | 4 | 6 | 9 | 11 -> 30
      | _ -> 31 in
    if d < last then fmt "%04d-%02d-%02d" y m (d+1)
    else if m < 12 then fmt "%04d-%02d-01" y (m+1)
    else fmt "%04d-01-01" (y+1)

  let weekday iso =
    (* Sakamoto's Gregorian weekday algorithm. *)
    let y,m,d = parts iso in
    let y = if m < 3 then y-1 else y in
    let offset = [|0;3;2;5;0;3;5;1;4;6;2;4|] in
    weekdays.((y + y/4 - y/100 + y/400 + offset.(m-1) + d) mod 7)

  let full iso =
    let _,m,d = parts iso in
    fmt "%s, %s %d" (weekday iso) months.(m-1) d

  let short iso =
    let _,m,d = parts iso in
    fmt "%s %d" (String.sub months.(m-1) 0 3) d
end

let header page =
  let link key path symbol label =
    fmt {|<a href="%s"%s>%s%s</a>|} path
      (if page = key then {| aria-current="page"|} else "") (icon symbol) label in
  fmt {|<header class="mast"><a class="brand" href="/">%sLa M&aacute;quina</a>
    <nav aria-label="Main">%s%s%s</nav>
    <form method="post" action="/logout"><button class="logout" aria-label="Log out" title="Log out">%s</button></form></header>|}
    (icon "activity") (link "today" "/" "calendar-days" "Today")
    (link "history" "/history" "history" "History")
    (link "settings" "/settings" "settings" "Settings") (icon "log-out")

let post path cls body =
  fmt {|<form class="%s" method="post" action="%s" hx-post="%s" hx-target="#app" hx-swap="outerHTML">%s</form>|}
    cls path path body

let action today verb symbol label =
  let duration = if verb <> "done" then "" else
    {|<label class="duration"><input id="minutes" aria-label="Exercise minutes" type="number" inputmode="numeric" name="minutes" min="1" max="1440" value="30" required>min</label>|} in
  post "/check-in" verb
    (fmt {|<input type="hidden" name="day" value="%s"><input type="hidden" name="action" value="%s">%s<button type="submit">%s%s</button>|}
      (escape today) verb duration (icon symbol) label)

let lookup day entries = List.find_opt (fun (date,_,_) -> date = day) entries

let exercise today entries =
  let undo = action today "undo" "undo-2" "Undo" in
  let title,controls = match lookup today entries with
    | Some (_,"done",mins) -> fmt "%d min logged" mins, undo
    | Some (_,"skipped",_) -> "Skipped today", undo
    | state ->
      let snoozed = match state with Some (_,"snoozed",_) -> true | _ -> false in
      (if snoozed then "Check-in postponed" else "Did you exercise?"),
      action today "done" "check" "Mark done" ^
      {|<div class="alternatives">|} ^
      (if snoozed then undo else action today "snooze" "alarm-clock" "Snooze 30 min") ^
      action today "skip" "skip-forward" "Skip today" ^ "</div>" in
  fmt {|<section class="exercise"><h2 class="eyebrow">%s Daily check-in</h2>
    <p role="status">%s</p>%s</section>|} (icon "dumbbell") title controls

let weekly today start target entries =
  let rec week day = function
    | 0 -> []
    | n -> (day,lookup day entries) :: week (Date.next day) (n-1) in
  let days = week start 7 in
  let count = List.fold_left (fun n -> function
    | _,Some (_,"done",_) -> n+1 | _ -> n) 0 days in
  let cell (date,entry) =
    let _,_,d = Date.parts date in
    let state,mark = match entry with
      | Some (_,"done",_) -> "completed", icon "check"
      | Some (_,"skipped",_) -> "skipped", icon "minus"
      | Some (_,"snoozed",_) -> "snoozed", icon "alarm-clock"
      | _ -> "open", string_of_int d in
    fmt {|<li class="%s"%s><time datetime="%s" aria-label="%s, %s">%s<span>%s</span></time></li>|}
      state (if date = today then {| aria-current="date"|} else "") (escape date)
      (Date.full date) state (String.sub (Date.weekday date) 0 3) mark in
  fmt {|<section class="weekly"><div class="line"><h2>Weekly goal</h2><span>%s &ndash; %s</span></div>
    <p class="score"><strong>%d</strong> / %d %s%s</p>
    <progress aria-label="Weekly goal" max="%d" value="%d"></progress>
    <ol class="week">%s</ol></section>|}
    (Date.short start) (Date.short (fst (List.nth days 6))) count target
    (if target = 1 then "day" else "days") (if count >= target then " &middot; Goal met" else "")
    target (min count target) (String.concat "" (List.map cell days))

let totals today entries =
  let year = String.sub today 0 4 in
  let days,mins = List.fold_left (fun (days,mins) (date,state,n) ->
    if state = "done" && String.starts_with ~prefix:year date then days+1,mins+n
    else days,mins) (0,0) entries in
  fmt {|<section class="year"><h2>%s totals</h2><dl>
    <div><dt>%s Active days</dt><dd>%d</dd></div>
    <div><dt>%s Minutes</dt><dd>%d</dd></div></dl></section>|}
    (escape year) (icon "calendar-days") days (icon "timer") mins

let logbook recent today entries =
  let row (day,state,minutes) =
    let symbol,label = match state with
      | "done" -> "check", fmt "%d min" minutes
      | "skipped" -> "minus", "Skipped"
      | _ -> "alarm-clock", "Snoozed" in
    let date = if day = today then "Today" else
      Date.short day ^ (if String.sub day 0 4 = String.sub today 0 4 then "" else ", " ^ String.sub day 0 4) in
    fmt {|<li>%s<time datetime="%s">%s</time><span>%s</span></li>|}
      (icon symbol) (escape day) (escape date) label in
  let title = if recent then
    {|<h2>Recent activity</h2><a href="/history">View all |} ^ icon "arrow-right" ^ "</a>"
    else "<h2>Last 366 days</h2>" in
  let content = match entries with
    | [] -> {|<p class="empty">No check-ins yet. Your exercise days, skips and snoozes will appear here.</p>|}
    | _ -> "<ul>" ^ String.concat "" (List.map row (if recent then List.take 5 entries else entries)) ^ "</ul>" in
  {|<section class="logbook"><div class="line">|} ^ title ^ "</div>" ^ content ^ "</section>"

let settings target zone time enabled =
  post "/settings" "preferences"
    (fmt {|<label>Weekly goal (days)<input type="number" name="target" value="%d" min="1" max="7" required></label>
      <label>Time zone<input name="zone" value="%s" required spellcheck="false" aria-describedby="zone-help"></label>
      <small id="zone-help">Use an IANA time zone, such as America/Puerto_Rico.</small>
      <label>Reminder time<input type="time" name="time" min="07:00" max="21:59" value="%s" required></label>
      <label class="toggle"><input type="checkbox" name="enabled"%s> Enable daily reminders</label>
      <button type="submit">%s Save settings</button>|}
      target (escape zone) (escape time) (if enabled then " checked" else "") (icon "check"))

let render page today week_start target zone time enabled rows : string =
  let entries = Array.to_list rows in
  let activity recent =
    {|<div class="summary">|} ^ logbook recent today entries ^ totals today entries ^ "</div>" in
  let content = match page with
    | "settings" -> "<h1>Settings</h1>" ^ settings target zone time enabled
    | "history" -> "<h1>History</h1>" ^ activity false
    | _ -> fmt {|<div class="heading"><h1>Today</h1><time datetime="%s">%s</time></div>
        <div class="focus">%s%s</div>%s|}
        (escape today) (Date.full today) (exercise today entries)
        (weekly today week_start target entries) (activity true) in
  {|<main id="app">|} ^ header page ^ {|<div class="content">|} ^ content ^ "</div></main>"
