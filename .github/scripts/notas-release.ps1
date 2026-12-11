# Arma las notas de una release de GitHub a partir de la sección de esa versión en CHANGELOG.md.
# Falla si la sección no existe o está vacía: una release sin notas es un error de publicación, no un caso válido.
param(
    [Parameter(Mandatory)][string]$Tag,
    [Parameter(Mandatory)][string]$Installer,   # nombre del instalador adjunto
    [Parameter(Mandatory)][string]$Hash,        # SHA-256 del instalador
    [Parameter(Mandatory)][bool]$Signed,
    [Parameter(Mandatory)][string]$Repo,        # propietario/repositorio
    [string]$Changelog = 'CHANGELOG.md',
    [Parameter(Mandatory)][string]$Out
)

$ErrorActionPreference = 'Stop'
$version = $Tag -replace '^v', ''

$lines = Get-Content -LiteralPath $Changelog -Encoding UTF8
$starts = @(0..($lines.Count - 1) | Where-Object { $lines[$_].StartsWith("## [$version]") })
if ($starts.Count -eq 0) { throw "CHANGELOG.md no tiene la sección '## [$version]'. Añádela antes de publicar." }
if ($starts.Count -gt 1) { throw "CHANGELOG.md tiene la sección '## [$version]' repetida. Debe haber una sola." }
$start = $starts[0]

$body = New-Object System.Collections.Generic.List[string]
for ($i = $start + 1; $i -lt $lines.Count; $i++) {
    # La sección termina en el siguiente título de nivel 2 (otra versión, «Sin publicar»...) o en los enlaces de
    # referencia del final.
    if ($lines[$i].StartsWith('## ') -or $lines[$i] -match '^\[[^\]]+\]: ') { break }
    $body.Add($lines[$i])
}
$changes = ($body -join "`n").Trim()
if (-not $changes) { throw "La sección '## [$version]' de CHANGELOG.md está vacía." }

$aviso = if ($Signed) {
    '> Instalador firmado con SignPath Foundation.'
} else {
    '> **Instalador sin firmar.** Windows SmartScreen puede mostrar «Windows protegió su equipo». Pulsa **Más información → Ejecutar de todas formas**. Comprueba antes el archivo con la suma SHA-256 de abajo.'
}

$url = "https://github.com/$Repo"
$notas = @"
## Vali-File-Decompressor $version

Extractor por lotes para Windows: arrastra archivos o carpetas completas y los extrae **ordenados**. Admite ``.zip``, ``.7z`` y ``.rar``, con o sin contraseña.

$aviso

### Descarga

| Archivo | Qué es |
| --- | --- |
| ``$Installer`` | Instalador para Windows de 64 bits (se instala solo para tu usuario, sin permisos de administrador). |
| ``SHA256SUMS.txt`` | Sumas SHA-256 para verificar la descarga. |
| ``sbom.cdx.json`` | Lista de dependencias (SBOM, CycloneDX). |

**Verificar la descarga** (PowerShell, en la carpeta del instalador):

``````powershell
(Get-FileHash .\$Installer -Algorithm SHA256).Hash.ToLower()
# Debe coincidir con la línea del instalador en SHA256SUMS.txt
``````

SHA-256 del instalador: ``$Hash``

### Requisitos

- Windows 10 u 11 de 64 bits.
- WebView2 (viene con Windows 11 y con Windows 10 actualizado).

## Cambios en esta versión

$changes

---

[README]($url#readme) · [CHANGELOG completo]($url/blob/master/CHANGELOG.md) · [Política de seguridad]($url/security/policy) · [Cómo contribuir]($url/blob/master/CONTRIBUTING.md) · [Abrir un issue]($url/issues/new/choose) · Licencia MIT
"@

[System.IO.File]::WriteAllText($Out, $notas, (New-Object System.Text.UTF8Encoding($false)))
