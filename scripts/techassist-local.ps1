param(
    [string]$Tools = "$env:ProgramFiles\TechAssist\Media",
    [string]$Api = "",
    [switch]$CheckOnly
)
$ErrorActionPreference = 'Stop'
$Agent = Join-Path $PSScriptRoot '..\apps\agent\dist\cli.js'
$Files = @{
    TA_WHISPER = 'whisper\whisper-cli.exe'
    TA_WHISPER_MODEL = 'whisper\ggml-base.bin'
    TA_PIPER = 'piper\piper.exe'
    TA_PIPER_MODEL = 'piper\fr_FR-siwis-medium.onnx'
    TA_TESSERACT = 'tesseract\tesseract.exe'
}
$Missing = @()
foreach ($Name in $Files.Keys) {
    $Path = Join-Path $Tools $Files[$Name]
    if (!(Test-Path -LiteralPath $Path -PathType Leaf)) { $Missing += $Path }
    else { Set-Item -Path "Env:$Name" -Value (Resolve-Path -LiteralPath $Path).Path }
}
foreach ($Path in @($Agent, (Join-Path $Tools 'piper\fr_FR-siwis-medium.onnx.json'), (Join-Path $Tools 'tesseract\tessdata\fra.traineddata'))) {
    if (!(Test-Path -LiteralPath $Path -PathType Leaf)) { $Missing += $Path }
}
if ($Missing.Count) { throw ("Fichiers manquants : " + ($Missing -join ', ')) }
$Node = (Get-Command node.exe -CommandType Application).Source
if ($CheckOnly) { Write-Output 'Fichiers requis presents. Tester ensuite le micro, la voix et une capture.'; return }
$env:TECHASSIST_LOCAL = '1'
$env:TA_OCR_LANG = 'fra'
$env:TESSDATA_PREFIX = Join-Path $Tools 'tesseract\tessdata'
if ($Api) {
    if ($Api -notmatch '^https://[^\s]+$|^http://(localhost|127\.0\.0\.1)(:\d+)?$') { throw 'URL API non prise en charge' }
    & $Node $Agent --local-media --no-elevate --api $Api
} else {
    & $Node $Agent --local-media --no-elevate --offline
}
exit $LASTEXITCODE
