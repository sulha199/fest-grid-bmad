# POC (2026-12-13, OCR session; NEW file): runs ocr-aws-measure.mjs in CPU-pinned processes (cmd start /affinity sets the mask at process creation, so worker threads inherit it).
# Masks: 4 = one logical core, C = two logical cores (hex). Run from the POC folder; output private/aws-*.json and private/aws-*.log
$ErrorActionPreference = 'Stop'
$configs = @(
  @{ name = '1c-1w-none'; mask = '4'; w = 1; scale = 'none' },
  @{ name = '1c-1w-1500'; mask = '4'; w = 1; scale = '1500' },
  @{ name = '2c-1w-none'; mask = 'C'; w = 1; scale = 'none' },
  @{ name = '2c-2w-none'; mask = 'C'; w = 2; scale = 'none' },
  @{ name = '2c-2w-1500'; mask = 'C'; w = 2; scale = '1500' },
  @{ name = '1c-2w-none'; mask = '4'; w = 2; scale = 'none' }
)
foreach ($c in $configs) {
  $log = "private\aws-$($c.name).log"
  $cmd = "start /wait /b /affinity $($c.mask) node ocr-aws-measure.mjs --workers $($c.w) --scale $($c.scale) --out private/aws-$($c.name).json > $log 2>&1"
  Write-Host "run $($c.name)"
  cmd /c $cmd
  Get-Content $log | Select-String -Pattern '^workers' | ForEach-Object { $_.Line }
}
Write-Host 'all done'
