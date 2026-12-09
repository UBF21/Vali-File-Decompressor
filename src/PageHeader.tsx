import { SidebarTrigger } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface Props {
  title: string;
  description: string;
  children?: React.ReactNode;
}

/** Encabezado común de cada vista: título, descripción y acciones a la derecha. */
export function PageHeader({ title, description, children }: Props) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-8 pt-6 pb-5 max-[900px]:px-5 max-[700px]:pt-4 max-[700px]:pb-3">
      <div className="flex min-w-0 items-center gap-3">
        <Tooltip>
          <TooltipTrigger asChild>
            <SidebarTrigger className="-ml-2 shrink-0" aria-label="Plegar o expandir el menú" />
          </TooltipTrigger>
          <TooltipContent>Plegar menú · Ctrl B</TooltipContent>
        </Tooltip>
        <div className="min-w-0">
          <h1 className="text-2xl leading-tight font-semibold text-balance max-[700px]:text-xl">{title}</h1>
          <p className="mt-1 text-muted-foreground max-[700px]:hidden">{description}</p>
        </div>
      </div>
      {children}
    </header>
  );
}
