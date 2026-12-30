import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Navbar, type ViewMode } from "@/components/Navbar";
import { Chat } from "@/components/Chat";
import { ARCanvas } from "@/components/ARCanvas";
export const Route = createFileRoute("/")({
  component: Index,
  head: () => ({
    meta: [
      { title: "VISARA Studio | Local AI & Gesture Canvas" },
      {
        name: "description",
        content:
          "Local-first AI conversation and camera-optional hand gesture drawing. Draw, export and explore with VISARA Studio.",
      },
    ],
  }),
});
function Index() {
  const [view, setView] = useState<ViewMode>("both"),
    [dark, setDark] = useState(true);
  useEffect(() => {
    document.documentElement.dataset.visaraReady = "true";
    try {
      const stored = localStorage.getItem("visara-theme");
      if (stored === "light") setDark(false);
    } catch {}
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);
  const chooseTheme = (value: boolean) => {
    setDark(value);
    try {
      localStorage.setItem("visara-theme", value ? "dark" : "light");
    } catch {}
  };
  return (
    <div className="studio-shell">
      <a className="skip-link" href="#workspace">
        Skip to workspace
      </a>
      <Navbar view={view} setView={setView} dark={dark} setDark={chooseTheme} />
      <div className="studio-intro">
        <div>
          <p className="overline">
            <span className="intro-line" /> INTERACTIVE AI WORKSPACE
          </p>
          <h2>Ideas in motion.</h2>
          <p>Talk to your local models. Draw with your hands, or any pointer.</p>
        </div>
        <div className="intro-aside">
          <span>CAMERA OPTIONAL</span>
          <span>NO AUTOMATIC CLOUD UPLOAD</span>
          <span>PNG + JSON EXPORT</span>
        </div>
      </div>
      <main id="workspace" className={"workspace view-" + view}>
        <div hidden={view === "ar"} className="workspace-chat">
          <Chat active={view !== "ar"} />
        </div>
        <div hidden={view === "chat"} className="workspace-canvas">
          <ARCanvas active={view !== "chat"} />
        </div>
      </main>
      <footer className="studio-footer">
        <span>VISARA Studio · Ranbir Kalia</span>
        <span>Camera and hand model run in the browser. Local chat requires Ollama.</span>
        <a
          href="https://github.com/ranbircgc/visara-hand-ai"
          target="_blank"
          rel="noopener noreferrer"
        >
          Source &amp; setup ↗
        </a>
      </footer>
    </div>
  );
}
