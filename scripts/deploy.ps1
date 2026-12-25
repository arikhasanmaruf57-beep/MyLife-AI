<#
.SYNOPSIS
  MyLife AI - build, push ke Apps Script, dan deploy sebagai Web App.

.DESCRIPTION
  1. (kecuali -SkipTests) menjalankan pengujian otomatis; berhenti jika ada yang gagal.
  2. Build ke dist\ lalu "clasp push".
  3. "clasp deploy": memperbarui deployment yang tersimpan di .deployment-id (URL TETAP SAMA),
     atau membuat deployment baru jika belum ada / memakai -NewDeployment.

  PRASYARAT (hanya sekali): jalankan fungsi initializeDatabase() dari editor Apps Script dan setujui izinnya
  SEBELUM deployment pertama. Lihat docs\DEPLOYMENT.md.

.PARAMETER NewDeployment
  Paksa membuat deployment baru (URL webhook akan BERUBAH dan harus didaftarkan ulang di Meta).

.PARAMETER SkipTests
  Lewati pengujian (tidak disarankan).

.PARAMETER Description
  Keterangan versi deployment.

.EXAMPLE
  npm run deploy
#>
[CmdletBinding()]
param(
  [switch]$NewDeployment,
  [switch]$SkipTests,
  [string]$Description = ''
)

$ErrorActionPreference = 'Continue'
Set-Location -Path (Split-Path -Parent $PSScriptRoot)

function Stop-Deploy([string]$message) {
  Write-Host ""
  Write-Host "DEPLOY BERHENTI: $message" -ForegroundColor Red
  exit 1
}
function Write-Step([string]$m) { Write-Host ""; Write-Host "==> $m" -ForegroundColor Cyan }

if (-not (Test-Path 'node_modules')) { Stop-Deploy "Dependency belum terpasang. Jalankan: npm install" }
if (-not (Test-Path '.clasp.json')) { Stop-Deploy "File .clasp.json belum ada. Salin dari .clasp.json.example lalu isi scriptId." }

try { $clasp = Get-Content '.clasp.json' -Raw | ConvertFrom-Json } catch { Stop-Deploy ".clasp.json bukan JSON yang valid." }
if ([string]::IsNullOrWhiteSpace([string]$clasp.scriptId) -or ([string]$clasp.scriptId) -match '^ISI_') {
  Stop-Deploy "scriptId di .clasp.json masih contoh. Isi dengan Script ID proyek Apps Script Anda."
}
if ([string]$clasp.rootDir -ne 'dist') {
  Stop-Deploy "rootDir di .clasp.json harus 'dist' (isi hasil build). Lihat .clasp.json.example."
}
if (-not (Test-Path (Join-Path $env:USERPROFILE '.clasprc.json'))) { Stop-Deploy "Belum login. Jalankan: npx clasp login" }

if (-not $SkipTests) {
  Write-Step "Menjalankan pengujian otomatis"
  npm test --silent
  if ($LASTEXITCODE -ne 0) { Stop-Deploy "Pengujian gagal. Perbaiki dulu (npm test untuk detail)." }
}

Write-Step "Build"
npm run build --silent
if ($LASTEXITCODE -ne 0) { Stop-Deploy "Build gagal." }

Write-Step "Push ke Apps Script (clasp push)"
npx clasp push --force
if ($LASTEXITCODE -ne 0) {
  Stop-Deploy "clasp push gagal. Pastikan Google Apps Script API aktif di https://script.google.com/home/usersettings dan Anda sudah login."
}

$version = (Get-Content 'package.json' -Raw | ConvertFrom-Json).version
if ([string]::IsNullOrWhiteSpace($Description)) { $Description = "MyLife AI v$version " + (Get-Date -Format 'yyyy-MM-dd HH:mm') }
$idFile = '.deployment-id'

Write-Step "Deploy Web App"
if ((Test-Path $idFile) -and (-not $NewDeployment)) {
  $deploymentId = (Get-Content $idFile -Raw).Trim()
  Write-Host "Memperbarui deployment yang ada (URL tidak berubah): $deploymentId"
  npx clasp deploy --deploymentId $deploymentId --description $Description
  if ($LASTEXITCODE -ne 0) { Stop-Deploy "clasp deploy gagal." }
} else {
  $output = (npx clasp deploy --description $Description 2>&1 | Out-String)
  Write-Host $output
  if ($LASTEXITCODE -ne 0) { Stop-Deploy "clasp deploy gagal." }
  if ($output -match '(AKfyc[\w-]+)') {
    $deploymentId = $Matches[1]
    Set-Content -Path $idFile -Value $deploymentId -NoNewline
    Write-Host "Deployment ID disimpan di .deployment-id untuk pembaruan berikutnya."
  } else {
    Write-Host "Deployment ID tidak terbaca otomatis. Jalankan 'npx clasp deployments' untuk melihatnya," -ForegroundColor Yellow
    Write-Host "lalu simpan ID itu (berawalan AKfyc...) di file .deployment-id." -ForegroundColor Yellow
    $deploymentId = ''
  }
}

Write-Host ""
Write-Host "Deploy selesai." -ForegroundColor Green
if ($deploymentId) {
  Write-Host "URL webhook (isi ke Meta, atau ke Cloudflare Worker sebagai GAS_WEBHOOK_URL):"
  Write-Host "  https://script.google.com/macros/s/$deploymentId/exec" -ForegroundColor White
}
Write-Host "Pastikan akses Web App = 'Anyone' dan jalankan checklist di docs\DEPLOYMENT.md."
