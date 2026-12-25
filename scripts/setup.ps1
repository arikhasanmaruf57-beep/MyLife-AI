<#
.SYNOPSIS
  MyLife AI - persiapan lingkungan di Windows 11 (aman, tidak mengubah pengaturan Windows).

.DESCRIPTION
  1. Memeriksa Node.js (LTS), Git, dan VS Code. Jika belum ada, MENAWARKAN pemasangan lewat winget
     (selalu meminta konfirmasi Anda; tidak ada yang dipasang diam-diam).
  2. Menjalankan "npm install" untuk memasang clasp, ESLint, dll. ke folder proyek ini saja.
  3. Membuat .clasp.json dan config/config.local.js dari contoh (hanya jika belum ada; tidak menimpa).

  Script ini TIDAK mengubah ExecutionPolicy, registry, PATH sistem, atau pengaturan Windows lain.

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\setup.ps1
  (opsi -ExecutionPolicy Bypass hanya berlaku untuk perintah ini, bukan pengaturan permanen)
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Continue'
Set-Location -Path (Split-Path -Parent $PSScriptRoot)

function Write-Step([string]$m) { Write-Host ""; Write-Host "==> $m" -ForegroundColor Cyan }
function Write-Ok([string]$m)   { Write-Host "  [OK]  $m" -ForegroundColor Green }
function Write-Warn([string]$m) { Write-Host "  [!]   $m" -ForegroundColor Yellow }
function Write-Bad([string]$m)  { Write-Host "  [X]   $m" -ForegroundColor Red }
function Test-Command([string]$name) { return [bool](Get-Command $name -ErrorAction SilentlyContinue) }
function Confirm-Yes([string]$question) {
  $answer = Read-Host "$question (y/n)"
  return ($answer -match '^(y|ya|yes)$')
}

function Install-WithWinget([string]$id, [string]$label) {
  if (-not (Test-Command 'winget')) {
    Write-Warn "winget tidak ditemukan. Pasang $label secara manual (lihat docs\INSTALLATION.md)."
    return $false
  }
  if (Confirm-Yes "Pasang $label sekarang menggunakan winget?") {
    winget install --id $id -e --source winget --accept-package-agreements --accept-source-agreements
    return ($LASTEXITCODE -eq 0)
  }
  return $false
}

Write-Host "MyLife AI v1.0.0 - persiapan lingkungan" -ForegroundColor White
$needRestart = $false

# ---- 1. Node.js -----------------------------------------------------------------
Write-Step "Memeriksa Node.js (butuh versi 22 atau lebih baru)"
$nodeOk = $false
if (Test-Command 'node') {
  $raw = (node --version) -replace '^v', ''
  $major = [int]($raw.Split('.')[0])
  if ($major -ge 22) { Write-Ok "Node.js $raw"; $nodeOk = $true }
  else { Write-Warn "Node.js $raw terlalu lama (butuh 22+)." }
} else {
  Write-Warn "Node.js belum terpasang."
}
if (-not $nodeOk) {
  if (Install-WithWinget 'OpenJS.NodeJS.LTS' 'Node.js LTS') { $needRestart = $true }
  else { Write-Bad "Node.js diperlukan. Unduh dari https://nodejs.org lalu jalankan script ini lagi." }
}

# ---- 2. Git ---------------------------------------------------------------------
Write-Step "Memeriksa Git"
if (Test-Command 'git') { Write-Ok ((git --version) -join ' ') }
else {
  Write-Warn "Git belum terpasang (disarankan, tidak wajib untuk menjalankan proyek)."
  if (Install-WithWinget 'Git.Git' 'Git') { $needRestart = $true }
}

# ---- 3. VS Code -----------------------------------------------------------------
Write-Step "Memeriksa Visual Studio Code"
if (Test-Command 'code') { Write-Ok "VS Code tersedia (perintah 'code')" }
else {
  Write-Warn "Perintah 'code' tidak ditemukan (VS Code belum terpasang, atau belum ada di PATH)."
  if (Install-WithWinget 'Microsoft.VisualStudioCode' 'Visual Studio Code') { $needRestart = $true }
}

if ($needRestart) {
  Write-Host ""
  Write-Host "Ada program yang baru dipasang." -ForegroundColor Yellow
  Write-Host "TUTUP jendela PowerShell/VS Code ini, buka lagi, lalu jalankan script ini sekali lagi" -ForegroundColor Yellow
  Write-Host "agar Windows mengenali program yang baru dipasang." -ForegroundColor Yellow
  exit 0
}
if (-not $nodeOk) { exit 1 }

# ---- 4. Dependency proyek -------------------------------------------------------
Write-Step "Memasang dependency proyek (npm install)"
npm install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) {
  Write-Bad "npm install gagal. Periksa koneksi internet, lalu coba lagi."
  exit 1
}
Write-Ok "Dependency terpasang di folder node_modules (hanya di proyek ini)."

# ---- 5. File konfigurasi pribadi ------------------------------------------------
Write-Step "Menyiapkan file konfigurasi"
if (-not (Test-Path '.clasp.json')) {
  Copy-Item '.clasp.json.example' '.clasp.json'
  Write-Ok ".clasp.json dibuat. Anda masih perlu mengisi scriptId (lihat README, langkah 'Menghubungkan Apps Script')."
} else { Write-Ok ".clasp.json sudah ada (tidak ditimpa)." }

if (-not (Test-Path 'config\config.local.js')) {
  Copy-Item 'config\config.example.js' 'config\config.local.js'
  Write-Ok "config\config.local.js dibuat dari contoh (file ini diabaikan Git; jangan dibagikan)."
} else { Write-Ok "config\config.local.js sudah ada (tidak ditimpa)." }

Write-Host ""
Write-Host "Selesai. Langkah berikutnya:" -ForegroundColor Green
Write-Host "  1. npm test              (jalankan pengujian otomatis)"
Write-Host "  2. npx clasp login       (login ke akun Google Anda)"
Write-Host "  3. Ikuti README.md bagian 'Menghubungkan Apps Script' dan seterusnya."
Write-Host "  Cek kesiapan kapan saja dengan:  npm run doctor"
