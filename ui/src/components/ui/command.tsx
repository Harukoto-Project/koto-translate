import { Command as CommandPrimitive } from 'cmdk';
import type { ComponentProps } from 'react';

export const Command = CommandPrimitive;

export function CommandInput(
  props: ComponentProps<typeof CommandPrimitive.Input>,
) {
  return (
    <div className="border-b px-3">
      <CommandPrimitive.Input
        className="h-9 w-full bg-transparent text-sm outline-none"
        {...props}
      />
    </div>
  );
}

export function CommandList(
  props: ComponentProps<typeof CommandPrimitive.List>,
) {
  return (
    <CommandPrimitive.List
      className="max-h-[min(18rem,calc(var(--radix-popover-content-available-height)-2.75rem))] overflow-y-auto p-1"
      {...props}
    />
  );
}

export function CommandEmpty(
  props: ComponentProps<typeof CommandPrimitive.Empty>,
) {
  return (
    <CommandPrimitive.Empty
      className="text-muted-foreground px-2 py-2 text-sm"
      {...props}
    />
  );
}

export function CommandItem(
  props: ComponentProps<typeof CommandPrimitive.Item>,
) {
  return (
    <CommandPrimitive.Item
      className="data-[selected=true]:bg-muted flex h-8 cursor-pointer items-center justify-between gap-2 rounded-sm px-2 text-sm"
      {...props}
    />
  );
}
