import { Moon, Sun, Scan, ShieldCheck, Columns2, MessageSquare } from "lucide-react";
export type ViewMode = "chat" | "ar" | "both";
interface Props {
  view: ViewMode;
  setView: (v: ViewMode) => void;
  dark: boolean;
  setDark: (d: boolean) => void;
}
export function Navbar({ view, setView, dark, setDark }: Props) {
  const tabs = [
    ["both", "Workspace", Columns2],
    ["chat", "Assistant", MessageSquare],
    ["ar", "Canvas", Scan],
  ] as const;
  return (
    <header className="studio-header">
      <div className="brand">
        <span className="brand-symbol" aria-hidden="true">
          <svg viewBox="0 0 40 40" fill="none">
            <path d="M3 20 20 5 37 20 20 35Z" stroke="currentColor" strokeWidth="2.1" />
            <circle cx="20" cy="20" r="9" stroke="currentColor" strokeWidth="2" />
            <circle cx="20" cy="20" r="3" fill="currentColor" />
          </svg>
        </span>
        <div>
          <h1>
            VISARA <span>STUDIO</span>
          </h1>
          <p>Human input. Local intelligence.</p>
        </div>
      </div>
      <nav aria-label="Workspace views" className="view-nav">
        {tabs.map(([id, label, Icon]) => (
          <button
            key={id}
            aria-pressed={view === id}
            onClick={() => setView(id)}
            className={view === id ? "active" : ""}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </nav>
      <div className="header-actions">
        <span className="privacy-indicator">
          <ShieldCheck size={16} /> Local-first
        </span>
        <button
          className="icon-control"
          aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
          aria-pressed={dark}
          onClick={() => setDark(!dark)}
        >
          {dark ? <Sun size={20} /> : <Moon size={20} />}
        </button>
      </div>
    </header>
  );
}
