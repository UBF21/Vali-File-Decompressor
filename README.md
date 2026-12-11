# Vali-File-Decompressor

[![CI](https://github.com/UBF21/Vali-File-Decompressor/actions/workflows/ci.yml/badge.svg)](https://github.com/UBF21/Vali-File-Decompressor/actions/workflows/ci.yml)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-blue.svg)](LICENSE)

Aplicación de escritorio para **Windows** que extrae muchos archivos comprimidos de una sola vez y los deja
**ordenados**: `.zip`, `.7z` (7-Zip) y `.rar` (WinRAR), con o sin contraseña.

Pensada para quien recibe decenas de archivos comprimidos (cierres mensuales, descargas de clientes, respaldos) y
necesita que cada uno termine en su carpeta correcta, sin hacerlo a mano y sin perder nada por el camino.

- Funciona **sin conexión**: no envía nada a internet.
- **Nunca borra tus archivos originales.** Si pides moverlos, van a una carpeta `procesados`.
- Código abierto bajo licencia MIT (ver [Licencia](#licencia)).

## Contenido

- [Qué hace](#qué-hace)
- [Instalación](#instalación)
- [Cómo se usa](#cómo-se-usa)
- [Formatos y contraseñas](#formatos-y-contraseñas)
- [Dónde guarda sus datos](#dónde-guarda-sus-datos)
- [Seguridad](#seguridad)
- [Limitaciones conocidas](#limitaciones-conocidas)
- [Desarrollo](#desarrollo)
- [Pruebas](#pruebas)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Ramas, versiones y lanzamientos](#ramas-versiones-y-lanzamientos)
- [Firma del instalador](#firma-del-instalador)
- [Contribuir y seguridad](#contribuir-y-seguridad)
- [Licencia](#licencia)

## Qué hace

| Función | Detalle |
| --- | --- |
| **Lotes** | Arrastra archivos o carpetas completas (se buscan `.zip`, `.7z` y `.rar` dentro, sin repetir). |
| **Clasificación por nombre** | Los *perfiles* tienen reglas con expresiones regulares: `ACME_20261207.zip` → `ACME/2026-12`. Sin regla, va a una carpeta de reserva. |
| **Vista previa** | Antes de extraer ves, por archivo, formato, cantidad de archivos, tamaño, carpeta destino y la regla aplicada. |
| **Contraseñas** | Se piden por archivo; los cifrados quedan marcados. Una clave incorrecta no escribe nada y se corrige con «Reintentar». |
| **Organización** | *Carpeta por archivo* o *Todo junto*; carpeta del lote con nombre propio; política de conflictos: conservar ambos, omitir o reemplazar. |
| **Originales a salvo** | Opción de mover los comprimidos a `procesados` al terminar (conserva la extensión y evita pisar nombres). |
| **Avance y cancelación** | Porcentaje, archivo actual y tiempo estimado; se puede cancelar un lote en curso. |
| **Historial y reporte** | Cada lote queda registrado, incluidos los archivos dañados con su motivo. Exporta un **CSV** por lote. |
| **Apariencia** | Modo claro/oscuro, paleta de comandos (`Ctrl+K`) y atajos `Ctrl+1…4`. Interfaz adaptable a ventanas estrechas. |

## Instalación

1. Abre la pestaña **[Releases](../../releases)** y descarga `Vali-File-Decompressor_<versión>_x64-setup.exe`.
2. Comprueba la integridad con el archivo `SHA256SUMS.txt` de la misma versión:
   ```powershell
   Get-FileHash .\Vali-File-Decompressor_0.1.1_x64-setup.exe -Algorithm SHA256
   ```
3. Ejecútalo. Se instala **solo para tu usuario**, sin permisos de administrador.

> **Windows SmartScreen.** Si el instalador de esa versión no está firmado, Windows mostrará «Windows protegió su
> equipo». Pulsa *Más información → Ejecutar de todas formas*. Ver [Firma del instalador](#firma-del-instalador).

Requisitos: Windows 10 u 11 de 64 bits con WebView2 (ya viene con Windows 11 y con Windows 10 actualizado).

## Cómo se usa

1. **Elige el destino** en el panel de ajustes (carpeta donde quedará todo).
2. **Agrega** archivos o una carpeta con el botón *Agregar* o arrastrándolos a la ventana.
3. Revisa la **vista previa** y escribe las contraseñas de los archivos cifrados.
4. Pulsa **Extraer**. Al terminar, abre la carpeta del lote o exporta el **Reporte** CSV.
5. En **Historial** ves todos los lotes anteriores; en **Perfiles**, las reglas de clasificación.

### Ejemplo de regla

| Campo | Valor |
| --- | --- |
| Patrón | `^(?P<cliente>[^_]+)_(?P<anio>\d{4})(?P<mes>\d{2})` |
| Carpeta | `{cliente}/{anio}-{mes}` |

`ACME_20261207.zip` se extrae en `<destino>/<lote>/ACME/2026-12/ACME_20261207/`. Las capturas con nombre se usan
como `{nombre}` en la carpeta. La pestaña **Ayuda** de la aplicación explica cada parte.

## Formatos y contraseñas

| Formato | Sin clave | Con clave | Nombres cifrados | Notas |
| --- | --- | --- | --- | --- |
| **ZIP** | Sí | AES-256, AES-128 y ZipCrypto | — | Las entradas dañadas se informan. |
| **7z** | Sí | AES-256 | Sí | Con nombres cifrados la lista dice «contenido oculto hasta tener la clave». |
| **RAR** (RAR4 y RAR5) | Sí | Sí | Sí | Solo lectura (extracción). |

- El formato se reconoce por la **firma interna** del archivo, no por la extensión: un `.7z` renombrado a `.zip` se
  abre igual.
- Los tres formatos se pueden mezclar en un mismo lote.
- Las rutas peligrosas dentro de un archivo (`..\..\`, rutas absolutas) se descartan y se cuentan como omitidas.

## Dónde guarda sus datos

En `%APPDATA%\vali.file.decompressor`:

| Archivo | Contenido |
| --- | --- |
| `settings.json` | Ajustes (destino, política de conflictos, perfil activo…). |
| `profiles.json` | Perfiles y reglas. |
| `history.json` | Historial de lotes (hasta 100). |

Las contraseñas **no se guardan**: viven solo en memoria durante el lote.

Al primer arranque, si existe la carpeta de datos de una versión anterior, su contenido se **copia** (no se mueve) a la
nueva.

## Seguridad

- Sin acceso a red: la política de contenido de la ventana solo permite el canal interno de la aplicación.
- Protección contra *zip-slip* en los tres formatos.
- Una contraseña incorrecta se detecta **antes** de escribir en disco.
- Límites contra bombas de compresión: se corta la extracción si un archivo comprimido supera los 100 GiB o el millón de
  entradas. En `.zip` también se corta con una proporción de compresión imposible en un archivo normal (más de 1 GiB con
  relación superior a 1500:1). Un archivo legítimo que supere los topes absolutos no se extraerá con esta versión.
- Los originales jamás se eliminan.

## Limitaciones conocidas

- **Windows primero.** Linux y macOS no están soportados todavía.
- En `.rar`, cancelar actúa **entre archivo y archivo**, no a mitad de un archivo muy grande. Por la misma razón, el tope
  de bytes se comprueba con lo declarado al empezar y con lo escrito al terminar cada archivo; un `.rar` con tamaños
  falsos podría escribir un archivo grande antes de cortarse.
- Una contraseña de `.rar` solo puede usar caracteres de la página de códigos de Windows del equipo (p. ej. Windows-1252);
  si no caben, la aplicación lo indica.
- Si todos los archivos de un lote están dañados, no hay nada que extraer y el lote no se registra.

## Desarrollo

Requisitos: **Node.js 22 o superior**, **pnpm 12**, **Rust estable** con el toolchain MSVC (Visual Studio Build Tools con
«Desarrollo para el escritorio con C++») y **WebView2**.

```powershell
pnpm install
pnpm tauri dev        # aplicación con recarga en caliente
pnpm build            # tipado + frontend
pnpm tauri build      # instalador NSIS en src-tauri/target/release/bundle/nsis
```

También hay una vista de navegador con datos de demostración: `pnpm dev` y abrir <http://localhost:1420>.

## Pruebas

```powershell
pnpm exec tsc --noEmit                         # tipos
pnpm test                                      # unitarias de la interfaz (Vitest)
cargo test --manifest-path src-tauri/Cargo.toml  # motor: unitarias + integración
pnpm e2e:ui                                    # interfaz real (requiere pnpm dev y el binario de depuración)
```

| Suite | Qué cubre |
| --- | --- |
| `src-tauri/tests/e2e.rs` | Motor completo con archivos ZIP reales. |
| `src-tauri/tests/cifrado.rs` | AES-256/128, ZipCrypto, claves erróneas. |
| `src-tauri/tests/formatos.rs` | 7z y RAR, mezclas, conflictos, dañados, rutas peligrosas. |
| `src-tauri/tests/rar_real.rs` | RAR creados al vuelo con **WinRAR real** (ver abajo). |
| `e2e/*.e2e.mjs` | La aplicación real (Tauri + WebView2) controlada con Playwright. |

**Pruebas con WinRAR real.** `rar_real.rs` genera RAR4 y RAR5 con `Rar.exe` (sólidos o no, con clave, con nombres
cifrados, de pocos bytes a decenas de MB), los extrae con el motor y compara byte a byte. Busca `Rar.exe` en `RAR_EXE`
o en `C:\Program Files\WinRAR`. RAR4 necesita un `Rar.exe` 6.x (WinRAR 7 ya no lo crea): variable `RAR4_EXE` o
`%LOCALAPPDATA%\rar624\Rar.exe`. Sin WinRAR, estas pruebas se omiten con un aviso y el resto sigue.

**e2e de interfaz.** Para probar contra un binario ya construido (por ejemplo el de producción):

```powershell
$env:E2E_EXE = "$PWD\src-tauri\target\release\Vali-File-Decompressor.exe"; pnpm e2e:ui
```

No lances dos archivos de e2e a la vez: comparten el puerto de depuración y los datos de la aplicación.

## Estructura del proyecto

```
src/                  Interfaz (React 19, TypeScript, Tailwind v4, shadcn/ui)
src-tauri/src/        Motor y comandos (Rust)
  extract.rs          Vista previa y extracción; reparto por formato
  formats.rs          Detección de formato y rutas seguras
  sevenz.rs, rar.rs   Soporte 7z y RAR
  batch.rs, models.rs Lotes, reglas y tipos compartidos
  legacy.rs           Copia de datos de versiones anteriores
src-tauri/tests/      Pruebas de integración y archivos de prueba
e2e/                  Pruebas de interfaz con la aplicación real
.github/workflows/    Integración continua y publicación
```

## Ramas, versiones y lanzamientos

| Rama | Para qué sirve |
| --- | --- |
| `master` | Código estable: cada commit equivale a una versión publicada. |
| `dev` | Desarrollo e integración. Aquí se juntan las funciones nuevas. |
| `feature/*`, `fix/*` | Trabajo puntual, salen de `dev` y vuelven a `dev`. |
| `release/vX.Y.Z` | Congela una versión: solo correcciones, sin funciones nuevas. |

**Cómo se publica una versión (`X.Y.Z`):**

1. Desde `dev`, crea `release/vX.Y.Z` y sube la versión en `package.json`, `src-tauri/Cargo.toml` y
   `src-tauri/tauri.conf.json`; anota los cambios en `CHANGELOG.md`.
2. Cuando esté lista, fusiona la rama en `master` y crea el **tag** `vX.Y.Z` sobre ese commit.
3. Fusiona también en `dev` para no perder las correcciones.
4. Al subir el tag, el flujo **Release** compila en Windows, ejecuta las pruebas, firma (si está configurado) y crea la
   *release* de GitHub con el instalador y `SHA256SUMS.txt`.

Los instaladores **no se guardan dentro del repositorio** (los binarios no van en Git): viven como *assets* de cada
release, asociados a su tag. Versionado semántico: `MAJOR.MINOR.PATCH`.

## Firma del instalador

Firmar el instalador (Authenticode) es lo que evita la advertencia de SmartScreen. El pipeline soporta firmar con
[SignPath Foundation](https://signpath.org/foundation), que ofrece firma gratuita a proyectos de código abierto. Los
pasos para activarla están en [`docs/FIRMA.md`](docs/FIRMA.md). Mientras no esté activada, las versiones se publican
sin firmar y llevan su suma SHA-256.

## Contribuir y seguridad

- Guía para colaborar: [CONTRIBUTING.md](CONTRIBUTING.md).
- Vulnerabilidades: repórtalas en privado según [SECURITY.md](SECURITY.md).
- Historial de versiones: [CHANGELOG.md](CHANGELOG.md).

## Licencia

[MIT](LICENSE) © 2026 UBF21. El soporte de `.rar` usa la biblioteca UnRAR, con licencia propia que permite extraer pero
no recrear el algoritmo de compresión: ver [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
