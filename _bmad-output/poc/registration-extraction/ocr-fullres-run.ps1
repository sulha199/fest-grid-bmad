# Runs ocr-fullres-poc.mjs pinned to ONE logical core (affinity mask 4), like ocr-aws-run.ps1.
Set-Location 'C:\projects\portfolio\festgrid\bmad\_bmad-output\poc\registration-extraction'
cmd /c "start /wait /b /affinity 4 node ocr-fullres-poc.mjs"
Write-Output 'all done'
