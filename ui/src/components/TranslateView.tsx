import { ResultPane } from '@/components/ResultPane';
import { SourcePane } from '@/components/SourcePane';
import { Toolbar } from '@/components/Toolbar';

export function TranslateView() {
  return (
    <>
      <h1 className="sr-only">翻訳</h1>
      <Toolbar />
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto wide:flex-row wide:overflow-hidden">
        <SourcePane />
        <ResultPane />
      </div>
    </>
  );
}
