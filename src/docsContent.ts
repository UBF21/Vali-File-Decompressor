import { Archive, CircleHelp, Command, FileLock2, FolderInput, History, Lightbulb, PackageOpen, ShieldCheck, Tags } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface DocItem {
  title: string;
  text: string;
}

export interface DocTopic {
  id: string;
  title: string;
  icon: LucideIcon;
  /** Una frase que explica para qué sirve. */
  lead: string;
  /** Pasos en orden. */
  steps?: DocItem[];
  /** Puntos sueltos, sin orden. */
  points?: DocItem[];
  example?: { from: string; to: string; note: string };
  tip?: string;
  shortcuts?: [keys: string, action: string][];
}

export const SHORTCUTS: [string, string][] = [
  ["Ctrl + O", "Agregar archivos ZIP"],
  ["Ctrl + Enter", "Extraer el lote"],
  ["Ctrl + K", "Abrir la paleta de comandos"],
  ["Ctrl + B", "Plegar o expandir el menú lateral"],
  ["Ctrl + 1 / 2 / 3 / 4", "Nuevo lote, Historial, Perfiles, Ayuda"],
];

export const DOCS: DocTopic[] = [
  {
    id: "empezar",
    title: "Primeros pasos",
    icon: Lightbulb,
    lead: "Vali-File-Decompressor extrae muchos archivos ZIP de una vez y deja cada contenido en su carpeta, ordenado y sin mezclar nada.",
    steps: [
      { title: "Elige los zips", text: "Arrástralos a la ventana, haz clic en la zona grande o pulsa Ctrl + O. También puedes soltar una carpeta entera." },
      { title: "Revisa dónde quedará cada uno", text: "La lista muestra la carpeta final de cada zip antes de tocar un solo archivo." },
      { title: "Extrae", text: "Pulsa «Extraer». Verás el avance, el tiempo estimado y, al terminar, un resumen con acceso directo a la carpeta." },
    ],
    tip: "Si es tu primera vez, usa «Probar con un ejemplo» arriba: crea tres zips de práctica y te acompaña por todo el flujo.",
  },
  {
    id: "archivos",
    title: "Agregar zips",
    icon: FolderInput,
    lead: "Puedes sumar archivos todas las veces que quieras antes de extraer.",
    points: [
      { title: "Arrastrar y soltar", text: "Suelta zips o carpetas desde el Explorador sobre cualquier parte de la ventana." },
      { title: "Buscar archivos", text: "Abre el explorador para elegir varios archivos a la vez: ZIP, 7z (7-Zip) o RAR (WinRAR)." },
      { title: "Elegir una carpeta", text: "Se buscan los .zip, .7z y .rar que contiene, incluidas sus subcarpetas, y no se repite ninguno." },
      { title: "Quitar", text: "Cada fila tiene su botón para sacarla del lote; «Vaciar» limpia toda la lista." },
    ],
  },
  {
    id: "destino",
    title: "Destino y estructura",
    icon: Archive,
    lead: "Decides dónde se guarda todo y cómo se organiza dentro.",
    points: [
      { title: "Guardar en", text: "La carpeta de destino. Solo hace falta elegirla una vez: la app la recuerda." },
      { title: "Carpeta por zip", text: "Cada zip crea su propia carpeta. Es lo más ordenado y evita mezclar contenidos." },
      { title: "Todo junto", text: "El contenido de todos los zips va a una sola carpeta. Útil cuando son partes de un mismo conjunto." },
      { title: "Carpeta del lote", text: "Agrupa toda la extracción dentro de una carpeta nueva con la fecha (por ejemplo Lote_2026-12-07). Puedes ponerle tu propio nombre o desactivarla." },
    ],
  },
  {
    id: "etiquetas",
    title: "Etiquetas y perfiles",
    icon: Tags,
    lead: "Un perfil es un conjunto de reglas que clasifican cada zip en una carpeta según su nombre.",
    steps: [
      { title: "Crea un perfil", text: "En la sección Perfiles, pulsa «Nuevo perfil» y agrega reglas desde un ejemplo o desde cero." },
      { title: "Escribe la regla", text: "Indica qué parte del nombre buscar (una expresión regular) y en qué carpeta guardar." },
      { title: "Pruébala", text: "El probador de abajo muestra al instante dónde caería un nombre de archivo." },
      { title: "Úsalo en tu lote", text: "Elige el perfil en el panel de ajustes, bajo «Etiquetado»." },
    ],
    example: {
      from: "ACME_20261207.zip",
      to: "ACME / 2026-12",
      note: "Con la regla ^(?P<cliente>[^_]+)_(?P<anio>\\d{4})(?P<mes>\\d{2}) y la carpeta {cliente}/{anio}-{mes}.",
    },
    points: [
      { title: "Datos del nombre", text: "Los grupos con nombre, como (?P<cliente>…), se usan en la carpeta escribiendo {cliente}." },
      { title: "Marcadores listos", text: "{zip} es el nombre del archivo; {hoy}, {anio}, {mes} y {dia} salen de la fecha actual." },
      { title: "Primera coincidencia", text: "Se aplica la primera regla que encaje, de arriba abajo." },
      { title: "Carpeta de respaldo", text: "Lo que no encaja con ninguna regla va a la carpeta «Si ninguna regla coincide»." },
    ],
  },
  {
    id: "contrasenas",
    title: "Zips con contraseña",
    icon: FileLock2,
    lead: "Los archivos cifrados (ZIP, 7z y RAR) se detectan solos y piden su clave antes de extraer.",
    points: [
      { title: "Una por zip", text: "Cada zip cifrado tiene su campo de contraseña en la lista." },
      { title: "Contraseña común", text: "Si varios comparten clave, escríbela una vez y se aplica a todos los cifrados." },
      { title: "Clave incorrecta", text: "Ese zip queda marcado como «Incorrecta» y no se escribe nada. Corrígela y reintenta solo los pendientes." },
      { title: "Sin contraseña", text: "Si no la tienes, el zip se omite y el resto del lote sigue sin problema." },
    ],
  },
  {
    id: "seguridad",
    title: "Si el archivo ya existe",
    icon: ShieldCheck,
    lead: "Evita pisar trabajo anterior: tú decides qué pasa cuando un archivo ya está en el destino.",
    points: [
      { title: "Conservar ambos", text: "El archivo nuevo recibe (1) en el nombre y el existente no se toca. Es lo más seguro." },
      { title: "Omitir el nuevo", text: "Deja intacto lo que ya está y no extrae el repetido." },
      { title: "Reemplazar", text: "Sobrescribe el archivo existente con el nuevo." },
      { title: "Mover los zips", text: "Al terminar, los zips extraídos con éxito pasan a la carpeta «procesados». Nunca se borra ningún archivo." },
    ],
    tip: "Las rutas peligrosas dentro de un zip (las que intentan escribir fuera del destino) se bloquean automáticamente.",
  },
  {
    id: "extraer",
    title: "Extraer y reintentar",
    icon: PackageOpen,
    lead: "Mientras se extrae ves el porcentaje, el tiempo estimado y qué zip está en curso.",
    points: [
      { title: "Cancelar", text: "Detiene el lote al momento. Lo ya extraído se conserva y lo pendiente queda como cancelado." },
      { title: "Zips con problemas", text: "Uno dañado o sin contraseña no detiene a los demás: queda marcado con su motivo." },
      { title: "Reintentar", text: "Al terminar, «Reintentar» procesa solo los zips pendientes, por ejemplo tras escribir una contraseña." },
      { title: "Nuevo lote", text: "Limpia la lista para empezar de cero." },
    ],
  },
  {
    id: "historial",
    title: "Historial y reportes",
    icon: History,
    lead: "Cada lote queda registrado para saber dónde está cada cosa.",
    points: [
      { title: "Abrir carpeta", text: "Abre en el Explorador la carpeta donde quedó el lote." },
      { title: "Exportar CSV", text: "Guarda un reporte con cada zip, su carpeta, su estado y cuántos archivos salieron. Se abre bien en Excel." },
      { title: "Borrar historial", text: "Solo elimina el registro; los archivos ya extraídos no se tocan." },
    ],
  },
  {
    id: "atajos",
    title: "Atajos de teclado",
    icon: Command,
    lead: "Lo más usado, sin quitar las manos del teclado.",
    shortcuts: SHORTCUTS,
  },
  {
    id: "preguntas",
    title: "Preguntas frecuentes",
    icon: CircleHelp,
    lead: "Respuestas rápidas a lo que más se pregunta.",
    points: [
      { title: "¿Se borra algo de mis archivos?", text: "No. Los zips originales solo se mueven a «procesados» si tú lo activas, y nada se elimina." },
      { title: "¿Dónde se guardan mis datos?", text: "Ajustes, perfiles e historial se guardan en tu equipo, en la carpeta de datos de la aplicación. No se envía nada a internet." },
      { title: "¿Qué formatos soporta?", text: "ZIP, 7z (7-Zip) y RAR (WinRAR), con o sin contraseña, y se pueden mezclar en un mismo lote. Si el archivo cifra también los nombres de su contenido, verás «contenido oculto» hasta escribir la clave. Otros formatos (por ejemplo .tar o .gz) aún no." },
      { title: "¿Qué pasa si un zip está dañado?", text: "Se marca con error y se sigue con los demás. El motivo aparece en la lista y en el reporte." },
      { title: "¿Puedo repetir un lote?", text: "Sí. Con «Conservar ambos» nada se pisa; los archivos repetidos reciben (1)." },
    ],
  },
];

/** Atajo para localizar un tema por su id. */
export const topicById = (id: string): DocTopic | undefined => DOCS.find((t) => t.id === id);

/** Temas cuyo título o contenido contiene el texto buscado (sin distinguir mayúsculas ni acentos). */
export function searchTopics(query: string): DocTopic[] {
  const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const q = norm(query.trim());
  if (!q) return DOCS;
  return DOCS.filter((t) => {
    const items = [...(t.steps ?? []), ...(t.points ?? [])].flatMap((i) => [i.title, i.text]);
    return norm([t.title, t.lead, t.tip ?? "", ...items].join(" ")).includes(q);
  });
}
