import { BookOpen, FolderInput, History, Tags } from "lucide-react";
import { ThemeMenu } from "./ThemeMenu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";

export type View = "batch" | "history" | "profiles" | "docs";

interface Props {
  view: View;
  onNavigate: (view: View) => void;
  historyCount: number;
  profileCount: number;
  running: boolean;
}

export function AppSidebar({ view, onNavigate, historyCount, profileCount, running }: Props) {
  const { isMobile, setOpenMobile } = useSidebar();
  // En ventanas angostas el menú es un panel que tapa la pantalla: se cierra al elegir una sección.
  const go = (id: View) => {
    onNavigate(id);
    if (isMobile) setOpenMobile(false);
  };
  const items = [
    { id: "batch" as View, label: "Nuevo lote", icon: FolderInput, count: 0, keys: "Ctrl 1" },
    { id: "history" as View, label: "Historial", icon: History, count: historyCount, keys: "Ctrl 2" },
    { id: "profiles" as View, label: "Perfiles", icon: Tags, count: profileCount, keys: "Ctrl 3" },
    { id: "docs" as View, label: "Ayuda", icon: BookOpen, count: 0, keys: "Ctrl 4" },
  ];

  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader>
        <div className="flex items-center gap-3 px-1 py-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0">
          <img src="/app-icon.png" alt="Vali-File-Decompressor" className="size-9 shrink-0 rounded-[10px] ring-1 ring-border group-data-[collapsible=icon]:size-8" />
          <div className="min-w-0 leading-tight group-data-[collapsible=icon]:hidden">
            <strong className="block truncate font-semibold">Vali-File-Decompressor</strong>
            <span className="text-xs text-muted-foreground">Lotes de archivos</span>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            {items.map(({ id, label, icon: Icon, count, keys }) => (
              <SidebarMenuItem key={id}>
                <SidebarMenuButton
                  size="lg"
                  isActive={view === id}
                  tooltip={`${label} · ${keys}`}
                  onClick={() => go(id)}
                  className="data-active:ring-1 data-active:ring-border data-active:[&>svg]:text-primary group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:p-0! group-data-[collapsible=icon]:[&>span]:hidden"
                >
                  <Icon />
                  <span>{label}</span>
                </SidebarMenuButton>
                {count > 0 && <SidebarMenuBadge>{count}</SidebarMenuBadge>}
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <ThemeMenu />
        <p className="px-2 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
          {running ? (
            <span className="inline-flex items-center gap-2">
              <span className="size-2 animate-live rounded-full bg-primary" aria-hidden />
              Extrayendo…
            </span>
          ) : (
            "Versión 0.1"
          )}
        </p>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
