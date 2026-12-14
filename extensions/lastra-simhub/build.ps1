param([Parameter(Mandatory=$true)][string]$SimHub)
$ErrorActionPreference = 'Stop'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$plugins = Join-Path $SimHub 'SimHub.Plugins.dll'
$reader = Join-Path $SimHub 'GameReaderCommon.dll'
$source = Join-Path $PSScriptRoot 'LastraTelemetry.cs'
$output = Join-Path $PSScriptRoot '..\..\out\LastraTelemetry.dll'
[System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($output)) | Out-Null
& $compiler /nologo /target:library /reference:System.Web.Extensions.dll "/reference:$plugins" "/reference:$reader" "/out:$output" $source
if ($LASTEXITCODE -ne 0) { throw 'Check the SimHub SDK references.' }
Write-Output $output
