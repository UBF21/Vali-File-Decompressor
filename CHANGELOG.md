# Cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/); versionado semántico.

## [Sin publicar]

## [0.1.0] - 2026-12-08

Primera versión.

### Agregado
- Extracción por lotes de `.zip`, `.7z` y `.rar` (RAR4 y RAR5), con y sin contraseña, también con nombres cifrados.
- Reconocimiento del formato por la firma interna del archivo.
- Perfiles de clasificación con reglas por expresión regular y carpetas con variables.
- Vista previa por archivo, carpeta del lote, «Carpeta por archivo» o «Todo junto», política de conflictos.
- Mover los originales a `procesados` (nunca se borran).
- Avance en vivo, cancelación, reintento por archivo y contraseña por archivo.
- Historial de lotes, que incluye los archivos dañados con su motivo, y reporte CSV.
- Interfaz clara y oscura, paleta de comandos, atajos y diseño adaptable.
- Copia de los datos de versiones anteriores al primer arranque.
- Pruebas: unitarias, de integración, de interfaz real y con WinRAR real.

### Corregido
- Las contraseñas con acentos o `ñ` no abrían los `.rar` (UnRAR espera la página de códigos de Windows, no UTF-8).
- La carpeta de destino de un `.7z` o `.rar` mostraba la extensión en el nombre.

[Sin publicar]: https://github.com/UBF21/Vali-File-Decompressor/compare/v0.1.0...dev
[0.1.0]: https://github.com/UBF21/Vali-File-Decompressor/releases/tag/v0.1.0
