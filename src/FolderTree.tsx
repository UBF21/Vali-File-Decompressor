import { ChevronRight, Folder, FolderOpen } from "lucide-react";
import { plural } from "./format";
import type { TreeNode } from "./tree";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

const rowClass = "flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left transition-colors hover:bg-surface-2";

function Count({ files }: { files: number }) {
  return <span className="ml-auto pl-3 text-xs whitespace-nowrap text-muted-foreground tabular-nums">{plural(files, "archivo", "archivos")}</span>;
}

function Branch({ node, order }: { node: TreeNode; order: number }) {
  const style = { animationDelay: `${Math.min(order, 14) * 22}ms` };
  if (node.children.length === 0) {
    return (
      <li className="animate-rise" style={style}>
        <div className={cn(rowClass, "pl-7")}>
          <FolderOpen className="size-[18px] shrink-0 text-primary" />
          <span className="truncate font-medium" title={node.name}>{node.name}</span>
          <Count files={node.files} />
        </div>
      </li>
    );
  }
  return (
    <Collapsible asChild defaultOpen>
      <li className="animate-rise" style={style}>
        <CollapsibleTrigger className={cn(rowClass, "group")}>
          <ChevronRight className="size-4 shrink-0 text-faint transition-transform group-data-[state=open]:rotate-90" />
          <Folder className="size-[18px] shrink-0 text-faint" />
          <span className="truncate font-medium" title={node.name}>{node.name}</span>
          <Count files={node.files} />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <ul className="ml-[18px] border-l pl-3">
            {node.children.map((child, i) => (
              <Branch key={child.name} node={child} order={order + i + 1} />
            ))}
          </ul>
        </CollapsibleContent>
      </li>
    </Collapsible>
  );
}

/** Vista previa de la estructura de carpetas que quedará al terminar. */
export function FolderTree({ root, destination }: { root: TreeNode; destination: string }) {
  return (
    <div className="px-6 pt-4 pb-6 max-[900px]:px-4">
      <p className="truncate px-2 pb-3 text-xs text-muted-foreground" title={destination}>
        {destination ? `Dentro de ${destination}` : "Elige una carpeta destino para ver la ruta completa."}
      </p>
      <div className={cn(rowClass, "font-semibold hover:bg-transparent")}>
        <FolderOpen className="size-[18px] shrink-0 text-primary" />
        <span className="truncate" title={root.name}>{root.name}</span>
        <Count files={root.files} />
      </div>
      <ul className="ml-[18px] border-l pl-3">
        {root.children.map((child, i) => (
          <Branch key={child.name} node={child} order={i + 1} />
        ))}
      </ul>
    </div>
  );
}
