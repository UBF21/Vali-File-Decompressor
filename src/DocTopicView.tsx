import { ArrowRight, ChevronLeft, ChevronRight, Lightbulb } from "lucide-react";
import type { DocItem, DocTopic } from "./docsContent";
import { stagger } from "./HistoryStats";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";

function Steps({ items }: { items: DocItem[] }) {
  return (
    <ol className="flex flex-col gap-2">
      {items.map((s, i) => (
        <li key={s.title} style={stagger(i)} className="flex animate-rise gap-3 rounded-xl border bg-card p-4">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-sm font-medium text-primary-foreground tabular-nums">{i + 1}</span>
          <div className="min-w-0">
            <div className="font-medium">{s.title}</div>
            <p className="text-sm text-pretty text-muted-foreground">{s.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Points({ items }: { items: DocItem[] }) {
  return (
    <ul className="grid grid-cols-2 gap-2 max-[1100px]:grid-cols-1">
      {items.map((p, i) => (
        <li key={p.title} style={stagger(i)} className="animate-rise rounded-xl border bg-card p-4 transition-shadow hover:shadow-sm">
          <div className="font-medium">{p.title}</div>
          <p className="mt-0.5 text-sm text-pretty text-muted-foreground">{p.text}</p>
        </li>
      ))}
    </ul>
  );
}

function Example({ example }: { example: NonNullable<DocTopic["example"]> }) {
  return (
    <div className="animate-rise rounded-xl border border-dashed bg-surface-2 p-4">
      <div className="text-xs font-medium text-muted-foreground">Ejemplo</div>
      <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-sm">
        <span className="rounded-lg border bg-card px-3 py-1.5">{example.from}</span>
        <ArrowRight className="size-4 text-primary" aria-hidden />
        <span className="rounded-lg border bg-card px-3 py-1.5 text-primary">{example.to}</span>
      </div>
      <p className="mt-3 text-sm text-pretty text-muted-foreground">{example.note}</p>
    </div>
  );
}

function Tip({ text }: { text: string }) {
  return (
    <div className="flex animate-rise gap-3 rounded-xl bg-primary/8 p-4 text-sm text-pretty">
      <Lightbulb className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
      <p>{text}</p>
    </div>
  );
}

function ShortcutTable({ rows }: { rows: [string, string][] }) {
  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card">
      {rows.map(([keys, action]) => (
        <li key={keys} className="flex items-center justify-between gap-4 px-4 py-3">
          <span className="text-sm">{action}</span>
          <Kbd>{keys}</Kbd>
        </li>
      ))}
    </ul>
  );
}

interface Props {
  topic: DocTopic;
  prev: DocTopic | null;
  next: DocTopic | null;
  onGo: (id: string) => void;
}

/** Un tema de la documentación: explicación, pasos, ejemplo y consejo. */
export function DocTopicView({ topic, prev, next, onGo }: Props) {
  const Icon = topic.icon;
  return (
    <article className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-6 max-[900px]:p-4">
      <header className="flex items-start gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <Icon className="size-6" />
        </span>
        <div className="min-w-0">
          <h2 className="text-xl font-semibold text-balance">{topic.title}</h2>
          <p className="mt-1 text-pretty text-muted-foreground">{topic.lead}</p>
        </div>
      </header>
      {topic.steps && <Steps items={topic.steps} />}
      {topic.example && <Example example={topic.example} />}
      {topic.points && <Points items={topic.points} />}
      {topic.shortcuts && <ShortcutTable rows={topic.shortcuts} />}
      {topic.tip && <Tip text={topic.tip} />}
      <footer className="flex items-center justify-between gap-3 border-t pt-4">
        {prev ? (
          <Button variant="ghost" onClick={() => onGo(prev.id)}>
            <ChevronLeft /> {prev.title}
          </Button>
        ) : (
          <span />
        )}
        {next && (
          <Button variant="ghost" onClick={() => onGo(next.id)}>
            {next.title} <ChevronRight />
          </Button>
        )}
      </footer>
    </article>
  );
}
