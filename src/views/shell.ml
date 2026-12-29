let page content =
  {|<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>La M&aacute;quina &middot; Training</title>
  <link rel="stylesheet" href="/style.css">
  <meta name="htmx-config" content='{"allowEval":false,"allowScriptTags":false,"historyCacheSize":0,"includeIndicatorStyles":false}'>
  <script defer src="/htmx.min.js"></script>
</head>
<body>|} ^ content ^ "</body></html>"

let login = page {|
<main class="signin">
  <form method="post" action="/login">
    <h1>La M&aacute;quina</h1>
    <label for="key">Owner access key</label>
    <input id="key" name="key" type="password" autocomplete="current-password" required>
    <button type="submit">Sign in</button>
  </form>
</main>|}
