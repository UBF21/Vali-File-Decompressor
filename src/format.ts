export const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes;
  let i = -1;
  do {
    value /= 1024;
    i++;
  } while (value >= 1024 && i < units.length - 1);
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[i]}`;
};

export const formatDate = (iso: string): string =>
  new Intl.DateTimeFormat("es", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

/** CSV con `;` como separador, el que espera Excel en configuración regional en español. */
export const toCsv = (rows: string[][]): string =>
  rows
    .map((r) => r.map((c) => `"${neutralizeFormula(c).replace(/"/g, '""')}"`).join(";"))
    .join("\r\n");

/** Excel ejecuta como fórmula las celdas que empiezan por = + - @ (o tabulador/retorno): los nombres de los archivos
 *  vienen de terceros, así que se les antepone una comilla simple para que se lean como texto. */
const neutralizeFormula = (cell: string): string => (/^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell);

export const uid = (): string =>
  typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export const plural = (n: number, one: string, many: string): string =>
  `${n} ${n === 1 ? one : many}`;

/** Duración legible: «45 s», «3 min 20 s», «1 h 05 min». */
export const formatDuration = (ms: number): string => {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")} min`;
  if (m > 0) return `${m} min ${String(s).padStart(2, "0")} s`;
  return `${s} s`;
};

/** Tiempo restante a partir de lo transcurrido y la fracción hecha; null si aún es muy pronto para estimar. */
export const estimateRemaining = (elapsedMs: number, fraction: number): number | null => {
  if (fraction < 0.03 || elapsedMs < 1500) return null;
  return (elapsedMs * (1 - fraction)) / fraction;
};
