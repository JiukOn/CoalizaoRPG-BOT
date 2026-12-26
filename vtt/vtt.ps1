param([string]$Comando = "start")

Push-Location $PSScriptRoot
try { & npm.cmd run $Comando } finally { Pop-Location }
