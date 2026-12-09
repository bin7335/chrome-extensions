# 각 확장 폴더를 크롬에 바로 로드할 수 있는 zip으로 묶어 dist/에 만듭니다.
# 커밋된 내용(HEAD)만 묶으므로, 먼저 커밋하세요. git archive는 경로를 / 로 저장해 맥에서도 풀립니다.
# 실행: powershell -File tools/pack.ps1            (전체)
#       powershell -File tools/pack.ps1 board-pen  (하나만)
param([string]$Only = "")
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root "dist"
New-Item -ItemType Directory -Force $dist | Out-Null

# 확장 실행에 필요 없는 개발용 파일
$exclude = @(":!test", ":!tools", ":!docs", ":!README.md", ":!CHROMEWEBSTORE.md")

Get-ChildItem $root -Directory | Where-Object { Test-Path (Join-Path $_.FullName "manifest.json") } | ForEach-Object {
  if ($Only -and $_.Name -ne $Only) { return }
  $name = $_.Name
  $manifest = Get-Content (Join-Path $_.FullName "manifest.json") -Raw -Encoding UTF8 | ConvertFrom-Json
  $zip = Join-Path $dist ("{0}-v{1}.zip" -f $name, $manifest.version)
  git -C $root archive --format=zip --prefix="$name/" -o $zip "HEAD:$name" -- . @exclude
  if ($LASTEXITCODE) { throw "git archive 실패: $name" }
  Write-Output $zip
}
