<#
.SYNOPSIS
  MyLife AI - memeriksa kesiapan lingkungan (hanya MEMBACA, tidak mengubah apa pun).

.PARAMETER RunTests
  Ikut menjalankan pengujian otomatis dan build.

.EXAMPLE
  npm run doctor
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\check-environment.ps1 -RunTests
#>
[CmdletBinding()]
param([switch]$RunTests)

$ErrorActionPreference = 'Continue'
Set-Location -Path (Split-Path -Parent $PSScriptRoot)

$script:results = @()
function Add-Check([string]$name, [bool]$ok, [string]$detail, [bool]$critical = $true) {
  $script:results += [pscustomobject]@{ Name = $name; Ok = $ok; Detail = $detail; Critical = $critical }
  if ($ok) { $tag = '[OK]  '; $color = 'Green' }
  elseif ($critical) { $tag = '[X]   '; $color = 'Red' }
  else { $tag = '[!]   '; $color = 'Yellow' }
  Write-Host ("{0}{1} - {2}" -f $tag, $name, $detail) -ForegroundColor $color
}
function Test-Command([string]$name) { return [bool](Get-Command $name -ErrorAction SilentlyContinue) }

Write-Host "MyLife AI - pemeriksaan environment" -ForegroundColor White
Write-Host ""

Add-Check 'Windows PowerShell' ($PSVersionTable.PSVersion.Major -ge 5) ("versi " + $PSVersionTable.PSVersion) $true

# Node.js
if (Test-Command 'node') {
  $raw = (node --version) -replace '^v', ''
  $major = [int]($raw.Split('.')[0])
  Add-Check 'Node.js' ($major -ge 22) "versi $raw (butuh 22+)" $true
} else { Add-Check 'Node.js' $false 'belum terpasang. Jalankan scripts\setup.ps1' $true }

if (Test-Command 'npm') { Add-Check 'npm' $true ("versi " + (npm --version)) $true }
else { Add-Check 'npm' $false 'tidak ditemukan (ikut terpasang bersama Node.js)' $true }

if (Test-Command 'git') { Add-Check 'Git' $true ((git --version) -join ' ') $false }
else { Add-Check 'Git' $false 'belum terpasang (disarankan, tidak wajib)' $false }

if (Test-Command 'code') { Add-Check 'VS Code' $true "perintah 'code' tersedia" $false }
else { Add-Check 'VS Code' $false "perintah 'code' tidak ditemukan" $false }

# Berkas proyek
$required = @('package.json', 'src\main.js', 'config\appsscript.json', 'config\config.example.js', '.clasp.json.example', 'scripts\deploy.ps1')
$missing = $required | Where-Object { -not (Test-Path $_) }
Add-Check 'Berkas proyek' ($missing.Count -eq 0) ($(if ($missing.Count -eq 0) { 'lengkap' } else { 'hilang: ' + ($missing -join ', ') })) $true

# Dependency & clasp
Add-Check 'Dependency (node_modules)' (Test-Path 'node_modules') ($(if (Test-Path 'node_modules') { 'terpasang' } else { 'belum. Jalankan: npm install' })) $true
$claspBin = Test-Path 'node_modules\.bin\clasp.cmd'
Add-Check 'clasp' $claspBin ($(if ($claspBin) { 'terpasang di proyek (dipanggil dengan npx clasp)' } else { 'belum. Jalankan: npm install' })) $true

# Konfigurasi clasp
if (Test-Path '.clasp.json') {
  try {
    $clasp = Get-Content '.clasp.json' -Raw | ConvertFrom-Json
    $placeholder = ([string]$clasp.scriptId) -match '^ISI_' -or [string]::IsNullOrWhiteSpace([string]$clasp.scriptId)
    Add-Check '.clasp.json' (-not $placeholder) ($(if ($placeholder) { 'scriptId masih contoh. Isi dengan Script ID proyek Apps Script Anda' } else { 'scriptId terisi' })) $true
  } catch { Add-Check '.clasp.json' $false 'bukan JSON yang valid' $true }
} else { Add-Check '.clasp.json' $false 'belum ada. Salin dari .clasp.json.example' $true }

# Login clasp
$rc = Join-Path $env:USERPROFILE '.clasprc.json'
Add-Check 'Login clasp' (Test-Path $rc) ($(if (Test-Path $rc) { 'sudah login' } else { 'belum. Jalankan: npx clasp login' })) $true

# Opsional: pengujian & build
if ($RunTests) {
  Write-Host ""
  Write-Host "Menjalankan pengujian dan build..." -ForegroundColor Cyan
  npm test --silent
  Add-Check 'Pengujian otomatis' ($LASTEXITCODE -eq 0) ($(if ($LASTEXITCODE -eq 0) { 'semua lolos' } else { 'ada yang gagal (jalankan npm test untuk detail)' })) $true
  npm run build --silent
  Add-Check 'Build' ($LASTEXITCODE -eq 0) ($(if ($LASTEXITCODE -eq 0) { 'berhasil' } else { 'gagal' })) $true
}

Write-Host ""
$critical = @($script:results | Where-Object { (-not $_.Ok) -and $_.Critical })
$warnings = @($script:results | Where-Object { (-not $_.Ok) -and (-not $_.Critical) })
if ($critical.Count -eq 0) {
  Write-Host "Siap. $($warnings.Count) peringatan (tidak menghalangi)." -ForegroundColor Green
  exit 0
}
Write-Host "$($critical.Count) masalah harus diperbaiki sebelum lanjut:" -ForegroundColor Red
$critical | ForEach-Object { Write-Host ("  - {0}: {1}" -f $_.Name, $_.Detail) -ForegroundColor Red }
exit 1
