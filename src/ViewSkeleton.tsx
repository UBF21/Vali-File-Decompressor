import type { View } from "./sections";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Cada bloque se enciende con un pequeño retraso para que la carga se sienta como una ola, no un parpadeo. */
const wave = (i: number): React.CSSProperties => ({ animationDelay: `${i * 90}ms` });

function HeaderSkeleton({ action }: { action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 px-8 pt-6 pb-5 max-[900px]:px-5">
      <div className="flex items-center gap-3">
        <Skeleton className="size-8 rounded-lg" />
        <div className="space-y-2">
          <Skeleton className="h-6 w-48" style={wave(1)} />
          <Skeleton className="h-4 w-72 max-w-full max-[700px]:hidden" style={wave(2)} />
        </div>
      </div>
      {action}
    </div>
  );
}

function RowSkeleton({ i }: { i: number }) {
  return (
    <div className="flex items-center gap-4 border-b px-6 py-3.5 last:border-b-0">
      <Skeleton className="size-10 shrink-0 rounded-lg" style={wave(i)} />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-4 w-44 max-w-full" style={wave(i)} />
        <Skeleton className="h-3 w-28" style={wave(i + 1)} />
      </div>
      <Skeleton className="h-4 w-56 max-[1100px]:hidden" style={wave(i)} />
      <Skeleton className="h-7 w-32 rounded-full" style={wave(i + 1)} />
    </div>
  );
}

function CardListSkeleton({ count }: { count: number }) {
  return (
    <div className="flex flex-col gap-1 border-r bg-surface-2 p-3 max-[900px]:hidden">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-xl p-3">
          <Skeleton className="size-10 shrink-0 rounded-lg" style={wave(i)} />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-3/4" style={wave(i)} />
            <Skeleton className="h-3 w-1/2" style={wave(i + 1)} />
          </div>
        </div>
      ))}
    </div>
  );
}

function BatchFilesSkeleton() {
  return (
    <div className="flex min-h-0 flex-col gap-4 overflow-hidden p-6 max-[900px]:p-4">
      <div className="grid grid-cols-5 gap-3 max-[900px]:grid-cols-2 [@media(max-height:700px)]:hidden">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-[72px] rounded-xl" style={wave(i)} />
        ))}
      </div>
      <div className="flex items-center gap-3">
        <Skeleton className="h-9 w-56 rounded-lg" />
        <Skeleton className="ml-auto h-8 w-40 rounded-lg" style={wave(2)} />
        <Skeleton className="h-8 w-24 rounded-lg" style={wave(3)} />
      </div>
      <div className="-mx-6 overflow-hidden border-y">
        {Array.from({ length: 4 }, (_, i) => (
          <RowSkeleton key={i} i={i} />
        ))}
      </div>
    </div>
  );
}

/** Mismas tres secciones que SettingsPanel: carpeta del lote, etiquetado y «Al extraer». */
export function SettingsSkeleton({ className }: { className?: string }) {
  return (
    <div role="status" aria-busy="true" aria-label="Cargando ajustes" className={cn("space-y-6", className)}>
      <div className="space-y-2">
        <Skeleton className="h-3 w-28" />
        <div className="space-y-px overflow-hidden rounded-xl border">
          <Skeleton className="h-13 rounded-none" style={wave(1)} />
          <Skeleton className="h-14 rounded-none" style={wave(2)} />
        </div>
      </div>
      <div className="space-y-2">
        <Skeleton className="h-3 w-20" style={wave(2)} />
        <Skeleton className="h-14 rounded-xl" style={wave(3)} />
        <Skeleton className="h-4 w-24" style={wave(4)} />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-3 w-24" style={wave(4)} />
        <Skeleton className="h-14 rounded-xl" style={wave(5)} />
        <Skeleton className="h-13 rounded-xl" style={wave(6)} />
      </div>
    </div>
  );
}

function BatchSettingsSkeleton() {
  return <SettingsSkeleton className="border-l bg-surface-2 p-5 max-[900px]:hidden" />;
}

function BatchSkeleton() {
  return (
    <>
      <HeaderSkeleton action={<Skeleton className="h-11 w-72 rounded-full max-[900px]:hidden" />} />
      <div className="flex items-center gap-3 border-t px-8 py-3 max-[900px]:px-4">
        <Skeleton className="h-12 flex-1 rounded-xl" />
        <Skeleton className="h-12 w-60 rounded-xl max-[1100px]:w-24" style={wave(1)} />
        <Skeleton className="size-12 rounded-xl" style={wave(2)} />
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_300px] border-t max-[900px]:grid-cols-1">
        <BatchFilesSkeleton />
        <BatchSettingsSkeleton />
      </div>
      <div className="flex items-center justify-between border-t px-6 py-4">
        <Skeleton className="h-4 w-52" />
        <Skeleton className="h-11 w-40 rounded-lg" style={wave(2)} />
      </div>
    </>
  );
}

function HistoryDetailSkeleton() {
  return (
    <div className="flex flex-col gap-5 p-6 max-[900px]:p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-3 w-80 max-w-full" style={wave(1)} />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-32 rounded-lg" />
          <Skeleton className="h-9 w-32 rounded-lg" style={wave(1)} />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3 max-[700px]:grid-cols-1">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[74px] rounded-xl" style={wave(i)} />
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border">
        {Array.from({ length: 4 }, (_, i) => (
          <RowSkeleton key={i} i={i} />
        ))}
      </div>
    </div>
  );
}

function HistorySkeleton() {
  return (
    <>
      <HeaderSkeleton action={<Skeleton className="h-9 w-36 rounded-lg" />} />
      <div className="grid min-h-0 flex-1 grid-cols-[300px_minmax(0,1fr)] border-t max-[900px]:grid-cols-1">
        <CardListSkeleton count={6} />
        <HistoryDetailSkeleton />
      </div>
    </>
  );
}

function ProfileFieldsSkeleton() {
  return (
    <>
      <div className="grid grid-cols-2 gap-4 rounded-xl border p-4 max-[1000px]:grid-cols-1">
        {[0, 1].map((i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-4 w-32" style={wave(i)} />
            <Skeleton className="h-9" style={wave(i + 1)} />
          </div>
        ))}
      </div>
      <div className="space-y-2">
        <Skeleton className="h-5 w-20" />
        <Skeleton className="h-4 w-3/4" style={wave(1)} />
      </div>
    </>
  );
}

function ProfileEditorSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-6 max-[900px]:p-4">
      <ProfileFieldsSkeleton />
      <div className="overflow-hidden rounded-xl border">
        <Skeleton className="h-11 rounded-none" />
        <div className="grid grid-cols-2 gap-4 p-4 max-[1000px]:grid-cols-1">
          <Skeleton className="h-16" style={wave(1)} />
          <Skeleton className="h-16" style={wave(2)} />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 max-[1100px]:grid-cols-1">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-16 rounded-xl" style={wave(i)} />
        ))}
      </div>
      <Skeleton className="h-32 rounded-xl" style={wave(3)} />
    </div>
  );
}

function ProfilesSkeleton() {
  return (
    <>
      <HeaderSkeleton action={<Skeleton className="h-10 w-36 rounded-lg" />} />
      <div className="grid min-h-0 flex-1 grid-cols-[300px_minmax(0,1fr)] border-t max-[900px]:grid-cols-1">
        <CardListSkeleton count={4} />
        <ProfileEditorSkeleton />
      </div>
    </>
  );
}

function DocsSkeleton() {
  return (
    <>
      <HeaderSkeleton action={<Skeleton className="h-10 w-72 rounded-lg max-[900px]:hidden" />} />
      <div className="grid min-h-0 flex-1 grid-cols-[280px_minmax(0,1fr)] border-t max-[900px]:grid-cols-1">
        <div className="flex flex-col gap-2 border-r bg-surface-2 p-3 max-[900px]:hidden">
          <Skeleton className="mb-1 h-9 rounded-lg" />
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="h-11 rounded-xl" style={wave(i)} />
          ))}
        </div>
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6 max-[900px]:p-4">
          <div className="flex items-start gap-4">
            <Skeleton className="size-12 rounded-xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-6 w-56" style={wave(1)} />
              <Skeleton className="h-4 w-full" style={wave(2)} />
            </div>
          </div>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 rounded-xl" style={wave(i + 2)} />
          ))}
        </div>
      </div>
    </>
  );
}

const SKELETONS: Record<View, () => React.JSX.Element> = {
  batch: BatchSkeleton,
  history: HistorySkeleton,
  profiles: ProfilesSkeleton,
  docs: DocsSkeleton,
};

/** Esqueleto con la misma estructura que la vista que se está cargando. */
export function ViewSkeleton({ view, className }: { view: View; className?: string }) {
  const Layout = SKELETONS[view];
  return (
    <div role="status" aria-busy="true" aria-label="Cargando" className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <Layout />
    </div>
  );
}
