let completed_since first_day days =
  Array.fold_left (fun count day -> if day >= first_day then count + 1 else count) 0 days
