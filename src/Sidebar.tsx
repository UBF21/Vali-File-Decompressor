import { Kbd } from "@/components/ui/kbd";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { APP_VERSION } from "./appVersion";
import { GROUPS, SECTIONS, shortcutOf, type AppSection, type View } from "./sections";
import { ThemeMenu } from "./ThemeMenu";

export type { View };

interface Props {
  view: View;
  onNavigate: (view: View) => void;
  historyCount: number;
  profileCount: number;
  running: boolean;
}

/** Lo que dice el lector de pantalla del número de la insignia de cada sección. */
const COUNT_LABEL: Partial<Record<View, (n: number) => string>> = {
  history: (n) => `${n} en el historial`,
  profiles: (n) => `${n} perfiles`,
};

function Brand() {
  return (
    <div className="flex items-center gap-3 px-1 py-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0">
      {/* Decorativa: el nombre ya está en el texto de al lado. */}
      <img src="/app-icon.png" alt="" className="size-9 shrink-0 rounded-[10px] ring-1 ring-border group-data-[collapsible=icon]:size-8" />
      <div className="min-w-0 leading-tight group-data-[collapsible=icon]:hidden">
        <strong className="block truncate font-semibold">Vali-File-Decompressor</strong>
        <span className="text-xs text-muted-foreground">Lotes de archivos</span>
      </div>
    </div>
  );
}

const ITEM_CLASS =
  "relative data-active:bg-primary/10 data-active:text-foreground data-active:[&>svg]:text-primary data-active:before:absolute data-active:before:inset-y-1.5 data-active:before:left-0 data-active:before:w-[3px] data-active:before:rounded-full data-active:before:bg-primary group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:p-0! group-data-[collapsible=icon]:[&>span]:hidden";

function NavItem({ section, active, count, onGo }: { section: AppSection; active: boolean; count: number; onGo: (id: View) => void }) {
  const Icon = section.icon;
  const keys = shortcutOf(section.id);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        size="lg"
        isActive={active}
        aria-current={active ? "page" : undefined}
        tooltip={{ children: `${section.label} · ${keys}` }}
        onClick={() => onGo(section.id)}
        className={ITEM_CLASS}
      >
        <Icon />
        <span className="flex-1">{section.label}</span>
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          {count > 0 && (
            <span role="img" className="grid h-5 min-w-5 place-items-center rounded-md bg-muted px-1 text-xs font-medium text-muted-foreground tabular-nums" aria-label={COUNT_LABEL[section.id]?.(count) ?? String(count)}>
              {count}
            </span>
          )}
          <Kbd aria-hidden>{keys}</Kbd>
        </span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function Status({ running }: { running: boolean }) {
  return (
    <p className="flex items-center justify-between gap-2 px-2 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
      {running ? (
        <span className="inline-flex items-center gap-2">
          <span className="size-2 animate-pulse rounded-full bg-primary motion-reduce:animate-none" aria-hidden />
          Extrayendo…
        </span>
      ) : (
        <span>Versión {APP_VERSION}</span>
      )}
      <span className="inline-flex items-center gap-1">
        Paleta <Kbd aria-hidden>Ctrl K</Kbd>
      </span>
    </p>
  );
}

/** En ventanas angostas el menú es un panel que tapa la pantalla: se cierra al elegir una sección. */
function useGo(onNavigate: (view: View) => void) {
  const { isMobile, setOpenMobile } = useSidebar();
  return (id: View) => {
    onNavigate(id);
    if (isMobile) setOpenMobile(false);
  };
}

function Sections({ view, counts, onGo }: { view: View; counts: Partial<Record<View, number>>; onGo: (id: View) => void }) {
  return (
    <nav aria-label="Secciones">
      {GROUPS.map((group) => (
        <SidebarGroup key={group.id}>
          <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
          <SidebarMenu>
            {SECTIONS.filter((s) => s.group === group.id).map((section) => (
              <NavItem key={section.id} section={section} active={view === section.id} count={counts[section.id] ?? 0} onGo={onGo} />
            ))}
          </SidebarMenu>
        </SidebarGroup>
      ))}
    </nav>
  );
}

export function AppSidebar({ view, onNavigate, historyCount, profileCount, running }: Props) {
  const go = useGo(onNavigate);
  return (
    <Sidebar variant="inset" collapsible="icon">
      <SidebarHeader>
        <Brand />
      </SidebarHeader>
      <SidebarContent>
        <Sections view={view} counts={{ history: historyCount, profiles: profileCount }} onGo={go} />
      </SidebarContent>
      <SidebarFooter>
        <ThemeMenu />
        <Status running={running} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
