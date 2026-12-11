# Contribuir

Gracias por querer ayudar. Este documento resume cómo proponer cambios a Vali-File-Decompressor.

## Antes de empezar

- Revisa los [issues abiertos](../../issues) por si ya existe lo que quieres reportar o proponer.
- Para cambios grandes, abre primero un issue y comenta la idea.
- Al contribuir aceptas que tu aportación se publique bajo la licencia [MIT](LICENSE) del proyecto.

## Entorno de desarrollo

Requisitos y comandos están en el [README](README.md#desarrollo): Node.js 22 o superior, pnpm 12, Rust estable con
el toolchain MSVC y WebView2. El proyecto apunta a **Windows**.

```powershell
pnpm install
pnpm tauri dev
```

## Estándar de desarrollo

### Ramas

| Rama | Qué es | Quién la toca |
| --- | --- | --- |
| `master` | **Rama por defecto.** Código estable: cada commit es una versión publicada. | Solo recibe fusiones de `release/*` por Pull Request. Está protegida: no se commitea directo. |
| `dev` | Integración de lo que viene. Está protegida: no se commitea directo. | Se fusiona por Pull Request desde `feature/*` y `fix/*`. |
| `feature/<tema>`, `fix/<tema>` | Trabajo puntual. Salen de `dev` y vuelven a `dev`. | Cada persona en las suyas. |
| `release/vX.Y.Z` | Congela una versión: solo correcciones, sin funciones nuevas. Está protegida: no se commitea directo. | Se crea desde `dev`; sus correcciones entran por Pull Request; se fusiona en `master` y de vuelta en `dev`. |

- **Ninguna rama de integración recibe commits directos:** `master`, `dev` y `release/*` solo cambian por Pull Request. Solo `feature/*` y `fix/*` son libres, porque son el origen de los Pull Requests.
- **Protección** (se aplica también a administradores): exige Pull Request, los checks `security` y `windows` en verde y la rama al día, y prohíbe el *force push* y borrar la rama. En `master` se exige además `source-branch`, que falla si el Pull Request no viene de una rama `release/*` de este repositorio.
- Una corrección urgente sobre una versión publicada se hace en `release/vX.Y.Z` (con el `PATCH` siguiente) creada desde `master`; se fusiona en `master` por Pull Request, se etiqueta y se fusiona también en `dev`.

### Pull Requests

- Van hacia `dev` (o hacia `release/*` si es una corrección de esa versión), pequeños y con un propósito. Se fusionan con *squash and merge*; así `dev` queda con un commit por cambio.
- El **CI debe estar en verde** (`security` y `windows`) antes de fusionar; GitHub no deja fusionar sin él.
- Un PR sin pruebas para lo que cambia, o sin entrada en `CHANGELOG.md` cuando afecta al usuario, no se fusiona.
- `release/*` → `master` se fusiona con un *merge commit* (conserva el historial de la versión) y se etiqueta ese commit.

### Versiones y publicación

- [Versionado semántico](https://semver.org/lang/es/): `MAJOR.MINOR.PATCH`. La versión vive en `package.json`, `src-tauri/Cargo.toml` y `src-tauri/tauri.conf.json`, y deben coincidir con el tag.
- Se publica subiendo un tag `vX.Y.Z` sobre `master`. El flujo **Release** compila, prueba, firma si hay firma configurada y crea la *release* de GitHub con el instalador, `SHA256SUMS.txt` y el SBOM.
- **Las notas de la release salen de `CHANGELOG.md`**: antes de etiquetar, la sección de la versión debe llamarse `## [X.Y.Z] - AAAA-MM-DD` y no estar vacía. Si falta, el flujo Release falla antes de compilar. La tabla de descarga, la suma SHA-256 y los requisitos los añade el flujo (`.github/scripts/notas-release.ps1`).
- Orden: `release/vX.Y.Z` con el CI en verde → fusionar en `master` → tag → fusionar en `dev`.

### Calidad y seguridad

- Nada de secretos, claves ni datos personales en el repositorio (el CI ejecuta gitleaks).
- Los archivos comprimidos de prueba se generan en las pruebas; no se versionan archivos de terceros.
- Dependencias nuevas: justifícalas en el PR. `pnpm audit` y `cargo audit` deben seguir limpios.
- Si cambias `package.json`, ejecuta `pnpm install` y **commitea `pnpm-lock.yaml`** completo: el CI usa `--frozen-lockfile`.
- No se reformatea código ajeno en un PR de otra cosa.

## Antes de abrir el Pull Request

Estas comprobaciones son las mismas que ejecuta el CI; deben pasar en local:

```powershell
pnpm build                                                   # tipos y frontend
pnpm test                                                    # pruebas de la interfaz
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml              # motor
```

- Añade o ajusta pruebas para lo que cambias. Las pruebas con WinRAR real se omiten solas si no tienes `Rar.exe`.
- Anota los cambios visibles para el usuario en `CHANGELOG.md`, bajo `[Sin publicar]`.
- No incluyas archivos comprimidos reales de terceros ni datos personales en las pruebas.

## Mensajes de commit

Se usa el estilo de [Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/):
`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `ci:`, `chore:`. Un commit, un cambio lógico.

## Reportar errores

Usa la plantilla de [issue](../../issues/new/choose). Incluye la versión de la aplicación, la de Windows, el formato del
archivo (`.zip`, `.7z`, `.rar`) y los pasos para reproducirlo. Para vulnerabilidades **no abras un issue público**:
sigue [SECURITY.md](SECURITY.md).
