# Política de seguridad

## Versiones con soporte

Solo se corrige la última versión publicada.

| Versión | Soporte |
| --- | --- |
| 0.1.x | Sí |

## Cómo reportar una vulnerabilidad

**No abras un issue público.** Usa el reporte privado de GitHub:
[Security → Report a vulnerability](../../security/advisories/new).

Incluye, si puedes: versión de la aplicación, formato del archivo involucrado, pasos para reproducirlo y el impacto
que observas (por ejemplo, escritura fuera de la carpeta de destino).

Se acusa recibo en unos días y se informa del avance hasta publicar la corrección. Cuando exista, la versión con el
arreglo se anuncia en el [CHANGELOG](CHANGELOG.md) y en las *releases*.

## Qué se considera en alcance

- Extracción fuera de la carpeta de destino (*zip-slip*) en `.zip`, `.7z` o `.rar`.
- Saltarse los límites contra bombas de compresión (100 GiB y un millón de entradas en los tres formatos; proporción
  1500:1 sobre 1 GiB en `.zip`).
- Escritura en disco con una contraseña incorrecta, o exposición de contraseñas.
- Borrado o sobrescritura no pedidos de los archivos originales.
- Cualquier salida de red: la aplicación debe funcionar sin conexión.

**Limitación conocida:** UnRAR extrae cada archivo de una sola vez, así que en `.rar` el tope de bytes escritos se aplica
al terminar cada archivo y no mientras se escribe; los tamaños declarados sí se validan antes de empezar.

Las vulnerabilidades de las bibliotecas de terceros se vigilan en cada CI con `cargo audit` y `pnpm audit`.
