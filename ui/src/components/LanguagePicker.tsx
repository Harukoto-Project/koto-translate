import { Check, ChevronDown } from 'lucide-react';
import { useState } from 'react';

import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import type { Language } from '@/backend/types';
import { cn } from '@/lib/utils';

export function LanguagePicker({
  label,
  value,
  display,
  autoLabel,
  languages,
  onChange,
  className,
}: {
  label: string;
  value: string;
  display?: string;
  autoLabel?: string;
  languages: Language[];
  onChange: (code: string) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const options = autoLabel
    ? [{ code: 'auto', name: autoLabel }, ...languages]
    : languages;
  const shown =
    display ?? options.find((option) => option.code === value)?.name ?? '言語';
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={`${label}: ${shown}`}
        className={cn(
          'border-input hover:bg-muted flex h-8 min-w-0 cursor-pointer items-center justify-between gap-2 rounded-md border px-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring',
          className,
        )}
      >
        <span className="truncate">{shown}</span>
        <ChevronDown
          className="text-muted-foreground size-4 shrink-0"
          strokeWidth={1.5}
        />
      </PopoverTrigger>
      <PopoverContent className="w-60">
        <Command label={label}>
          <CommandInput placeholder="言語を検索" aria-label="言語を検索" />
          <CommandList>
            <CommandEmpty>該当する言語はありません。</CommandEmpty>
            {options.map((option) => (
              <CommandItem
                key={option.code}
                value={option.name}
                keywords={[option.code]}
                onSelect={() => {
                  onChange(option.code);
                  setOpen(false);
                }}
              >
                {option.name}
                {option.code === value && (
                  <Check className="size-4" strokeWidth={1.5} />
                )}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
