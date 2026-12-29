let resolve verb path =
  match verb, path with
  | "GET", "/health" -> "health"
  | "POST", "/telegram/webhook" -> "telegram"
  | _ -> "missing"
