# Local Home Assistant Testing Guide

Test **HA Flower Management** (Python backend + React/Three.js frontend) inside a real, local Home Assistant instance via Docker — **without** cutting a GitHub/HACS release.

---

## Prerequisites

- **Docker Desktop** running on Windows (or Docker Engine on Linux/macOS)
- **Node.js + `pnpm`** for rebuilding the frontend bundle

---

## Quick Start (First Time)

1. Start the local Home Assistant container:
   ```powershell
   .\scripts\ha-dev.ps1 up
   ```
   This seeds a gitignored `.ha-dev/config/configuration.yaml`, mounts `custom_components/flower_management` directly from your working tree (read-only, with `PYTHONDONTWRITEBYTECODE=1` so the container never pollutes your repo with `__pycache__`), and starts HA on port `8123`.

2. Open **http://localhost:8123** (startup takes ~15–30 seconds the first time) and complete Home Assistant's one-time onboarding wizard.

3. Add the integration:
   - Go to **Settings → Devices & Services → Add Integration**
   - Search for **Flower Management** and submit.
   - **Flower Management** now appears in the left sidebar.

Your local HA database, user login, floorplans, and uploaded test photos persist inside `.ha-dev/config/` across restarts.

---

## Day-to-Day Iteration Loops

### 1. Frontend Changes (React / TypeScript / CSS / Three.js)

Run Vite in watch mode in a second terminal:

```powershell
.\scripts\ha-dev.ps1 watch
```

Every time you save a file in `frontend/src/`, Vite rebuilds `custom_components/flower_management/frontend/flower-management-panel.js` in ~1–2 seconds, and HA serves the updated file immediately from the bind mount.

> [!TIP]
> **Avoid stale browser cache during watch mode:** Open browser DevTools (`F12`) → **Network** tab → check **Disable cache**, then refresh (`F5` / `Ctrl+Shift+R`). On HA restarts (and real HACS releases), `flower_management` automatically appends `?v=<mtime>` to the panel `module_url`.

### 2. Backend Changes (Python Integration)

After editing files in `custom_components/flower_management/`:

```powershell
.\scripts\ha-dev.ps1 restart
```

Follow integration debug logs (`custom_components.flower_management` is pre-configured to `debug` level):

```powershell
.\scripts\ha-dev.ps1 logs -Filter
```

### 3. Clean Reset

To wipe the local HA database, onboarding, and test data and start completely fresh:

```powershell
.\scripts\ha-dev.ps1 reset
```

---

## Testing from a Smartphone (Same Wi-Fi / LAN)

Docker publishes port `8123` on all host interfaces (`0.0.0.0:8123`), so `.\scripts\ha-dev.ps1 up` and `status` print both your local URL and your PC's LAN URL (e.g., `http://192.168.x.x:8123`).

- You can open `http://<PC-LAN-IP>:8123` in your phone's mobile browser **or** add it as a server in the **Home Assistant Companion App**.
- **If the phone cannot connect**, allow inbound TCP `8123` on your Private Wi-Fi network from an **Administrator** PowerShell prompt:
  - **If WSL 2 uses `networkingMode=mirrored`** (in `%USERPROFILE%\.wslconfig`), open the **Hyper-V Firewall** for WSL 2:
    ```powershell
    New-NetFirewallHyperVRule -Name "HA-Flower-Dev-8123" `
      -DisplayName "Home Assistant Dev (TCP 8123)" `
      -Direction Inbound `
      -VMCreatorId '{40E0AC32-46A5-438A-A0B2-2B479E8F2E90}' `
      -Protocol TCP `
      -LocalPorts 8123 `
      -Profile Private `
      -Action Allow
    ```
    *(Note: in mirrored mode, `http://<PC-LAN-IP>:8123` works from your phone while you use `http://localhost:8123` on the PC itself, unless `hostAddressLoopback=true` is enabled in `.wslconfig`.)*
  - **Otherwise (default WSL 2 NAT mode)**, allow inbound TCP `8123` in Windows Defender Firewall:
    ```powershell
    New-NetFirewallRule -DisplayName "Home Assistant Dev (TCP 8123)" -Direction Inbound -Protocol TCP -LocalPort 8123 -Profile Private -Action Allow
    ```

---

## Pre-Seeded Mock Sensors

`dev/ha/configuration.yaml` seeds interactive helpers backed by `template` sensors whose domains and `device_class` attributes match Flower Management's sensor pickers:

| Entity | Backing Helper | Purpose |
| --- | --- | --- |
| `sensor.dev_monstera_soil_moisture` | `input_number.dev_monstera_moisture` | Test moisture linking & drag below threshold to trigger `overdue` (`low_moisture`) |
| `sensor.dev_ficus_soil_moisture` | `input_number.dev_ficus_moisture` | Starts low (`15%`) for immediate low-moisture alert testing |
| `sensor.dev_living_room_temperature` | `input_number.dev_living_room_temperature` | Test room/zone temperature chip & live updates |
| `sensor.dev_living_room_humidity` | `input_number.dev_living_room_humidity` | Test room/zone humidity chip & live updates |
| `binary_sensor.dev_living_room_window` | `input_boolean.dev_living_room_window` | Test window opening open/closed state |
| `binary_sensor.dev_balcony_door` | `input_boolean.dev_balcony_door` | Test door opening open/closed state |

Adjust any helper in **Settings → Devices & Services → Helpers** or **Developer Tools → States**.

---

## Switching Home Assistant Versions or Ports

Environment variables override the defaults in `dev/ha/docker-compose.yml`:

```powershell
# Test against a specific HA Core release or beta
$env:HA_VERSION = "2026.4"
.\scripts\ha-dev.ps1 up

# Use a different host port if 8123 is busy
$env:HA_DEV_PORT = "8124"
.\scripts\ha-dev.ps1 up
```

---

## Troubleshooting

- **Port `8123` already in use:** Set `$env:HA_DEV_PORT = "8124"` before running `.\scripts\ha-dev.ps1 up`.
- **Docker file-sharing / permission errors on Windows:** Make sure Docker Desktop is running with the WSL 2 backend enabled and your repo drive is accessible.
- **Changes to `dev/ha/configuration.yaml` not reflected:** `.ha-dev/config/configuration.yaml` is only seeded when missing. Either edit `.ha-dev/config/configuration.yaml` directly or run `.\scripts\ha-dev.ps1 reset`.
