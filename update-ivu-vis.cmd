@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "ORIGINAL_CODEPAGE="
for /f "tokens=2 delims=:" %%C in ('chcp') do set "ORIGINAL_CODEPAGE=%%C"
chcp 65001 >nul

set "EXIT_CODE=1"
set "PROJECT_OPEN="
set "EXPECTED_ORIGIN=https://github.com/vanoos-git/ivu-vis.git"
set "SITE_URL=https://vanoos-git.github.io/ivu-vis/"
set "IVU_SYNC_ROOT=%~dp0."
set "IVU_UPDATE_SCRIPT=%~f0"
if /i "%~1"=="--build-only" goto :build_only

where git.exe >nul 2>&1
if errorlevel 1 (
    echo Git не найден. Установите Git for Windows и повторите запуск.
    goto :finish
)

pushd "%~dp0." 2>nul
if errorlevel 1 (
    echo Папка ivu-vis должна находиться рядом с этим файлом.
    goto :finish
)
set "PROJECT_OPEN=1"

if not exist ".git" (
    echo В папке ivu-vis не найден репозиторий Git.
    goto :finish
)

set "CURRENT_BRANCH="
set "FETCH_URL="
set "PUSH_URL="
for /f "delims=" %%B in ('git symbolic-ref --quiet --short HEAD 2^>nul') do set "CURRENT_BRANCH=%%B"
for /f "delims=" %%U in ('git remote get-url origin 2^>nul') do set "FETCH_URL=%%U"
for /f "delims=" %%U in ('git remote get-url --push origin 2^>nul') do set "PUSH_URL=%%U"

setlocal EnableDelayedExpansion
if not "!CURRENT_BRANCH!"=="main" (
    echo Для обновления сайта переключитесь на ветку main.
    goto :finish
)
if /i not "!FETCH_URL!"=="!EXPECTED_ORIGIN!" goto :wrong_remote
if /i not "!PUSH_URL!"=="!EXPECTED_ORIGIN!" goto :wrong_remote

echo Синхронизация с GitHub...
git fetch origin refs/heads/main:refs/remotes/origin/main
if errorlevel 1 goto :failed
git merge --ff-only refs/remotes/origin/main
if errorlevel 1 goto :failed

call :build
if errorlevel 1 goto :failed

rem Keep exact filename casing on GitHub Pages.
git -c core.ignorecase=false add --all
if errorlevel 1 goto :failed
git diff --cached --quiet
if errorlevel 2 goto :failed
if errorlevel 1 (
    git -c user.name=vanoos-git -c user.email=19153532+vanoos-git@users.noreply.github.com commit -m "Update IVU VIS site"
    if errorlevel 1 goto :failed
)

set "UNPUSHED="
for /f %%N in ('git rev-list --count refs/remotes/origin/main..HEAD') do set "UNPUSHED=%%N"
if not defined UNPUSHED goto :failed
if "%UNPUSHED%"=="0" (
    echo Сайт уже соответствует локальной ветке main.
    goto :done
)

echo Отправка обновления...
git push origin HEAD:refs/heads/main
if errorlevel 1 goto :failed
echo Изменения отправлены. GitHub Pages опубликует новую версию.
goto :done

:build_only
call :build
set "EXIT_CODE=%ERRORLEVEL%"
goto :finish

:wrong_remote
echo Репозиторий origin должен указывать на vanoos-git/ivu-vis.
goto :finish

:failed
echo.
echo Обновление остановилось. Причина указана выше.
goto :finish

:done
set "EXIT_CODE=0"
start "" chrome.exe --open-in-background "https://vanoos-git.github.io/ivu-vis/"
echo %SITE_URL%

:finish
if defined PROJECT_OPEN popd
echo.
if /i not "%~1"=="--build-only" if /i not "%~1"=="--no-pause" timeout /t 10 /nobreak >nul
if defined ORIGINAL_CODEPAGE chcp %ORIGINAL_CODEPAGE% >nul
endlocal & exit /b %EXIT_CODE%

:build
powershell.exe -NoLogo -NoProfile -NonInteractive -Command "$source = [IO.File]::ReadAllText($env:IVU_UPDATE_SCRIPT, [Text.Encoding]::UTF8); $parts = $source -split '(?m)^:PowerShell\r?$', 2; if ($parts.Count -ne 2) { throw 'Missing site builder' }; & ([scriptblock]::Create($parts[1]))"
exit /b %ERRORLEVEL%

:PowerShell
param([switch]$LoadFunctionsOnly)
$ErrorActionPreference = 'Stop';
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false);
$imageExtensions = '.jpg', '.jpeg', '.jfif', '.png', '.apng', '.webp', '.avif', '.gif', '.svg', '.bmp', '.ico';

function Get-RoomName([string]$fileName) {
    $stem = [IO.Path]::GetFileNameWithoutExtension($fileName)
    # Render exports commonly end in a view number and a frame number.
    $room = ($stem -replace '[\s_.-]*[0-9]+(?:[\s_.-]+[0-9]+)*$', '').Trim([char[]]' _.-')
    if ($room) { return $room }
    return 'Прочие кадры'
}

function Get-ConfiguredImages($config, [string]$projectName, $definitions) {
    if ($config.PSObject.Properties['groups']) {
        if ($config.groups -isnot [array]) { throw "Поле groups должно быть массивом в проекте $projectName." }
        foreach ($group in $config.groups) {
            if ($group.id -isnot [string] -or -not $group.id.Trim() -or
                $group.title -isnot [string] -or -not $group.title.Trim() -or $group.images -isnot [array]) {
                throw "Укажите id, title и массив images для каждого блока проекта $projectName."
            }
            if ($definitions.ContainsKey($group.id)) { throw "Повторяется id блока в проекте $projectName." }
            $definitions.Add($group.id, $group)
            $group.images
        }
    } elseif ($config.PSObject.Properties['images']) {
        if ($config.images -isnot [array]) { throw "Поле images должно быть массивом в проекте $projectName." }
        $config.images
    }
}


function Test-FolderName([string]$name) {
    return $name -and $name -notin '.', '..' -and $name -notmatch '[\\/:]'
}

function Get-RoomFolderGroups($project, $config, $coverName, $coverFolder) {
    $directories = @(Get-ChildItem -LiteralPath $project.FullName -Directory | Sort-Object Name)
    $known = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    $ids = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    $groups = [Collections.Generic.List[object]]::new()
    foreach ($group in $config.groups) {
        $folder = $group.folder
        if (-not (Test-FolderName $folder)) {
            throw "Укажите имя папки folder для блока $($group.id) в проекте $($project.Name)."
        }
        if (-not $known.Add($folder)) { throw "Повторяется папка помещения $folder в проекте $($project.Name)." }
        [void]$ids.Add($group.id)
        $groups.Add($group)
    }
    foreach ($directory in $directories) {
        if ($known.Contains($directory.Name)) { continue }
        $firstImage = Get-ChildItem -LiteralPath $directory.FullName -File |
            Where-Object { $_.Extension -in $imageExtensions -and
                -not ($directory.Name -ieq $coverFolder -and $_.Name -ieq $coverName) } | Select-Object -First 1
        if ($firstImage) {
            $id = $directory.Name
            while (-not $ids.Add($id)) { $id = 'room-' + $id }
            $groups.Add([pscustomobject]@{
                id = $id; folder = $directory.Name;
                title = ($directory.Name -replace '[-_]+', ' '); images = @()
            })
        }
    }

    foreach ($group in $groups) {
        $directory = $directories | Where-Object Name -eq $group.folder | Select-Object -First 1
        $files = [Collections.Generic.Dictionary[string,IO.FileInfo]]::new([StringComparer]::OrdinalIgnoreCase)
        $includesCover = @($group.images | ForEach-Object { if ($_ -is [string]) { $_ } else { $_.file } }) -contains $coverName
        if ($directory) {
            if ($directory.Name -cne $group.folder) { throw "Исправьте регистр имени папки $($group.folder) в project.json." }
            foreach ($file in (Get-ChildItem -LiteralPath $directory.FullName -File | Sort-Object Name)) {
                if ($file.Extension -in $imageExtensions -and
                    -not (($group.presentation.startsWithCover -or -not $includesCover) -and $group.folder -ieq $coverFolder -and $file.Name -ieq $coverName)) {
                    $files.Add($file.Name, $file)
                }
            }
        }
        $images = [Collections.Generic.List[object]]::new()
        foreach ($entry in $group.images) {
            $name = if ($entry -is [string]) { $entry } else { $entry.file }
            if (-not (Test-FolderName $name)) { throw "Укажите имя файла без пути в блоке $($group.id)." }
            $file = $null
            if ($files.TryGetValue($name, [ref]$file)) {
                if ($entry -is [string]) { $entry = $file.Name } else { $entry.file = $file.Name }
                $images.Add($entry)
                [void]$files.Remove($name)
            }
        }
        foreach ($name in ($files.Keys | Sort-Object)) { $images.Add($name) }
        $group.images = $images.ToArray()
        $group
    }
}

function Get-RouteUpdate($project, $config, $group, $template, $coverName, $coverFolder) {
    $title = $config.title.Trim()
    $description = if ($config.description) { $config.description } elseif ($config.subtitle) { $config.subtitle } else { $title }
    $canonical = 'https://vanoos-git.github.io/ivu-vis/' + [Uri]::EscapeDataString($project.Name) + '/'
    $routeDirectory = $project.FullName
    $assets = '../projects/'
    $dataProject = './'
    $roomAttribute = ''
    $social = ''
    $body = 'project-overview presentation'
    $status = 'Загружаем проект…'
    $noScript = 'Включите JavaScript, чтобы открыть проект'
    if ($group) {
        $slug = if ($group.folder) { $group.folder } else {
            $value = if ($group.presentation.slug) { $group.presentation.slug } else { $group.id }
            $value.Trim().ToLowerInvariant() -replace '[^\p{L}\p{N}_-]+', '-'
        }
        if (-not (Test-FolderName $slug)) { throw "Недопустимый адрес помещения $($group.id)." }
        $routeDirectory = Join-Path $routeDirectory $slug
        $canonical += [Uri]::EscapeDataString($slug) + '/'
        $title = $group.title + ' — ' + $title
        $description = $group.title + ' — ' + $description
        $assets = '../../projects/'
        $dataProject = '../'
        $roomAttribute = ' data-room="' + [Net.WebUtility]::HtmlEncode($slug) + '"'
        $body = 'presentation'
        $status = 'Загружаем ракурсы…'
        $noScript = 'Включите JavaScript, чтобы открыть ракурсы помещения'
    } else {
        $social = @(
            '  <meta property="og:type" content="website">'
            '  <meta property="og:title" content="' + [Net.WebUtility]::HtmlEncode($title) + '">'
            '  <meta property="og:description" content="' + [Net.WebUtility]::HtmlEncode($description) + '">'
            '  <meta property="og:url" content="' + $canonical + '">'
            if ($coverName) {
                '  <meta property="og:image" content="' + $canonical + [Uri]::EscapeDataString($coverFolder) + '/' + [Uri]::EscapeDataString($coverName) + '">'
            }
        ) -join "`n"
        $social += "`n"
    }
    $values = @{
        title = [Net.WebUtility]::HtmlEncode($title); description = [Net.WebUtility]::HtmlEncode($description)
        canonical = $canonical; assets = $assets; project = $dataProject; body = $body
        room = $roomAttribute; social = $social; status = $status; noscript = $noScript
    }
    $html = [regex]::Replace($template, '\{\{(\w+)\}\}', { param($match) $values[$match.Groups[1].Value] })
    $path = Join-Path $routeDirectory 'index.html'
    $exists = Test-Path -LiteralPath $path -PathType Leaf
    $original = if ($exists) { Get-Content -Raw -Encoding UTF8 -LiteralPath $path }
    if (-not $exists -or $original.TrimEnd([char]13, [char]10) -cne $html) {
        [pscustomobject]@{ Path = $path; RouteDirectory = $routeDirectory; Original = $original; Exists = $exists;
            Content = $html; Message = "Собрана страница $canonical" }
    }
}

if ($LoadFunctionsOnly) { return }

try {
    $root = $env:IVU_SYNC_ROOT;
    if (-not (Test-Path -LiteralPath (Join-Path $root 'index.html') -PathType Leaf)) {
        throw 'Папка ivu-vis должна находиться рядом с этим скриптом.';
    }
    $projects = Join-Path $root 'projects';
    $updates = @();
    if (Test-Path -LiteralPath $projects -PathType Container) {
        $catalog = [Collections.Generic.List[object]]::new();
        $template = (Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $projects 'presentation.template.html')).TrimEnd([char]13, [char]10)
        $updates = @(foreach ($project in (Get-ChildItem -Directory -LiteralPath $root | Where-Object { $_.Name -ne 'projects' -and (Test-Path -LiteralPath (Join-Path $_.FullName 'project.json') -PathType Leaf) } | Sort-Object Name)) {
            $configPath = Join-Path $project.FullName 'project.json';
            if (-not (Test-Path -LiteralPath $configPath -PathType Leaf)) { continue }
            $imagesPath = Join-Path $project.FullName 'images';
            try {
                $originalJson = Get-Content -Raw -Encoding UTF8 -LiteralPath $configPath;
                $config = $originalJson | ConvertFrom-Json;
            } catch {
                throw ('Проверьте синтаксис ' + $project.Name + '/project.json.');
            }
            if ($config -isnot [pscustomobject] -or $config.title -isnot [string] -or -not $config.title.Trim()) {
                throw ('Укажите заголовок title в ' + $project.Name + '/project.json.');
            }
            $subtitle = if ($config.subtitle -is [string]) { $config.subtitle.Trim() } else { '' };
            $catalog.Add([pscustomobject]@{ folder = $project.Name; title = $config.title.Trim(); subtitle = $subtitle });
            $hasGroups = [bool]$config.PSObject.Properties['groups']
            $beforeGroups = if ($hasGroups) { ConvertTo-Json -InputObject $config.groups -Depth 100 }
            $definitions = [Collections.Generic.Dictionary[string,object]]::new([StringComparer]::OrdinalIgnoreCase)
            $configured = @(Get-ConfiguredImages $config $project.Name $definitions)
            $coverName = if ($config.cover -is [string]) { $config.cover } else { $config.cover.file }
            $coverFolder = if ($config.cover.folder) { $config.cover.folder } else { 'images' }
            if ($coverName) {
                if (-not (Test-FolderName $coverName) -or -not (Test-FolderName $coverFolder) -or
                    -not (Test-Path -LiteralPath (Join-Path (Join-Path $project.FullName $coverFolder) $coverName) -PathType Leaf)) {
                    throw "Не найден файл обложки $coverFolder/$coverName в проекте $($project.Name)."
                }
            }
            if ((Test-Path -LiteralPath $imagesPath -PathType Container) -and -not ($config.groups | Where-Object folder)) {
                $files = @(Get-ChildItem -File -Force -LiteralPath $imagesPath | Sort-Object -Property Name);
                $byName = [Collections.Generic.Dictionary[string,IO.FileInfo]]::new([StringComparer]::OrdinalIgnoreCase);
                foreach ($file in $files) { $byName.Add($file.Name, $file) }
                $listed = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase);
                if ($coverName) { [void]$listed.Add($coverName) }
                $next = [Collections.Generic.List[object]]::new();
                foreach ($entry in $configured) {
                    $name = if ($entry -is [string]) { $entry } else { $entry.file };
                    if ($name -isnot [string] -or -not $name.Trim() -or $name.Contains('/') -or $name.Contains([char]92) -or $name -in '.', '..') {
                        throw ('Укажите имена файлов без пути в ' + $project.Name + '/project.json.');
                    }
                    $file = $null;
                    if ($coverName -and $name -ieq $coverName) { continue }
                    if (-not $byName.TryGetValue($name, [ref]$file)) { continue }
                    if ($name -cne $file.Name) {
                        if ($entry -is [string]) { $entry = $file.Name } else { $entry.file = $file.Name }
                    }
                    $next.Add($entry);
                    [void]$listed.Add($file.Name);
                }
                foreach ($file in $files) {
                    if ($file.Extension -in $imageExtensions -and $listed.Add($file.Name)) {
                        $next.Add($file.Name);
                    }
                }
                $byRoom = [Collections.Generic.Dictionary[string,object]]::new([StringComparer]::OrdinalIgnoreCase)
                $rooms = [Collections.Generic.List[object]]::new()
                foreach ($entry in $next) {
                    $name = if ($entry -is [string]) { $entry } else { $entry.file }
                    $roomName = Get-RoomName $name
                    $room = $null
                    if (-not $byRoom.TryGetValue($roomName, [ref]$room)) {
                        $definition = $null
                        if (-not $definitions.TryGetValue($roomName, [ref]$definition)) {
                            $definition = [pscustomobject]@{ id = $roomName; title = $roomName; images = @() }
                        }
                        $room = @{ Definition = $definition; Images = [Collections.Generic.List[object]]::new() }
                        $byRoom.Add($roomName, $room)
                        $rooms.Add($room)
                    }
                    $room.Images.Add($entry)
                }
                $groups = @(foreach ($room in $rooms) {
                    $room.Definition.images = $room.Images.ToArray()
                    $room.Definition
                })
            } else {
                $groups = @(Get-RoomFolderGroups $project $config $coverName $coverFolder)
            }
            if (-not $hasGroups -or $config.PSObject.Properties['images'] -or
                $beforeGroups -cne (ConvertTo-Json -InputObject $groups -Depth 100)) {
                if ($hasGroups) { $config.groups = $groups }
                else { $config | Add-Member -NotePropertyName groups -NotePropertyValue $groups }
                $config.PSObject.Properties.Remove('images')
                [pscustomobject]@{
                    Path = $configPath; Original = $originalJson; Exists = $true;
                    Content = ConvertTo-Json -InputObject $config -Depth 100;
                    Message = $project.Name + ' — обновлены списки кадров, помещений ' + $groups.Count + '.';
                };
            }
            Get-RouteUpdate $project $config $null $template $coverName $coverFolder
            foreach ($group in $groups) {
                if (($group.folder -or $group.presentation.staticPage -eq $true) -and
                    ($group.images.Count -or ($group.presentation.startsWithCover -and $coverName))) {
                    Get-RouteUpdate $project $config $group $template $coverName $coverFolder
                }
            }
        });
        $catalogPath = Join-Path $projects 'catalog.json';
        $hasCatalog = Test-Path -LiteralPath $catalogPath -PathType Leaf;
        $catalogBefore = if ($hasCatalog) { Get-Content -Raw -Encoding UTF8 -LiteralPath $catalogPath };
        $catalogJson = ConvertTo-Json -InputObject ($catalog.ToArray()) -Depth 5;
        if (-not $hasCatalog -or $catalogBefore -cne ($catalogJson + [Environment]::NewLine)) {
            $updates += [pscustomobject]@{
                Path = $catalogPath; Original = $catalogBefore; Exists = $hasCatalog; Content = $catalogJson;
                Message = 'Каталог проектов обновлён. Карточек — ' + $catalog.Count + '.';
            };
        }
    }
    foreach ($update in $updates) {
        if ($update.RouteDirectory -and -not (Test-Path -LiteralPath $update.RouteDirectory)) {
            New-Item -ItemType Directory -Path $update.RouteDirectory | Out-Null
        }
        $tempPath = $update.Path + '.' + [guid]::NewGuid().ToString('N') + '.tmp';
        try {
            [IO.File]::WriteAllText($tempPath, $update.Content + [Environment]::NewLine, [Text.UTF8Encoding]::new($false));
            if ($update.Exists) {
                if ((Get-Content -Raw -Encoding UTF8 -LiteralPath $update.Path) -cne $update.Original) {
                    throw ('Файл изменился во время сверки — ' + $update.Path + '. Запустите сверку повторно.');
                }
                [IO.File]::Replace($tempPath, $update.Path, [NullString]::Value);
            } else { [IO.File]::Move($tempPath, $update.Path) }
        } finally {
            if ([IO.File]::Exists($tempPath)) { [IO.File]::Delete($tempPath) }
        }
        Write-Host $update.Message;
    }
    if (-not $updates.Count) { Write-Host 'Списки изображений, страницы и каталог актуальны.' }
} catch {
    [Console]::Error.WriteLine($_.Exception.Message);
    exit 1;
}
exit 0;
