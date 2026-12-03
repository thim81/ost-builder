import { useState } from 'react';
import { Header } from './Header';
import { Canvas } from './Canvas';
import { Sidebar } from './Sidebar';
import { OutlinePanel } from './OutlinePanel';
import type { CanvasFocusRequest } from '@/hooks/use-canvas-focus';

export function OSTBuilder() {
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [focusRequest, setFocusRequest] = useState<CanvasFocusRequest | null>(null);

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-background">
      <Header />
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <OutlinePanel
          open={outlineOpen}
          onOpenChange={setOutlineOpen}
          onNavigate={(cardId) => setFocusRequest({ cardId })}
        />
        <div className="relative min-w-0 flex-1">
          <Canvas
            outlineOpen={outlineOpen}
            onToggleOutline={() => setOutlineOpen((open) => !open)}
            focusRequest={focusRequest}
          />
        </div>
        <Sidebar />
      </div>
    </div>
  );
}
