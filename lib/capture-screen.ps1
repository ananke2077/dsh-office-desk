$ErrorActionPreference = 'Stop'
$out = $env:ODK_CAPTURE_OUT
if ([string]::IsNullOrWhiteSpace($out)) { throw 'ODK_CAPTURE_OUT is required' }

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class OdkDpi {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
}
"@

try { [OdkDpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null } catch { try { [OdkDpi]::SetProcessDPIAware() | Out-Null } catch {} }

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

$bounds = [System.Windows.Forms.SystemInformation]::VirtualScreen
if ($bounds.Width -le 0 -or $bounds.Height -le 0) { throw 'empty virtual screen' }
if ($bounds.Width -gt 20000 -or $bounds.Height -gt 20000) { throw 'virtual screen is too large' }

$dir = [System.IO.Path]::GetDirectoryName($out)
if (-not [System.IO.Directory]::Exists($dir)) { [System.IO.Directory]::CreateDirectory($dir) | Out-Null }

$bitmap = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
try {
  $graphics.CopyFromScreen($bounds.Left, $bounds.Top, 0, 0, $bitmap.Size)
  $bitmap.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
} finally {
  $graphics.Dispose()
  $bitmap.Dispose()
}

[pscustomobject]@{
  width = $bounds.Width
  height = $bounds.Height
  left = $bounds.Left
  top = $bounds.Top
} | ConvertTo-Json -Compress
