import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Navbar, type ViewMode } from "@/components/Navbar";
import { Chat } from "@/components/Chat";
import { ARCanvas } from "@/components/ARCanvas";

export const Route = createFileRoute("/")({
  component: Index,
  head: () => ({
    meta: [
      { title: "Visara — AI Chat + AR Doodle" },
      {
        name: "description",
        content:
          "Visara: a futuristic workspace combining an AI chat assistant with hand-gesture AR drawing.",
      },
    ],
  }),
});

function Index() {
  const [view, setView] = useState<ViewMode>("both");
  const [dark, setDark] = useState(true);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  return (
    <div className="flex h-screen flex-col">
      <Navbar view={view} setView={setView} dark={dark} setDark={setDark} />
      <main className="grid flex-1 gap-4 overflow-hidden px-4 pb-4 md:px-6 md:pb-6 grid-cols-1 lg:grid-cols-2">
        {(view === "chat" || view === "both") && (
          <div className={view === "chat" ? "lg:col-span-2 h-full min-h-0" : "h-full min-h-0"}>
            <Chat />
          </div>
        )}
        {(view === "ar" || view === "both") && (
          <div className={view === "ar" ? "lg:col-span-2 h-full min-h-0" : "h-full min-h-0"}>
            <ARCanvas />
          </div>
        )}
      </main>
    </div>
  );
}
