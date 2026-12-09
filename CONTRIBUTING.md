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

## Flujo de ramas

1. Parte de `dev` y crea una rama `feature/<tema>` o `fix/<tema>`.
2. Abre el Pull Request hacia `dev`. `master` solo recibe versiones publicadas.
3. Las versiones se congelan en `release/vX.Y.Z` (ver [Ramas, versiones y lanzamientos](README.md#ramas-versiones-y-lanzamientos)).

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
