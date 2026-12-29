let resolve verb path =
  match verb, path with
  | "GET", "/health" -> "health"
  | _ -> "missing"
