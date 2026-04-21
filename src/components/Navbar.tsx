import { Moon, Sun, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

export type ViewMode = "chat" | "ar" | "both";

interface Props {
  view: ViewMode;
  setView: (v: ViewMode) => void;
  dark: boolean;
  setDark: (d: boolean) => void;
}

export function Navbar({ view, setView, dark, setDark }: Props) {
  const tabs: { id: ViewMode; label: string }[] = [
    { id: "chat", label: "Chat" },
    { id: "ar", label: "AR" },
    { id: "both", label: "Both" },
  ];
  return (
    <header className="flex items-center justify-between gap-3 px-4 py-3 md:px-6">
      <div className="flex items-center gap-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-lg shadow-primary/30">
          <Sparkles className="h-5 w-5" />
        </div>
        <h1 className="text-xl font-bold tracking-tight text-gradient">VISARA</h1>
      </div>

      <nav className="glass flex items-center rounded-full p-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setView(t.id)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition md:text-sm ${
              view === t.id
                ? "bg-primary text-primary-foreground shadow"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <Button
        variant="ghost"
        size="icon"
        onClick={() => setDark(!dark)}
        aria-label="Toggle theme"
      >
        {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </Button>
    </header>
  );
}