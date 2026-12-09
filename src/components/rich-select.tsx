import type { LucideIcon } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export interface RichOption {
  value: string;
  label: string;
  description?: string;
  icon?: LucideIcon;
}

interface Props {
  id?: string;
  value: string;
  options: RichOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  "aria-label"?: string;
}

function OptionView({ option }: { option: RichOption }) {
  const Icon = option.icon;
  return (
    <span className="flex min-w-0 items-center gap-3 text-left">
      {Icon && (
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <Icon className="size-4" />
        </span>
      )}
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium">{option.label}</span>
        {option.description && <span className="truncate text-xs font-normal text-muted-foreground">{option.description}</span>}
      </span>
    </span>
  );
}

/** Selector de shadcn con icono y descripción en cada opción, también en el valor elegido. */
export function RichSelect({ id, value, options, onChange, disabled, placeholder, ...rest }: Props) {
  const current = options.find((o) => o.value === value);
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger
        id={id}
        aria-label={rest["aria-label"]}
        className="min-h-14 w-full gap-3 rounded-xl bg-card px-3 py-2 shadow-xs transition-colors hover:bg-muted/60 data-[size=default]:h-auto dark:bg-card dark:hover:bg-muted"
      >
        <SelectValue placeholder={placeholder}>{current && <OptionView option={current} />}</SelectValue>
      </SelectTrigger>
      <SelectContent position="popper" sideOffset={6} className="w-(--radix-select-trigger-width) rounded-xl p-1.5">
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} className="rounded-lg py-2 pr-9 pl-2">
            <OptionView option={o} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
