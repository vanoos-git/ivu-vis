@echo off
setlocal
set "IVU_ROOT=%~dp0."
set "IVU_LINK_SCRIPT=%~f0"
powershell.exe -NoLogo -NoProfile -NonInteractive -Command "$s = [IO.File]::ReadAllText($env:IVU_LINK_SCRIPT); $p = $s -split '(?m)^:PowerShell\r?$', 2; if ($p.Count -ne 2) { throw 'Missing script body' }; & ([ScriptBlock]::Create($p[1]))"
set "RESULT=%ERRORLEVEL%"
if /i not "%~1"=="--no-pause" pause
exit /b %RESULT%
:PowerShell
$ErrorActionPreference = 'Stop'
$root = $env:IVU_ROOT
$kitchen = Join-Path $root 'kukhnya-chastnogo-doma'
$path = Join-Path $kitchen 'project.json'
if (-not (Test-Path -LiteralPath (Join-Path $root 'update-ivu-vis.cmd') -PathType Leaf)) {
    throw 'Put link-kitchen-originals.cmd next to update-ivu-vis.cmd.'
}
$project = Get-Content -Raw -Encoding UTF8 -LiteralPath $path | ConvertFrom-Json
$rooms = @($project.groups | Where-Object { $_.folder -ceq 'pomeshchenie-1' })
if ($rooms.Count -ne 1 -or $rooms[0].images.Count -lt 1) { throw 'Kitchen room not found in project.json.' }
$room = $rooms[0]
$roomPath = Join-Path $kitchen $room.folder
$mastersPath = Join-Path $roomPath 'originals'
if (-not (Test-Path -LiteralPath $mastersPath -PathType Container)) {
    throw 'Put the originals inside kukhnya-chastnogo-doma\pomeshchenie-1\originals.'
}
$previews = @(Get-ChildItem -LiteralPath $roomPath -File | Where-Object Extension -ieq '.webp')
$masters = @(Get-ChildItem -LiteralPath $mastersPath -File | Where-Object {
    $_.Extension -in '.png', '.jpg', '.jpeg', '.webp', '.avif'
})
$coverMatched = $false
foreach ($frame in $room.images) {
    if ($frame -is [string] -or $frame.file -isnot [string] -or $frame.file -notmatch '\.webp$') {
        throw 'Unexpected frame format. No changes written.'
    }
    $old = $frame.file
    $preferred = $old -replace '-2(?=\.webp$)', ''
    $view = @($previews | Where-Object { $_.Name -ieq $old -or $_.Name -ieq $preferred })
    if ($view.Count -ne 1) { throw "Expected one WebP for ${old}; found $($view.Count)." }
    $stem = $view[0].BaseName
    $source = @($masters | Where-Object BaseName -ieq $stem)
    if ($source.Count -ne 1) { throw "Expected one same-name original in originals for ${stem}; found $($source.Count)." }
    $frame.file = $view[0].Name
    $frame | Add-Member -NotePropertyName original -NotePropertyValue $source[0].Name -Force
    if ($project.cover.folder -ceq $room.folder -and $project.cover.file -ieq $old) {
        $project.cover.file = $frame.file
        $coverMatched = $true
    }
    Write-Host "$($frame.file) -> originals/$($frame.original)"
}
if (-not $coverMatched) { throw 'Cover does not match a gallery frame in this project. No changes written.' }
$tmp = $path + '.' + [Guid]::NewGuid().ToString('N') + '.tmp'
try {
    [IO.File]::WriteAllText($tmp, ((ConvertTo-Json -InputObject $project -Depth 100) + [Environment]::NewLine), [Text.UTF8Encoding]::new($false))
    [IO.File]::Replace($tmp, $path, [NullString]::Value)
} finally {
    if ([IO.File]::Exists($tmp)) { [IO.File]::Delete($tmp) }
}
Write-Host 'Kitchen project.json updated. No files moved and nothing published.'
