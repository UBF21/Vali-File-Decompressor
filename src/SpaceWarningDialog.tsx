import { formatBytes } from "./format";
import type { Shortfall } from "./freeSpace";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

interface Props {
  shortfall: Shortfall | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}

/** Pide confirmar antes de extraer un lote que, según lo declarado, no cabe en el destino. */
export function SpaceWarningDialog({ shortfall, open, onOpenChange, onConfirm }: Props) {
  return (
    <AlertDialog open={open && shortfall !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Puede que no haya espacio suficiente</AlertDialogTitle>
          <AlertDialogDescription>
            {shortfall && `El lote ocupa unos ${formatBytes(shortfall.needed)} descomprimido y el destino tiene ${formatBytes(shortfall.free)} libres. `}
            Los archivos que no quepan fallarán antes de escribir nada y el resto seguirá. Puedes liberar espacio o elegir otra carpeta.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Volver</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Extraer igualmente</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
