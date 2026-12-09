import { PlayCircle, Search, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { DocTopicView } from "./DocTopicView";
import { DOCS, searchTopics, topicById } from "./docsContent";
import { PageHeader } from "./PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

interface Props {
  onShowWelcome: () => void;
  onTrySample: () => void;
}

function TopicList({ topics, activeId, onSelect }: { topics: typeof DOCS; activeId: string; onSelect: (id: string) => void }) {
  if (topics.length === 0) return <p className="p-4 text-sm text-muted-foreground">Ningún tema coincide con tu búsqueda.</p>;
  return (
    <ul className="flex flex-col gap-1 px-3 pb-3">
      {topics.map((t) => {
        const Icon = t.icon;
        const active = t.id === activeId;
        return (
          <li key={t.id}>
            <button
              aria-current={active}
              onClick={() => onSelect(t.id)}
              className={cn("flex w-full items-center gap-3 rounded-xl border border-transparent px-3 py-2.5 text-left text-sm transition-all hover:bg-card hover:shadow-xs", active && "border-border bg-card font-medium shadow-xs")}
            >
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground transition-colors", active && "bg-primary/10 text-primary")}>
                <Icon className="size-4" />
              </span>
              <span className="truncate">{t.title}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function DocsNav({ activeId, onSelect }: { activeId: string; onSelect: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => searchTopics(query), [query]);
  return (
    <div className="flex min-h-0 flex-col border-r bg-surface-2 max-[900px]:max-h-56 max-[900px]:border-r-0 max-[900px]:border-b">
      <div className="relative p-3">
        <Search className="pointer-events-none absolute top-1/2 left-6 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input aria-label="Buscar en la ayuda" className="pl-9" placeholder="Buscar…" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <TopicList topics={shown} activeId={activeId} onSelect={onSelect} />
      </ScrollArea>
    </div>
  );
}

function DocsActions({ onShowWelcome, onTrySample }: Props) {
  return (
    <div className="flex gap-2">
      <Button variant="outline" onClick={onShowWelcome}>
        <Sparkles /> Ver la bienvenida
      </Button>
      <Button onClick={onTrySample}>
        <PlayCircle /> Probar con un ejemplo
      </Button>
    </div>
  );
}

/** Documentación dentro de la app: lista de temas a la izquierda y el tema elegido a la derecha. */
export function DocsView(props: Props) {
  const [activeId, setActiveId] = useState(DOCS[0].id);
  const topic = topicById(activeId) ?? DOCS[0];
  const at = DOCS.findIndex((t) => t.id === topic.id);

  return (
    <>
      <PageHeader title="Ayuda" description="Cómo funciona cada parte de la aplicación, paso a paso.">
        <DocsActions {...props} />
      </PageHeader>
      <div className="grid min-h-0 flex-1 grid-cols-[280px_minmax(0,1fr)] border-t max-[900px]:grid-cols-1 max-[900px]:grid-rows-[auto_1fr]">
        <DocsNav activeId={topic.id} onSelect={setActiveId} />
        <ScrollArea className="min-h-0">
          <DocTopicView key={topic.id} topic={topic} prev={DOCS[at - 1] ?? null} next={DOCS[at + 1] ?? null} onGo={setActiveId} />
        </ScrollArea>
      </div>
    </>
  );
}
