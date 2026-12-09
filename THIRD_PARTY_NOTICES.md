# Avisos de terceros

Vali-File-Decompressor es MIT (ver `LICENSE`). Usa componentes de terceros con sus propias licencias.

## UnRAR (lectura de archivos `.rar`)

El soporte de `.rar` usa la biblioteca oficial **UnRAR** de Alexander Roshal, a través de los crates `unrar` y
`unrar_sys`. El código de UnRAR **no es MIT**: tiene su propia licencia, que permite usarlo para **descomprimir**,
pero prohíbe usarlo para recrear el algoritmo de **compresión** de RAR. Esta aplicación solo extrae y nunca crea
archivos `.rar`. Si redistribuyes el programa, conserva este aviso y la licencia de UnRAR
(<https://www.rarlab.com/rar/unrarsrc-license.txt>, incluida en el código fuente del crate `unrar_sys`).

## Otros componentes

Las dependencias de Rust (`Cargo.lock`) y de JavaScript (`pnpm-lock.yaml`) conservan sus licencias; entre ellas:
Tauri (MIT/Apache-2.0), `zip` (MIT), `sevenz-rust2` (Apache-2.0), React (MIT), Radix UI (MIT), Tailwind CSS (MIT),
shadcn/ui (MIT), lucide (ISC), motion (MIT) y Sonner (MIT). La tipografía Inter se distribuye con licencia SIL OFL.

## Archivos de prueba

`src-tauri/tests/fixtures/rar-*.rar` provienen del repositorio de pruebas del crate `unrar` y se redistribuyen bajo su
licencia MIT (`src-tauri/tests/fixtures/LICENSE-unrar-fixtures.txt`).

WinRAR y RAR son marcas de win.rar GmbH. Este proyecto no está afiliado a win.rar GmbH.
