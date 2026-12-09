# Firma del instalador de Windows

El build de Tauri **no firma** el instalador por sí solo: hace falta un certificado de firma de código. Para un
proyecto de código abierto, la vía gratuita es **SignPath Foundation**; el pipeline (`.github/workflows/release.yml`)
ya trae el paso de firma, que se activa con una variable del repositorio.

> Estado: el paso de firma está escrito pero **no se ha probado** hasta que SignPath apruebe el proyecto.

## 1. Solicitar la firma gratuita

1. Con el repositorio ya público y con la licencia MIT, solicita el alta en <https://signpath.org/foundation>.
2. Condiciones habituales del programa (revísalas en su sitio, pueden cambiar): proyecto de código abierto con licencia
   aprobada, sin software malicioso ni «potencialmente no deseado», compilado desde el código fuente público y
   **compilación hecha en CI** (aquí, GitHub Actions).
3. SignPath te crea una *organización* y un *proyecto*. Anota:
   - **Organization ID**
   - **Project slug** (p. ej. `Vali-File-Decompressor`)
   - **Signing policy slug** (p. ej. `release-signing`)
4. En SignPath, configura el **artifact** (el `.exe` del instalador NSIS) y conecta el proyecto con este repositorio de
   GitHub (*Trusted Build System*), tal como indica su guía.

## 2. Configurar el repositorio

En *Settings → Secrets and variables → Actions*:

| Tipo | Nombre | Valor |
| --- | --- | --- |
| Secret | `SIGNPATH_API_TOKEN` | Token de API de un usuario de CI en SignPath |
| Variable | `SIGNPATH_ORGANIZATION_ID` | Organization ID |
| Variable | `SIGNPATH_PROJECT_SLUG` | Project slug |
| Variable | `SIGNPATH_SIGNING_POLICY_SLUG` | Signing policy slug |

Con `SIGNPATH_ORGANIZATION_ID` definida, el flujo **Release** envía el instalador a firmar y publica la versión firmada.
Sin ella, publica el instalador sin firmar.

## 3. Alternativas

- **Azure Trusted Signing** (de pago, unos 10 USD al mes): requiere validar la identidad de una organización o persona.
- **Certificado OV/EV** de una autoridad (DigiCert, Sectigo, SSL.com): pago anual y, desde 2023, la clave debe vivir en un
  token físico o en un servicio en la nube.
- **Autofirmado**: solo sirve si la empresa distribuye el certificado a sus equipos por política de dominio.

Aun firmado, SmartScreen puede avisar unos días con un certificado nuevo: la reputación se acumula con las descargas.
