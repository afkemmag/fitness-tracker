type decision = Initial | Follow_up | Silent

let decide enabled reached clock scheduled status snooze_ready =
  let elapsed = clock - scheduled in
  if not enabled || reached || clock < 420 || clock >= 1320 then Silent
  else match status with
    | "snoozed" when snooze_ready -> Follow_up
    | "pending" when elapsed >= 0 && elapsed < 60 -> Initial
    | "pending" when elapsed >= 60 && elapsed < 120 -> Follow_up
    | _ -> Silent

let due enabled reached clock scheduled status snooze_ready =
  match decide enabled reached clock scheduled status snooze_ready with
  | Initial -> "initial"
  | Follow_up -> "followup"
  | Silent -> "none"
