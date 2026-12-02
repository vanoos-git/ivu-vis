param([switch]$LoadFunctionsOnly)

$functionsOnly = $LoadFunctionsOnly
$ErrorActionPreference = 'Stop'
$siteRoot = (Resolve-Path -LiteralPath $env:IVU_EDITOR_ROOT).Path
$buildSource = [IO.File]::ReadAllText((Join-Path $siteRoot 'update-ivu-vis.cmd'), [Text.Encoding]::UTF8)
$buildParts = $buildSource -split '(?m)^:PowerShell\r?$', 2
if ($buildParts.Count -ne 2) { throw 'Не удалось прочитать сборщик проекта.' }
. ([scriptblock]::Create($buildParts[1])) -LoadFunctionsOnly

function ConvertTo-ProjectSlug([string]$text) {
    $letters = @{ а='a'; б='b'; в='v'; г='g'; д='d'; е='e'; ё='yo'; ж='zh'; з='z'; и='i'; й='y'
        к='k'; л='l'; м='m'; н='n'; о='o'; п='p'; р='r'; с='s'; т='t'; у='u'; ф='f'; х='kh'
        ц='ts'; ч='ch'; ш='sh'; щ='shch'; ъ=''; ы='y'; ь=''; э='e'; ю='yu'; я='ya' }
    $ascii = [regex]::Replace($text.ToLowerInvariant(), '[а-яё]', { param($letter) $letters[$letter.Value] })
    return ($ascii -replace '[^a-z0-9]+', '-').Trim('-')
}

function Assert-ProjectSlug([string]$value, [string]$label, [string[]]$reserved) {
    if ($value -notmatch '^[a-z0-9]+(?:-[a-z0-9]+)*$' -or
        $value -match '^(con|prn|aux|nul|com[0-9]|lpt[0-9])$' -or $value -in $reserved -or $value.Length -gt 80) {
        throw "Проверьте адрес $label. Используйте до 80 символов: латинские буквы, цифры и дефисы."
    }
}

function Copy-ProjectFrame($frame, [string]$directory, $names) {
    if (-not (Test-Path -LiteralPath $frame.Source -PathType Leaf)) {
        throw "Файл не найден: $($frame.Source)"
    }
    $file = Get-Item -LiteralPath $frame.Source
    if ($file.Extension -notin $imageExtensions) { throw "Неподдерживаемый формат: $($file.Name)" }
    $name = $file.Name
    $suffix = 2
    while (-not $names.Add($name)) {
        $name = $file.BaseName + '-' + $suffix + $file.Extension
        $suffix++
    }
    [IO.File]::Copy($file.FullName, (Join-Path $directory $name))
    $data = [ordered]@{ file = $name }
    if ($frame.Label) { $data.label = $frame.Label }
    if ($frame.Alt) { $data.alt = $frame.Alt }
    return [pscustomobject]$data
}

function Export-Project($draft, [string]$parent) {
    if (-not $draft.Title) { throw 'Укажите название проекта.' }
    Assert-ProjectSlug $draft.Slug 'проекта' @('projects', 'tools')
    if (-not $draft.Rooms.Count) { throw 'Добавьте хотя бы одно помещение.' }
    $roomFolders = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    foreach ($room in $draft.Rooms) {
        if (-not $room.Title) { throw 'Укажите название каждого помещения.' }
        Assert-ProjectSlug $room.Slug ('помещения «' + $room.Title + '»') @('cover', 'images')
        if (-not $roomFolders.Add($room.Slug)) { throw "Повторяется адрес помещения: $($room.Slug)." }
        if (-not $room.Frames.Count) { throw "Добавьте изображения для помещения «$($room.Title)»." }
    }
    $parent = (Resolve-Path -LiteralPath $parent).Path
    $destination = Join-Path $parent $draft.Slug
    if (Test-Path -LiteralPath $destination) { throw "Папка уже существует: $destination. Выберите другой адрес или папку." }
    $template = (Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $siteRoot 'projects/presentation.template.html')).TrimEnd([char]13, [char]10)
    $utf8 = [Text.UTF8Encoding]::new($false)
    $staging = Join-Path $parent ('.ivu-project-' + [guid]::NewGuid().ToString('N'))
    $working = Join-Path $staging $draft.Slug
    New-Item -ItemType Directory -Path $staging | Out-Null
    try {
        $project = New-Item -ItemType Directory -Path $working
        $frameLocations = @{}
        $groups = @(foreach ($room in $draft.Rooms) {
            $roomDirectory = New-Item -ItemType Directory -Path (Join-Path $working $room.Slug)
            $names = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
            $frames = @(foreach ($frame in $room.Frames) {
                $entry = Copy-ProjectFrame $frame $roomDirectory.FullName $names
                $frameLocations[$frame.Id] = @{ Entry = $entry; Folder = $room.Slug }
                $entry
            })
            $presentation = [ordered]@{ layout = $room.Layout; teaser = @($room.Teaser) }
            if ($room.HeroId) { $presentation.hero = $frameLocations[$room.HeroId].Entry.file }
            if ($room.PreviewId) { $presentation.preview = $frameLocations[$room.PreviewId].Entry.file }
            if ($room.SectionLabel) { $presentation.sectionLabel = $room.SectionLabel }
            if ($room.MobileNote.Count) { $presentation.mobileNote = @($room.MobileNote) }
            [pscustomobject]@{
                id = $room.Slug; folder = $room.Slug; title = $room.Title
                caption = $room.Caption; images = $frames; presentation = [pscustomobject]$presentation
            }
        })

        if ($draft.CoverFile) {
            $coverDirectory = New-Item -ItemType Directory -Path (Join-Path $working 'cover')
            $names = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
            $entry = Copy-ProjectFrame @{ Source = $draft.CoverFile; Alt = $draft.CoverAlt } $coverDirectory.FullName $names
            $cover = [ordered]@{ folder = 'cover'; file = $entry.file; alt = $draft.CoverAlt }
        } else {
            $coverId = if ($draft.CoverFrameId) { $draft.CoverFrameId } else { $draft.Rooms[0].Frames[0].Id }
            $selected = $frameLocations[$coverId]
            if (-not $selected) { throw 'Выберите обложку из доступных кадров.' }
            $cover = [ordered]@{ folder = $selected.Folder; file = $selected.Entry.file }
            if ($selected.Entry.label) { $cover.label = $selected.Entry.label }
            if ($draft.CoverAlt) { $cover.alt = $draft.CoverAlt } elseif ($selected.Entry.alt) { $cover.alt = $selected.Entry.alt }
        }
        $config = [pscustomobject][ordered]@{
            title = $draft.Title; subtitle = $draft.Subtitle; description = $draft.Description
            presentation = [ordered]@{ type = $draft.Type; cover = [ordered]@{
                lead = $draft.Lead; headline = $(if ($draft.Headline) { $draft.Headline } else { $draft.Title })
                category = $draft.Category; caption = @($draft.CoverCaption)
            } }
            groups = $groups; cover = [pscustomobject]$cover
        }
        $json = ConvertTo-Json -InputObject $config -Depth 20
        [IO.File]::WriteAllText((Join-Path $working 'project.json'), $json + [Environment]::NewLine, $utf8)
        $routes = @(Get-RouteUpdate $project $config $null $template $cover.file $cover.folder)
        foreach ($group in $groups) { $routes += Get-RouteUpdate $project $config $group $template $cover.file $cover.folder }
        foreach ($route in $routes) { [IO.File]::WriteAllText($route.Path, $route.Content + [Environment]::NewLine, $utf8) }
        [IO.Directory]::Move($working, $destination)
        return $destination
    } finally {
        if (Test-Path -LiteralPath $staging -PathType Container) {
            $resolved = (Resolve-Path -LiteralPath $staging).Path
            if ($resolved -eq $staging -and [IO.Directory]::GetParent($resolved).FullName -eq $parent -and
                [IO.Path]::GetFileName($resolved).StartsWith('.ivu-project-')) {
                Remove-Item -LiteralPath $resolved -Recurse -Force
            }
        }
    }
}

if ($functionsOnly) { return }

Add-Type -AssemblyName System.Windows.Forms, System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

function New-EditorButton([string]$text, [scriptblock]$action) {
    $button = New-Object Windows.Forms.Button
    $button.Text = $text
    $button.AutoSize = $true
    $button.Padding = [Windows.Forms.Padding]::new(4, 0, 4, 0)
    $button.Add_Click($action)
    return $button
}

function New-EditorBar {
    $bar = New-Object Windows.Forms.FlowLayoutPanel
    $bar.AutoSize = $true
    $bar.AutoSizeMode = 'GrowAndShrink'
    $bar.Dock = 'Fill'
    return $bar
}

function New-EditorGrid([int]$labelWidth) {
    $grid = New-Object Windows.Forms.TableLayoutPanel
    $grid.ColumnCount = 2
    $grid.Dock = 'Fill'
    [void]$grid.ColumnStyles.Add([Windows.Forms.ColumnStyle]::new('Absolute', $labelWidth))
    [void]$grid.ColumnStyles.Add([Windows.Forms.ColumnStyle]::new('Percent', 100))
    return $grid
}

function Add-EditorRow($grid, [string]$label, $control, [int]$height) {
    $row = $grid.RowCount++
    [void]$grid.RowStyles.Add([Windows.Forms.RowStyle]::new('Absolute', $height))
    $caption = New-Object Windows.Forms.Label
    $caption.Text = $label
    $caption.Dock = 'Fill'
    $caption.TextAlign = 'MiddleLeft'
    $control.Dock = 'Fill'
    $grid.Controls.Add($caption, 0, $row)
    $grid.Controls.Add($control, 1, $row)
}

function Add-EditorText($grid, [string]$label, [int]$height = 32, [string]$value = '') {
    $box = New-Object Windows.Forms.TextBox
    $box.Text = $value
    if ($height -gt 40) { $box.Multiline = $true; $box.ScrollBars = 'Vertical' }
    Add-EditorRow $grid $label $box $height
    return $box
}

function Read-EditorLines($textBox) {
    $textBox.Lines | ForEach-Object { $_.Trim() } | Where-Object { $_ }
}

function Select-EditorImages([bool]$multiple) {
    $dialog = New-Object Windows.Forms.OpenFileDialog
    $dialog.Title = 'Выберите изображения'
    $dialog.Filter = 'Изображения|' + (($imageExtensions | ForEach-Object { '*' + $_ }) -join ';')
    $dialog.Multiselect = $multiple
    try {
        if ($dialog.ShowDialog($form) -eq 'OK') { $dialog.FileNames }
    } finally { $dialog.Dispose() }
}

function Move-EditorItem($items, [int]$index, [int]$distance) {
    $target = $index + $distance
    if ($index -lt 0 -or $target -lt 0 -or $target -ge $items.Count) { return $index }
    $item = $items[$index]
    $items.RemoveAt($index)
    $items.Insert($target, $item)
    return $target
}

$script:rooms = [Collections.Generic.List[object]]::new()
$script:activeRoom = $null
$script:coverPath = ''
$script:coverFrameId = ''
$script:loadingRoom = $false
$script:loadingFrames = $false
$layouts = @('living', 'laundry', 'wardrobe')

$form = New-Object Windows.Forms.Form
$form.Text = 'IVU VIS · Редактор проектов'
$form.StartPosition = 'CenterScreen'
$form.MinimumSize = [Drawing.Size]::new(910, 680)
$form.ClientSize = [Drawing.Size]::new(1080, 770)
$form.Font = [Drawing.Font]::new('Segoe UI', 10)
$form.AutoScaleMode = 'Dpi'
$form.Padding = [Windows.Forms.Padding]::new(12)

$tabs = New-Object Windows.Forms.TabControl
$tabs.Dock = 'Fill'
$projectTab = New-Object Windows.Forms.TabPage('Проект')
$roomsTab = New-Object Windows.Forms.TabPage('Помещения')
$projectTab.Padding = [Windows.Forms.Padding]::new(16)
$roomsTab.Padding = [Windows.Forms.Padding]::new(10)
$tabs.TabPages.Add($projectTab)
$tabs.TabPages.Add($roomsTab)
$form.Controls.Add($tabs)

$projectGrid = New-EditorGrid 245
$projectTab.Controls.Add($projectGrid)
$projectTitle = Add-EditorText $projectGrid 'Название проекта'
$projectSlug = Add-EditorText $projectGrid 'Адрес папки'
$projectSubtitle = Add-EditorText $projectGrid 'Подзаголовок в каталоге' 32 '3D-визуализация интерьера'
$projectDescription = Add-EditorText $projectGrid 'Описание для ссылки' 60
$projectType = Add-EditorText $projectGrid 'Тип проекта на обложке' 32 '3D-визуализация'
$projectCategory = Add-EditorText $projectGrid 'Малая подпись на обложке' 32 'Проект'
$projectLead = Add-EditorText $projectGrid 'Верхняя строка заголовка'
$projectHeadline = Add-EditorText $projectGrid 'Крупный заголовок обложки'
$projectCaption = Add-EditorText $projectGrid 'Подпись на обложке' 60
$projectCoverAlt = Add-EditorText $projectGrid 'Описание изображения обложки'
$coverControls = New-EditorBar
$coverControls.Controls.Add((New-EditorButton 'Выбрать файл…' {
    $file = @(Select-EditorImages $false)
    if ($file.Count) {
        $script:coverPath = $file[0]
        $script:coverFrameId = ''
        Update-CoverIndicator
        Refresh-EditorFrames $frames.CurrentRow.Index
    }
}))
$coverControls.Controls.Add((New-EditorButton 'Первый кадр' {
    $script:coverPath = ''
    $script:coverFrameId = ''
    Update-CoverIndicator
    Refresh-EditorFrames $frames.CurrentRow.Index
}))
Add-EditorRow $projectGrid 'Обложка проекта' $coverControls 37
$coverIndicator = New-Object Windows.Forms.Label
$coverIndicator.TextAlign = 'MiddleLeft'
$coverIndicator.AutoEllipsis = $true
Add-EditorRow $projectGrid '' $coverIndicator 34
$projectTitle.Add_TextChanged({
    if (-not $script:manualProjectSlug) { $projectSlug.Text = ConvertTo-ProjectSlug $projectTitle.Text }
})
$projectSlug.Add_Leave({ $script:manualProjectSlug = $projectSlug.Text -and $projectSlug.Text -ne (ConvertTo-ProjectSlug $projectTitle.Text) })

$roomPanels = New-Object Windows.Forms.TableLayoutPanel
$roomPanels.ColumnCount = 2
$roomPanels.RowCount = 1
$roomPanels.Dock = 'Fill'
[void]$roomPanels.ColumnStyles.Add([Windows.Forms.ColumnStyle]::new('Absolute', 215))
[void]$roomPanels.ColumnStyles.Add([Windows.Forms.ColumnStyle]::new('Percent', 100))
$roomsTab.Controls.Add($roomPanels)

$roomSidebar = New-Object Windows.Forms.TableLayoutPanel
$roomSidebar.Dock = 'Fill'
$roomSidebar.RowCount = 2
$roomSidebar.ColumnCount = 1
[void]$roomSidebar.RowStyles.Add([Windows.Forms.RowStyle]::new('Percent', 100))
[void]$roomSidebar.RowStyles.Add([Windows.Forms.RowStyle]::new('Absolute', 78))
$roomList = New-Object Windows.Forms.ListBox
$roomList.Dock = 'Fill'
$roomList.IntegralHeight = $false
$roomSidebar.Controls.Add($roomList, 0, 0)
$roomActions = New-EditorBar
$roomActions.Controls.Add((New-EditorButton 'Добавить' { Add-EditorRoom }))
$roomActions.Controls.Add((New-EditorButton 'Удалить' {
    $index = $roomList.SelectedIndex
    if ($index -lt 0 -or $script:rooms.Count -eq 1) { return }
    if ([Windows.Forms.MessageBox]::Show($form, 'Убрать помещение и его кадры из проекта?', 'Удаление помещения', 'YesNo', 'Question') -ne 'Yes') { return }
    $script:rooms.RemoveAt($index)
    Update-CoverIndicator
    Refresh-EditorRooms ([Math]::Min($index, $script:rooms.Count - 1))
}))
$roomActions.Controls.Add((New-EditorButton 'Выше' { Refresh-EditorRooms (Move-EditorItem $script:rooms $roomList.SelectedIndex -1) }))
$roomActions.Controls.Add((New-EditorButton 'Ниже' { Refresh-EditorRooms (Move-EditorItem $script:rooms $roomList.SelectedIndex 1) }))
$roomSidebar.Controls.Add($roomActions, 0, 1)
$roomPanels.Controls.Add($roomSidebar, 0, 0)

$roomContent = New-Object Windows.Forms.TableLayoutPanel
$roomContent.Dock = 'Fill'
$roomContent.ColumnCount = 1
$roomContent.RowCount = 4
[void]$roomContent.RowStyles.Add([Windows.Forms.RowStyle]::new('Absolute', 260))
[void]$roomContent.RowStyles.Add([Windows.Forms.RowStyle]::new('Absolute', 38))
[void]$roomContent.RowStyles.Add([Windows.Forms.RowStyle]::new('Percent', 100))
[void]$roomContent.RowStyles.Add([Windows.Forms.RowStyle]::new('Absolute', 76))
$roomPanels.Controls.Add($roomContent, 1, 0)
$roomGrid = New-EditorGrid 185
$roomContent.Controls.Add($roomGrid, 0, 0)
$roomTitle = Add-EditorText $roomGrid 'Название помещения'
$roomSlug = Add-EditorText $roomGrid 'Адрес папки'
$roomLayout = New-Object Windows.Forms.ComboBox
$roomLayout.DropDownStyle = 'DropDownList'
$roomLayout.Items.AddRange(@('Горизонтальный кадр', 'Вертикальный кадр', 'Вертикальный с деталью'))
Add-EditorRow $roomGrid 'Макет на телефоне' $roomLayout 32
$roomTeaser = Add-EditorText $roomGrid 'Заголовок блока ракурсов' 54
$roomCaption = Add-EditorText $roomGrid 'Подпись помещения'
$roomSection = Add-EditorText $roomGrid 'Метка раздела'
$roomNote = Add-EditorText $roomGrid 'Подпись детали'

$frameHeading = New-Object Windows.Forms.Label
$frameHeading.Text = 'Кадры в порядке показа · подпись и описание можно менять в таблице'
$frameHeading.TextAlign = 'MiddleLeft'
$frameHeading.Dock = 'Fill'
$roomContent.Controls.Add($frameHeading, 0, 1)
$frames = New-Object Windows.Forms.DataGridView
$frames.Dock = 'Fill'
$frames.SelectionMode = 'FullRowSelect'
$frames.MultiSelect = $false
$frames.AllowUserToAddRows = $false
$frames.AllowUserToDeleteRows = $false
$frames.AllowUserToResizeRows = $false
$frames.RowHeadersVisible = $false
$frames.BackgroundColor = [Drawing.SystemColors]::Window
$frames.AutoSizeColumnsMode = 'Fill'
foreach ($column in @(
    @{Name='File'; Head='Файл'; Weight=105; ReadOnly=$true},
    @{Name='Label'; Head='Подпись кадра'; Weight=90; ReadOnly=$false},
    @{Name='Alt'; Head='Описание изображения'; Weight=105; ReadOnly=$false},
    @{Name='Role'; Head='Назначение'; Weight=85; ReadOnly=$true}
)) {
    $field = New-Object Windows.Forms.DataGridViewTextBoxColumn
    $field.Name = $column.Name
    $field.HeaderText = $column.Head
    $field.ReadOnly = $column.ReadOnly
    $field.FillWeight = $column.Weight
    $field.SortMode = 'NotSortable'
    [void]$frames.Columns.Add($field)
}
$roomContent.Controls.Add($frames, 0, 2)

$frameActions = New-EditorBar
$frameActions.Controls.Add((New-EditorButton 'Добавить изображения…' {
    $files = @(Select-EditorImages $true)
    foreach ($file in $files) {
        if ($script:activeRoom.Frames.Source -contains $file) { continue }
        $script:activeRoom.Frames.Add([pscustomobject]@{ Id = [guid]::NewGuid().ToString('N'); Source = $file; Label = ''; Alt = '' })
    }
    Refresh-EditorFrames ($script:activeRoom.Frames.Count - 1)
    Update-CoverIndicator
}))
$frameActions.Controls.Add((New-EditorButton 'Убрать' {
    if (-not $frames.CurrentRow) { return }
    $index = $frames.CurrentRow.Index
    $id = $script:activeRoom.Frames[$index].Id
    $script:activeRoom.Frames.RemoveAt($index)
    if ($script:activeRoom.HeroId -eq $id) { $script:activeRoom.HeroId = '' }
    if ($script:activeRoom.PreviewId -eq $id) { $script:activeRoom.PreviewId = '' }
    Refresh-EditorFrames ([Math]::Min($index, $script:activeRoom.Frames.Count - 1))
    Update-CoverIndicator
}))
$frameActions.Controls.Add((New-EditorButton 'Выше' {
    if ($frames.CurrentRow) { Refresh-EditorFrames (Move-EditorItem $script:activeRoom.Frames $frames.CurrentRow.Index -1) }
}))
$frameActions.Controls.Add((New-EditorButton 'Ниже' {
    if ($frames.CurrentRow) { Refresh-EditorFrames (Move-EditorItem $script:activeRoom.Frames $frames.CurrentRow.Index 1) }
}))
$frameActions.Controls.Add((New-EditorButton 'Открыть кадр' {
    if ($frames.CurrentRow) {
        try { Start-Process -FilePath $script:activeRoom.Frames[$frames.CurrentRow.Index].Source }
        catch { [void][Windows.Forms.MessageBox]::Show($form, $_.Exception.Message, 'Не удалось открыть кадр') }
    }
}))
$frameActions.Controls.Add((New-EditorButton 'Обложка проекта' { Set-EditorFrameRole 'Cover' }))
$frameActions.Controls.Add((New-EditorButton 'Основной кадр' { Set-EditorFrameRole 'Hero' }))
$frameActions.Controls.Add((New-EditorButton 'Превью ракурсов' { Set-EditorFrameRole 'Preview' }))
$roomContent.Controls.Add($frameActions, 0, 3)

function Update-CoverIndicator {
    if ($script:coverPath) {
        $coverIndicator.Text = 'Файл: ' + [IO.Path]::GetFileName($script:coverPath)
        return
    }
    foreach ($room in $script:rooms) {
        $coverFrame = $room.Frames | Where-Object Id -eq $script:coverFrameId | Select-Object -First 1
        if ($coverFrame) {
            $coverIndicator.Text = $room.Title + ' · ' + [IO.Path]::GetFileName($coverFrame.Source)
            return
        }
    }
    $script:coverFrameId = ''
    $coverIndicator.Text = 'Автоматически: первый кадр первого помещения'
}

function Refresh-EditorFrames([int]$index = -1) {
    $script:loadingFrames = $true
    try {
        $frames.Rows.Clear()
        if (-not $script:activeRoom) { return }
        foreach ($frame in $script:activeRoom.Frames) {
            $roles = @(
                if ($frame.Id -eq $script:coverFrameId) { 'Обложка' }
                if ($frame.Id -eq $script:activeRoom.HeroId) { 'Основной' }
                if ($frame.Id -eq $script:activeRoom.PreviewId) { 'Превью' }
            ) -join ', '
            [void]$frames.Rows.Add([object[]]@([IO.Path]::GetFileName($frame.Source), $frame.Label, $frame.Alt, $roles))
        }
        if ($index -ge 0 -and $index -lt $frames.Rows.Count) {
            $frames.CurrentCell = $frames.Rows[$index].Cells['File']
        }
    } finally { $script:loadingFrames = $false }
}

function Set-EditorFrameRole([string]$role) {
    if (-not $frames.CurrentRow) { return }
    $index = $frames.CurrentRow.Index
    $id = $script:activeRoom.Frames[$index].Id
    switch ($role) {
        'Cover' {
            $script:coverPath = ''
            $script:coverFrameId = $id
            Update-CoverIndicator
        }
        'Hero' { $script:activeRoom.HeroId = if ($script:activeRoom.HeroId -eq $id) { '' } else { $id } }
        'Preview' { $script:activeRoom.PreviewId = if ($script:activeRoom.PreviewId -eq $id) { '' } else { $id } }
    }
    Refresh-EditorFrames $index
}

function Show-EditorRoom {
    if ($roomList.SelectedIndex -lt 0) { return }
    $script:activeRoom = $script:rooms[$roomList.SelectedIndex]
    $script:loadingRoom = $true
    try {
        $roomTitle.Text = $script:activeRoom.Title
        $roomSlug.Text = $script:activeRoom.Slug
        $roomLayout.SelectedIndex = [Array]::IndexOf($layouts, $script:activeRoom.Layout)
        $roomTeaser.Lines = [string[]]$script:activeRoom.Teaser
        $roomCaption.Text = $script:activeRoom.Caption
        $roomSection.Text = $script:activeRoom.SectionLabel
        $roomNote.Text = $script:activeRoom.MobileNote -join ' / '
        Refresh-EditorFrames
    } finally { $script:loadingRoom = $false }
}

function Refresh-EditorRooms([int]$index) {
    $script:loadingRoom = $true
    try {
        $roomList.Items.Clear()
        foreach ($room in $script:rooms) {
            $label = if ($room.Title) { $room.Title } else { 'Без названия' }
            [void]$roomList.Items.Add($label)
        }
        $roomList.SelectedIndex = $index
    } finally { $script:loadingRoom = $false }
    Show-EditorRoom
}

function Add-EditorRoom {
    $index = $script:rooms.Count + 1
    while ($script:rooms.Slug -contains "pomeshchenie-$index") { $index++ }
    $script:rooms.Add([pscustomobject]@{
        Title = "Помещение $index"; Slug = "pomeshchenie-$index"; ManualSlug = $false
        Layout = 'living'; Teaser = @(); Caption = ''; SectionLabel = ''; MobileNote = @()
        Frames = [Collections.Generic.List[object]]::new(); HeroId = ''; PreviewId = ''
    })
    Refresh-EditorRooms ($script:rooms.Count - 1)
}

$roomList.Add_SelectedIndexChanged({ if (-not $script:loadingRoom) { Show-EditorRoom } })
$roomTitle.Add_TextChanged({
    if ($script:loadingRoom -or -not $script:activeRoom) { return }
    $script:activeRoom.Title = $roomTitle.Text.Trim()
    if (-not $script:activeRoom.ManualSlug) { $roomSlug.Text = ConvertTo-ProjectSlug $roomTitle.Text }
    if ($roomList.SelectedIndex -ge 0) {
        $script:loadingRoom = $true
        try {
            $roomList.Items[$roomList.SelectedIndex] = if ($script:activeRoom.Title) { $script:activeRoom.Title } else { 'Без названия' }
        } finally { $script:loadingRoom = $false }
    }
    Update-CoverIndicator
})
$roomSlug.Add_TextChanged({ if (-not $script:loadingRoom) { $script:activeRoom.Slug = $roomSlug.Text.Trim() } })
$roomSlug.Add_Leave({ $script:activeRoom.ManualSlug = $roomSlug.Text -and $roomSlug.Text -ne (ConvertTo-ProjectSlug $roomTitle.Text) })
$roomLayout.Add_SelectedIndexChanged({
    if (-not $script:loadingRoom -and $roomLayout.SelectedIndex -ge 0) { $script:activeRoom.Layout = $layouts[$roomLayout.SelectedIndex] }
})
$roomTeaser.Add_TextChanged({ if (-not $script:loadingRoom) { $script:activeRoom.Teaser = @(Read-EditorLines $roomTeaser) } })
$roomCaption.Add_TextChanged({ if (-not $script:loadingRoom) { $script:activeRoom.Caption = $roomCaption.Text.Trim() } })
$roomSection.Add_TextChanged({ if (-not $script:loadingRoom) { $script:activeRoom.SectionLabel = $roomSection.Text.Trim() } })
$roomNote.Add_TextChanged({
    if (-not $script:loadingRoom) {
        $script:activeRoom.MobileNote = @($roomNote.Text -split ' / ' | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    }
})
$frames.Add_CellValueChanged({
    param($sender, $eventArgs)
    if ($script:loadingFrames -or $eventArgs.RowIndex -lt 0 -or $eventArgs.ColumnIndex -lt 0) { return }
    $column = $frames.Columns[$eventArgs.ColumnIndex].Name
    if ($column -in 'Label', 'Alt') {
        $script:activeRoom.Frames[$eventArgs.RowIndex].$column = ([string]$frames.Rows[$eventArgs.RowIndex].Cells[$column].Value).Trim()
    }
})

$footer = New-EditorBar
$footer.Dock = 'Bottom'
$footer.Padding = [Windows.Forms.Padding]::new(0, 7, 0, 0)
$exportButton = New-EditorButton 'Создать папку проекта…' {
    [void]$frames.EndEdit()
    if (-not $projectTitle.Text.Trim()) {
        $tabs.SelectedTab = $projectTab
        [void]$projectTitle.Focus()
        [void][Windows.Forms.MessageBox]::Show($form, 'Укажите название проекта.', 'Проект')
        return
    }
    $dialog = New-Object Windows.Forms.FolderBrowserDialog
    $dialog.Description = 'Выберите папку, внутри которой будет создан новый проект'
    $dialog.SelectedPath = [IO.Directory]::GetParent($siteRoot).FullName
    try {
        if ($dialog.ShowDialog($form) -ne 'OK') { return }
        $draft = [pscustomobject]@{
            Title = $projectTitle.Text.Trim(); Slug = $projectSlug.Text.Trim().ToLowerInvariant()
            Subtitle = $projectSubtitle.Text.Trim(); Description = $projectDescription.Text.Trim()
            Type = $projectType.Text.Trim(); Category = $projectCategory.Text.Trim()
            Lead = $projectLead.Text.Trim(); Headline = $projectHeadline.Text.Trim()
            CoverCaption = @(Read-EditorLines $projectCaption); CoverAlt = $projectCoverAlt.Text.Trim()
            CoverFile = $script:coverPath; CoverFrameId = $script:coverFrameId; Rooms = $script:rooms
        }
        $form.UseWaitCursor = $true
        $destination = Export-Project $draft $dialog.SelectedPath
        $statusLabel.Text = 'Готово: ' + $destination
        $message = @('Проект собран.', $destination, '', 'Открыть папку?') -join [Environment]::NewLine
        $result = [Windows.Forms.MessageBox]::Show($form, $message, 'IVU VIS', 'YesNo', 'Information')
        if ($result -eq 'Yes') { Start-Process -FilePath $destination }
    } catch {
        [void][Windows.Forms.MessageBox]::Show($form, $_.Exception.Message, 'Не удалось создать проект', 'OK', 'Error')
    } finally {
        $form.UseWaitCursor = $false
        $dialog.Dispose()
    }
}
$footer.Controls.Add($exportButton)
$statusLabel = New-Object Windows.Forms.Label
$statusLabel.Text = 'Сборка сохраняет папку проекта локально'
$statusLabel.Padding = [Windows.Forms.Padding]::new(7, 8, 0, 0)
$statusLabel.AutoSize = $true
$footer.Controls.Add($statusLabel)
$form.Controls.Add($footer)

Add-EditorRoom
Update-CoverIndicator
try { [void]$form.ShowDialog() } finally { $form.Dispose() }
