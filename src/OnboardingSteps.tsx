import { ArrowRight, FileArchive, FolderOpen, FolderTree, ListChecks, PackageOpen, ShieldCheck, Tags } from "lucide-react";
import { stagger } from "./HistoryStats";
import { Button } from "@/components/ui/button";

export interface StepProps {
  destination: string;
  onPickDestination: () => void;
  onFinish: (tryExample: boolean) => void;
}

function Chip({ children, tone }: { children: React.ReactNode; tone?: "primary" }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-lg border bg-card px-2.5 py-1.5 font-mono text-xs shadow-xs ${tone === "primary" ? "text-primary" : ""}`}>{children}</span>
  );
}

/** Antes → después: zips sueltos que terminan en carpetas ordenadas. */
function Illustration() {
  return (
    <div className="flex items-center justify-center gap-4 rounded-xl border bg-surface-2 p-5 max-[560px]:flex-col">
      <div className="flex flex-col gap-2">
        {["ACME_20261207.zip", "GLOBEX_20261201.zip", "factura_diciembre.zip"].map((n, i) => (
          <span key={n} style={stagger(i)} className="animate-rise">
            <Chip>
              <FileArchive className="size-3.5 text-muted-foreground" /> {n}
            </Chip>
          </span>
        ))}
      </div>
      <ArrowRight className="size-5 shrink-0 text-primary max-[560px]:rotate-90" aria-hidden />
      <div className="flex flex-col gap-2">
        {["ACME / 2026-12", "GLOBEX / 2026-12", "Facturas"].map((n, i) => (
          <span key={n} style={stagger(i + 3)} className="animate-rise">
            <Chip tone="primary">
              <FolderTree className="size-3.5" /> {n}
            </Chip>
          </span>
        ))}
      </div>
    </div>
  );
}

const BENEFITS = [
  { icon: Tags, title: "Se ordena solo", text: "Clasifica cada zip por cliente, fecha o tipo según su nombre." },
  { icon: PackageOpen, title: "Muchos a la vez", text: "Extrae decenas de zips, con avance y tiempo estimado." },
  { icon: ShieldCheck, title: "Nada se borra", text: "Tus zips originales no se eliminan; solo se mueven si tú quieres." },
];

export function WelcomeStep() {
  return (
    <div className="flex flex-col gap-5">
      <Illustration />
      <ul className="grid grid-cols-3 gap-3 max-[640px]:grid-cols-1">
        {BENEFITS.map(({ icon: Icon, title, text }, i) => (
          <li key={title} style={stagger(i + 6)} className="animate-rise rounded-xl border bg-card p-3">
            <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary">
              <Icon className="size-4" />
            </span>
            <div className="mt-2 font-medium">{title}</div>
            <p className="text-xs text-pretty text-muted-foreground">{text}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

const FLOW = [
  { icon: FileArchive, title: "Elige", text: "Arrastra tus zips o una carpeta entera a la ventana, o haz clic para buscarlos." },
  { icon: ListChecks, title: "Revisa", text: "Antes de extraer ves la carpeta donde quedará cada zip y cuáles piden contraseña." },
  { icon: PackageOpen, title: "Extrae", text: "Pulsa Extraer. Verás el avance y, al final, un resumen con la carpeta lista para abrir." },
];

export function FlowStep() {
  return (
    <ol className="flex flex-col gap-3">
      {FLOW.map(({ icon: Icon, title, text }, i) => (
        <li key={title} style={stagger(i)} className="flex animate-rise items-start gap-4 rounded-xl border bg-card p-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Icon className="size-5" />
          </span>
          <div>
            <div className="font-medium">
              <span className="mr-2 text-primary tabular-nums">{i + 1}.</span>
              {title}
            </div>
            <p className="text-sm text-pretty text-muted-foreground">{text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function StartStep({ destination, onPickDestination, onFinish }: StepProps) {
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl border bg-card p-4">
        <div className="text-sm font-medium">¿Dónde guardamos lo extraído?</div>
        <p className="text-xs text-muted-foreground">Puedes cambiarlo cuando quieras desde la barra «Guardar en».</p>
        <div className="mt-3 flex items-center gap-3">
          <Button variant="outline" onClick={onPickDestination}>
            <FolderOpen /> {destination ? "Cambiar carpeta" : "Elegir carpeta"}
          </Button>
          <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground" title={destination}>
            {destination || "Aún sin elegir"}
          </span>
        </div>
      </div>
      <div className="rounded-xl border border-dashed bg-surface-2 p-4">
        <div className="text-sm font-medium">Aprende haciéndolo</div>
        <p className="text-xs text-pretty text-muted-foreground">Creamos tres zips de práctica, uno con contraseña, y los cargamos por ti. No toca tus archivos reales.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => onFinish(true)}>Probar con un ejemplo</Button>
          <Button variant="outline" onClick={() => onFinish(false)}>
            Empezar sin ejemplo
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">La sección «Ayuda» del menú explica cada función cuando la necesites.</p>
    </div>
  );
}
