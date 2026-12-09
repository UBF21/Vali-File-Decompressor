import { useEffect, useState } from "react";
import { SettingsPanel } from "./SettingsPanel";
import { SettingsSkeleton } from "./ViewSkeleton";
import { ScrollArea } from "@/components/ui/scroll-area";

type PanelProps = React.ComponentProps<typeof SettingsPanel>;

/** Lo que tarda el panel en «ocupar su espacio» antes de mostrar los controles reales. */
const SETTLE_MS = 320;

/** Panel lateral de ajustes: entra con su esqueleto y luego revela los controles (la barra de desplazamiento solo aparece con ellos). */
export function SettingsPane(props: PanelProps) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), SETTLE_MS);
    return () => clearTimeout(t);
  }, []);

  // El esqueleto va fuera del ScrollArea y recortado: mientras carga no debe aparecer ninguna barra.
  if (!ready) {
    return (
      <div className="h-full animate-panel-in overflow-clip bg-surface-2 p-5">
        <SettingsSkeleton />
      </div>
    );
  }
  return (
    <ScrollArea className="h-full bg-surface-2">
      <div className="p-5">
        <SettingsPanel {...props} />
      </div>
    </ScrollArea>
  );
}
