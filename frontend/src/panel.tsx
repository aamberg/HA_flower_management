import { StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { App } from "./App";
import { HaApiClient } from "./api/HaApiClient";
import type { HomeAssistant, Language, ThemeMode } from "./api/types";
import { normalizeLanguage } from "./i18n";
import panelCss from "./styles/panel.css?inline";

const PANEL_ELEMENT_NAME = "flower-management-panel";

class FlowerManagementPanelElement extends HTMLElement {
  private _hass?: HomeAssistant;
  private _root: Root | null = null;
  private _mountPoint: HTMLDivElement | null = null;
  private _client: HaApiClient | null = null;
  private _lastTheme: ThemeMode | null = null;
  private _lastLanguage: Language | null = null;
  private _narrow = false;
  private _lastNarrow: boolean | null = null;
  private _hasRendered = false;

  private _handleToggleMenu = (): void => {
    this.dispatchEvent(
      new Event("hass-toggle-menu", { bubbles: true, composed: true }),
    );
  };

  public set narrow(value: boolean) {
    const nextNarrow = Boolean(value);
    this._narrow = nextNarrow;
    if (this._hasRendered && nextNarrow !== this._lastNarrow) {
      this.render();
    }
  }

  public get narrow(): boolean {
    return this._narrow;
  }

  public set hass(value: HomeAssistant) {
    this._hass = value;
    if (this._client) {
      this._client.setHass(value);
    } else {
      this._client = new HaApiClient(value);
    }
    const nextTheme: ThemeMode = value.themes?.darkMode ? "dark" : "light";
    const nextLanguage: Language = normalizeLanguage(
      value.locale?.language ?? value.language,
    );
    if (
      !this._hasRendered ||
      nextTheme !== this._lastTheme ||
      nextLanguage !== this._lastLanguage
    ) {
      this.render();
    }
  }

  public get hass(): HomeAssistant | undefined {
    return this._hass;
  }

  public connectedCallback(): void {
    if (!this.shadowRoot) {
      const shadow = this.attachShadow({ mode: "open" });
      const styleEl = document.createElement("style");
      styleEl.textContent = panelCss;
      shadow.appendChild(styleEl);

      const mount = document.createElement("div");
      mount.style.display = "flex";
      mount.style.flexDirection = "column";
      mount.style.flex = "1 1 auto";
      mount.style.width = "100%";
      mount.style.height = "100%";
      mount.style.minHeight = "0";
      shadow.appendChild(mount);
      this._mountPoint = mount;
    }

    if (!this._root && this._mountPoint) {
      this._root = createRoot(this._mountPoint);
    }
    this.render();
  }

  public disconnectedCallback(): void {
    this._root?.unmount();
    this._root = null;
    this._client?.dispose();
    this._client = null;
    this._hasRendered = false;
    this._lastTheme = null;
    this._lastLanguage = null;
    this._lastNarrow = null;
  }

  private render(): void {
    if (!this._root || !this._hass || !this._client) {
      return;
    }
    const theme: ThemeMode = this._hass.themes?.darkMode ? "dark" : "light";
    const language: Language = normalizeLanguage(
      this._hass.locale?.language ?? this._hass.language,
    );
    this._lastTheme = theme;
    this._lastLanguage = language;
    this._lastNarrow = this._narrow;
    this._hasRendered = true;

    this._root.render(
      <StrictMode>
        <App
          client={this._client}
          theme={theme}
          language={language}
          isDevMode={false}
          narrow={this._narrow}
          onToggleMenu={this._handleToggleMenu}
        />
      </StrictMode>,
    );
  }
}

if (!customElements.get(PANEL_ELEMENT_NAME)) {
  customElements.define(PANEL_ELEMENT_NAME, FlowerManagementPanelElement);
}

export { FlowerManagementPanelElement };
