@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "IVU_EDITOR_ROOT=%~dp0."
powershell.exe -NoLogo -NoProfile -STA -Command "$source = [IO.File]::ReadAllText((Join-Path $env:IVU_EDITOR_ROOT 'tools/project-editor.ps1'), [Text.Encoding]::UTF8); & ([scriptblock]::Create($source))"
set "IVU_EDITOR_EXIT=%ERRORLEVEL%"
if not "%IVU_EDITOR_EXIT%"=="0" pause
exit /b %IVU_EDITOR_EXIT%
