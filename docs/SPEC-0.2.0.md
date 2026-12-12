# Especificación de la versión 0.2.0

**Estado:** borrador. El alcance confirmado está marcado como tal; el resto son candidatos por decidir.
Este documento se actualiza por Pull Request y se cierra al publicar la versión (las novedades finales van al `CHANGELOG.md`).

## Alcance confirmado

### 1. Nuevo diseño de la barra lateral

La barra lateral se migra al diseño más pulido de **Vali-PDF-Batcher** (proyecto hermano, fuera de este repositorio).
Se conservan la marca propia (`public/app-icon.png`), el color primario azul de este proyecto y los atajos actuales
(`Ctrl 1` a `Ctrl 4`, en el orden de `src/navigation.ts`).

Qué cambia respecto a `src/Sidebar.tsx`:

| Aspecto | Hoy | 0.2.0 |
| --- | --- | --- |
| Estructura | Una sola lista de cuatro secciones. | Dos grupos con etiqueta: **Trabajo** (Nuevo lote, Historial, Perfiles) y **Soporte** (Ayuda). El orden coincide con el de los atajos, que no cambian. |
| Sección activa | Anillo alrededor del botón. | Fondo suave del color primario y una barra vertical de 3 px a la izquierda. |
| Atajos | Solo en el tooltip. | Visibles en cada botón (`Ctrl 1`…), ocultos en modo icono. |
| Contadores | Insignia flotante aparte del botón. | Insignia integrada en el botón, con `aria-label`; solo aparece si hay elementos. |
| Accesibilidad | Sin semántica de navegación. | `<nav aria-label="Secciones">` y `aria-current="page"` en la sección activa. |
| Pie | Tema y texto «Versión 0.1» escrito a mano (ya desfasado con la 0.1.1). | Tema, estado («Extrayendo…») y recordatorio de la paleta de comandos (`Ctrl K`). La **versión se lee de `package.json`**: es una mejora propia de este proyecto, Vali-PDF-Batcher también la escribe a mano. |
| Animación de estado | El punto usa `animate-live` sin `motion-reduce` propio (el CSS global ya reduce las animaciones). | `animate-pulse motion-reduce:animate-none`, explícito en el componente. |

Adaptaciones respecto a Vali-PDF-Batcher:

- Allí «Trabajo» agrupa Lotes, Perfiles e Historial y «Soporte» agrupa Ajustes y Ayuda. Este proyecto no tiene sección de
  Ajustes y conserva el orden de sus atajos, por eso «Trabajo» es Nuevo lote, Historial y Perfiles, y «Soporte» solo Ayuda.
- Se conserva el `SidebarRail` actual (colapsar la barra arrastrando su borde), que Vali-PDF-Batcher no tiene.

Detalles de implementación:

- `src/components/ui/sidebar.tsx` solo necesita un ajuste menor en la etiqueta de grupo cuando la barra está colapsada
  (`pointer-events-none`); el resto del componente ya coincide con el del otro proyecto.
- Los atajos se muestran con el componente `Kbd` (`src/components/ui/kbd.tsx`), que ya existe en el proyecto.
- **Parte del cambio, no el estado actual:** hoy `src/Sidebar.tsx` y `src/navigation.ts` repiten por separado el orden de
  las secciones. Los textos y el orden pasan a salir de una sola lista, compartida con la paleta de comandos, para que no
  se desalineen.

**Criterios de aceptación**

- Funciona expandida, colapsada a iconos y en ventana angosta (el panel se cierra al elegir una sección).
- Tema claro y oscuro, con contraste suficiente en la sección activa.
- Navegable con teclado y con lector de pantalla (sección activa anunciada).
- Pruebas de componente para la barra (secciones, activa, contadores, colapsada, cierre en ventana angosta) y de que
  los atajos siguen el orden mostrado.
- La versión mostrada coincide con la de `package.json`.
- Entrada en el `CHANGELOG.md` bajo `[Sin publicar]` (es un cambio visible para el usuario).
- Sin cambios de comportamiento en la navegación ni en los atajos existentes.

## Candidatos por decidir

Robustez (límites conocidos; hoy solo el de `.rar` figura en el README, el resto se documenta al corregirlo):

- Comprobar el **espacio libre en disco** antes de extraer y avisar en vez de fallar a mitad.
- **Cancelar a mitad de un archivo grande en `.rar`**, hoy solo se cancela entre archivos.
- Que un fallo interno inesperado marque solo el archivo afectado y no todo el lote.
- Distinguir mejor «contraseña incorrecta» de «archivo dañado» en `.zip` con ZipCrypto.

Funciones nuevas:

- **Menú contextual de Windows** («Extraer con Vali-File-Decompressor») y «Abrir con». Requiere tocar el instalador;
  hay que medir el coste antes de comprometerse.
- Probar una **lista de contraseñas** guardadas antes de pedirla.
- Formatos de solo lectura adicionales (`.tar`, `.gz`, `.tar.gz`).

Calidad y distribución:

- Ejecutar las pruebas de interfaz real (`e2e`) en el CI.
- Renombrar los restos internos del nombre anterior (`descompresor_zip_lib`).
- Solicitar la **firma gratuita del instalador** (SignPath Foundation, ver [`FIRMA.md`](FIRMA.md)). Es previa a las
  actualizaciones automáticas, que quedarían para la 0.3.0.

## Fuera de alcance

- Actualizaciones automáticas (0.3.0, necesita instalador firmado).
- Otros sistemas operativos: el proyecto es solo para Windows.

## Publicación

Sigue el estándar de [`CONTRIBUTING.md`](../CONTRIBUTING.md): rama `release/v0.2.0` creada desde `dev`, sección
`## [0.2.0]` en el `CHANGELOG.md` (de ahí salen las notas de la release; debe llevar fecha y no estar vacía), Pull Request a `master`, tag `v0.2.0` y
fusión de vuelta en `dev`.
