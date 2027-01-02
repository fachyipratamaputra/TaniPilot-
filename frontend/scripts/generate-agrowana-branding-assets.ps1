$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Drawing

$frontendRoot = Split-Path -Parent $PSScriptRoot
$sourcePath = Join-Path $frontendRoot 'src\assets\branding\agrowana-logo.png'
$androidRes = Join-Path $frontendRoot 'android\app\src\main\res'
$publicAssets = Join-Path $frontendRoot 'public\assets'

if (-not (Test-Path -LiteralPath $sourcePath -PathType Leaf)) {
    throw "Logo source not found: $sourcePath"
}

$logo = [System.Drawing.Bitmap]::new($sourcePath)
$green = [System.Drawing.ColorTranslator]::FromHtml('#245B35')
$splashBackground = [System.Drawing.ColorTranslator]::FromHtml('#F3F8F0')
$written = 0

function Write-ContainedPng {
    param(
        [System.Drawing.Image]$Source,
        [string]$Path,
        [int]$Width,
        [int]$Height,
        [double]$MaxFraction,
        [System.Drawing.Color]$Background
    )

    $directory = Split-Path -Parent $Path
    New-Item -ItemType Directory -Force -Path $directory | Out-Null

    $canvas = [System.Drawing.Bitmap]::new(
        $Width,
        $Height,
        [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
    )
    $graphics = [System.Drawing.Graphics]::FromImage($canvas)

    try {
        $graphics.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy
        $graphics.Clear($Background)
        $graphics.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceOver
        $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
        $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality

        $scale = [Math]::Min(
            ($Width * $MaxFraction) / $Source.Width,
            ($Height * $MaxFraction) / $Source.Height
        )
        $drawWidth = [Math]::Max(1, [int][Math]::Round($Source.Width * $scale))
        $drawHeight = [Math]::Max(1, [int][Math]::Round($Source.Height * $scale))
        $x = [int][Math]::Floor(($Width - $drawWidth) / 2)
        $y = [int][Math]::Floor(($Height - $drawHeight) / 2)
        $destination = [System.Drawing.Rectangle]::new($x, $y, $drawWidth, $drawHeight)

        $graphics.DrawImage(
            $Source,
            $destination,
            0,
            0,
            $Source.Width,
            $Source.Height,
            [System.Drawing.GraphicsUnit]::Pixel
        )
        $canvas.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
    }
    finally {
        $graphics.Dispose()
        $canvas.Dispose()
    }

    $script:written = $script:written + 1
}

try {
    foreach ($size in @(192, 512)) {
        Write-ContainedPng $logo (Join-Path $publicAssets "agrowana-icon-$size.png") $size $size 0.96 $green
    }
    Write-ContainedPng $logo (Join-Path $publicAssets 'agrowana-icon-192-apple.png') 192 192 0.96 $green
    Write-ContainedPng $logo (Join-Path $publicAssets 'agrowana-icon-maskable-512.png') 512 512 0.54 $green

    $densities = @(
        @{ Name = 'mdpi'; Launcher = 48; Foreground = 108 },
        @{ Name = 'hdpi'; Launcher = 72; Foreground = 162 },
        @{ Name = 'xhdpi'; Launcher = 96; Foreground = 216 },
        @{ Name = 'xxhdpi'; Launcher = 144; Foreground = 324 },
        @{ Name = 'xxxhdpi'; Launcher = 192; Foreground = 432 }
    )

    foreach ($density in $densities) {
        $mipmap = Join-Path $androidRes "mipmap-$($density.Name)"
        $launcherSize = $density.Launcher
        $foregroundSize = $density.Foreground

        Write-ContainedPng $logo (Join-Path $mipmap 'ic_launcher.png') $launcherSize $launcherSize 0.96 $green
        Write-ContainedPng $logo (Join-Path $mipmap 'ic_launcher_round.png') $launcherSize $launcherSize 0.68 $green
        Write-ContainedPng $logo (Join-Path $mipmap 'ic_launcher_foreground.png') $foregroundSize $foregroundSize 0.58 ([System.Drawing.Color]::FromArgb(0, 0, 0, 0))
    }

    $splashFolders = Get-ChildItem -LiteralPath $androidRes -Directory -Filter 'drawable*'
    foreach ($folder in $splashFolders) {
        $splashPath = Join-Path $folder.FullName 'splash.png'
        if (-not (Test-Path -LiteralPath $splashPath -PathType Leaf)) {
            continue
        }

        $existingSplash = [System.Drawing.Bitmap]::new($splashPath)
        try {
            $splashWidth = $existingSplash.Width
            $splashHeight = $existingSplash.Height
        }
        finally {
            $existingSplash.Dispose()
        }

        Write-ContainedPng $logo $splashPath $splashWidth $splashHeight 0.64 $splashBackground
    }
}
finally {
    $logo.Dispose()
}

Write-Output "Generated $written PNG assets from $sourcePath"
