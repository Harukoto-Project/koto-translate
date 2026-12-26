import { Button } from '@/components/ui/button';
import { cn, isConfigError } from '@/lib/utils';
import { useApp } from '@/state/context';

export function ErrorText({
  message,
  className,
}: {
  message: string;
  className?: string;
}) {
  const app = useApp();
  return (
    <p
      role="alert"
      className={cn('text-danger min-w-0 break-words', className)}
    >
      {message}
      {isConfigError(message) && (
        <Button
          variant="link"
          size="inline"
          className="text-foreground ml-2"
          onClick={() => app.navigate('settings', 'providers')}
        >
          設定を開く
        </Button>
      )}
    </p>
  );
}
