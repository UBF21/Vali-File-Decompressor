# Cambios

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/); versionado semántico.

## [Sin publicar]

## [0.2.0] - 2026-12-12

### Añadido
- Antes de extraer cada archivo se comprueba que quepa en el disco de destino. Si no cabe, ese archivo queda con el error «Espacio insuficiente» (con lo que hace falta y lo que hay libre), sin escribir nada, y el resto del lote sigue. Antes fallaba a mitad con el disco lleno y media carpeta escrita. Es una comprobación aproximada: usa el tamaño que declara el archivo y no cuenta el temporal de «Reemplazar». Si no se puede medir el espacio, se extrae sin comprobar.
- Aviso de espacio en la pantalla de revisión: si el lote no cabe en el destino, la barra inferior lo dice con las cifras («hacen falta 59 MB y hay 977 KB libres») y, al extraer, pide confirmar. Si cabe, no muestra nada. Se vuelve a medir al cambiar el destino.

### Cambiado
- Nuevo diseño de la barra lateral: secciones agrupadas en «Trabajo» y «Soporte», la sección actual se marca con una barra de color, los atajos (`Ctrl 1`…`Ctrl 4`) y los contadores se ven en cada botón, y el pie recuerda la paleta de comandos (`Ctrl K`).
- La versión que se muestra en la barra lateral ya es la real de la aplicación (antes decía «0.1» siempre).

### Corregido
- Con la barra lateral plegada, la etiqueta de «Soporte» podía tapar el último botón e impedir pulsarlo.

### Interno
- «Abrir carpeta» usa `tauri-plugin-opener` en vez de lanzar el explorador a mano, y sin dar permisos nuevos a la interfaz. La ruta se valida antes en Rust: solo carpetas absolutas, locales y existentes, canonizadas; se rechazan las rutas de red (`\\servidor\recurso`) y las direcciones (`https://…`) con un mensaje claro.
- Una sola lista de secciones (`src/sections.ts`) alimenta la barra lateral, los atajos y la paleta de comandos, para que no se desalineen.
- Pruebas de componente de la barra lateral (`jsdom` y Testing Library, como dependencias de desarrollo) y una que comprueba que la versión coincide en `package.json`, `tauri.conf.json` y `Cargo.toml`.

## [0.1.1] - 2026-12-11

### Corregido
- El logo de la barra lateral no se veía en el instalador de la 0.1.0: la imagen estaba excluida del repositorio por error.

### Interno
- Pruebas que comprueban que los archivos que la aplicación necesita (recursos públicos e iconos del instalador) existen y están versionados, para que un fallo así se detecte en el CI.
- Las notas de cada release se generan desde este archivo, con la tabla de descarga, la suma SHA-256 y los requisitos. El flujo falla antes de compilar si falta la sección de la versión.
- Todas las ramas de integración (`master`, `dev`, `release/*`) están protegidas: solo cambian por Pull Request con el CI en verde.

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

### Seguridad
- Protección contra bombas de compresión en `.zip`, `.7z` y `.rar`: se corta la extracción si el archivo declara o escribe
  más de 100 GiB o más de un millón de entradas. En `.zip` además se vigila la proporción de compresión (más de 1 GiB con
  una relación superior a 1500:1, imposible en un archivo normal). Los límites se comprueban sobre lo declarado y sobre
  lo realmente escrito.
- «Abrir carpeta» solo abre carpetas (antes podía lanzar cualquier archivo) y el reporte solo se guarda como `.csv`.
- Los reportes CSV neutralizan las celdas que Excel interpretaría como fórmulas (`=`, `+`, `-`, `@`).
- Política de contenido más estricta: `object-src`, `base-uri` y `form-action` en `none`.

### Corregido
- Un fallo interno durante un lote ya no deja la aplicación bloqueada con «Ya hay una extracción en curso».
- Un archivo de datos dañado (historial, perfiles, ajustes) ya no se sobrescribe: se conserva una copia
  `*.corrupt-<fecha>.json` y la aplicación avisa. Los errores de lectura y de guardado ahora se muestran.
- Los datos se guardan de forma atómica. La migración desde versiones anteriores ya no puede dejar un archivo truncado,
  se hace una sola vez (no resucita datos descartados) y avisa si falla.
- Una contraseña incorrecta en un `.zip` con ZipCrypto se detecta antes de escribir, y en `.7z` los errores de lectura
  ya no se presentan como «contraseña incorrecta».
- Si una extracción falla o se cancela a mitad de un archivo, se borra el archivo a medias (antes quedaba truncado y un
  reintento lo tomaba por válido o creaba un duplicado numerado). En `.rar` ya no queda un archivo vacío reservado.
- Con la política «Reemplazar», el archivo existente solo se sustituye cuando la copia termina bien; antes se truncaba al
  empezar y un fallo lo perdía.
- Los enlaces simbólicos de un `.rar` se omiten y se cuentan como omitidos.
- Los totales de bytes de la vista previa ya no pueden desbordarse con tamaños falsos.
- Las contraseñas con acentos o `ñ` no abrían los `.rar` (UnRAR espera la página de códigos de Windows, no UTF-8).
- La carpeta de destino de un `.7z` o `.rar` mostraba la extensión en el nombre.

[Sin publicar]: https://github.com/UBF21/Vali-File-Decompressor/compare/v0.2.0...dev
[0.2.0]: https://github.com/UBF21/Vali-File-Decompressor/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/UBF21/Vali-File-Decompressor/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/UBF21/Vali-File-Decompressor/releases/tag/v0.1.0
