import { StrictMode, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { MockApiClient } from "./api/MockApiClient";
import type { Language, ThemeMode } from "./api/types";
import panelCss from "./styles/panel.css?inline";

function DevShell() {
  const client = useMemo(() => new MockApiClient(), []);
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [language, setLanguage] = useState<Language>("en");

  return (
    <>
      <style>{panelCss}</style>
      <App
        client={client}
        theme={theme}
        language={language}
        isDevMode={true}
        onToggleTheme={() =>
          setTheme((prev) => (prev === "dark" ? "light" : "dark"))
        }
        onToggleLanguage={() =>
          setLanguage((prev) => (prev === "en" ? "de" : "en"))
        }
        onResetDemo={() => {
          client.resetDemo();
        }}
      />
    </>
  );
}

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <DevShell />
    </StrictMode>,
  );
}
