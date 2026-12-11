# calenDHD Documentation

A calm, ADHD-friendly calendar Progressive Web App (PWA) for Home Assistant.

## Features

### Calendar Views
- **Day View**: Detailed hourly view of a single day
- **Week View**: 7-day overview with time blocks
- **Month View**: Traditional monthly calendar grid

### Events
- Create events with title, description, date/time
- Set event duration or mark as all-day
- Assign categories for color coding
- Add recurring patterns (daily, weekly, monthly, yearly)
- Set reminders (notifications)

### Templates
- Save event presets for quick creation
- Define default duration, category, and reminders
- Perfect for recurring activities like medications, appointments

### Categories
- Organize events by type
- Custom colors for visual organization

### Single-Household Calendar
- Each addon instance is a single calendar for one household — no sign-up, no per-user accounts.
- The app auto-logs in to a built-in `home@calendhd.local` account, so anyone who can reach the URL can use the calendar. Gate it appropriately (LAN only, Cloudflare Access, etc.).
- The singleton account's password is generated per-deployment on first start and stored at `/config/calendhd/.singleton-password` (mode 600). It is **not** hardcoded in the frontend bundle; the frontend fetches it from a same-origin `/api/calendhd/bootstrap` endpoint at startup. Restarting the addon after deleting that file rotates the password.

### External Calendars
- Subscribe to iCal/ICS feeds
- Import from Google Calendar, Outlook, Apple Calendar, Proton Calendar
- Automatic refresh at configurable intervals
- Supports recurring events

### Accessibility
- Calm, soft color palette (no harsh contrasts)
- Honors the OS-level reduced-motion preference
- No guilt messaging for overdue items
- Multi-language support (English, Swedish)

## Configuration

### First Run Setup (Required)

On first run, you need to create the database admin account:

1. Start the add-on
2. Go to Admin UI: `http://homeassistant.local:8090/_/`
3. Create your admin email and password — the collections themselves are
   created automatically by the bundled migrations, no manual import needed
4. Access the calendar at `http://homeassistant.local:8090/`

### Hot-swap a newer frontend (optional)

The Docker image ships with the calendar frontend pre-built. On first run the init script copies it from the image to `/config/calendhd/pb_public/`, which is what PocketBase serves. If you want to swap in a newer build without rebuilding the container:

1. Build the frontend on your dev machine: `npm run build`
2. Copy the `build/` folder contents into `\\homeassistant\config\calendhd\pb_public\` (Samba) — overwriting what's there
3. Restart the add-on

Most users won't need this; updating the addon via the HA UI takes care of frontend changes too.

### Push Notifications (Optional)

calenDHD supports Web Push notifications for event reminders via VAPID. To enable:

1. Generate VAPID keys on any machine with Node.js installed:
   ```bash
   npx web-push generate-vapid-keys
   ```
2. Copy the public and private keys
3. In Home Assistant, go to **Settings** > **Add-ons** > **calenDHD** > **Configuration**
4. Paste the keys into:
   - **VAPID Public Key**: the public key from step 2
   - **VAPID Private Key**: the private key from step 2
   - **VAPID Email**: your contact email (e.g. `mailto:you@example.com`)
5. Restart the add-on
6. In calenDHD, go to **Settings** and enable push notifications — your browser will ask for permission

### TRMNL E-Ink Dashboard (Optional)

calenDHD can feed a [TRMNL](https://usetrmnl.com) e-ink display (original or TRMNL X) as a view-only dashboard — today's agenda, the current/next event, and the days ahead. PocketBase remains the source of truth; nothing is writable from the display.

1. The addon already serves the feed at `GET /api/calendhd/trmnl?days=5`. Times come out in Home Assistant's configured timezone automatically.
2. Decide how the screen gets rendered. **Even when the TRMNL device is on the same LAN as Home Assistant**, the standard TRMNL service polls the feed from TRMNL's *cloud* and the device downloads the rendered screen from the cloud — so either:
   - **TRMNL Cloud:** expose the feed URL via your Cloudflare Tunnel / reverse proxy so TRMNL's servers can reach it, and set the **TRMNL feed token** addon option (restart after). The feed then requires `Authorization: Bearer <token>`. Bypass your auth proxy only for `/api/calendhd/trmnl`, never other paths.
   - **Fully local (BYOS):** run a self-hosted TRMNL server on your LAN — [larapaper](https://github.com/usetrmnl/larapaper) is recommended (Docker, auto-joins LAN devices, runs trmnlp-compatible recipes like the one in `trmnl-plugin/`) — and point the device's firmware at it ("Custom Server" option, firmware 1.4.6+). It polls `http://homeassistant.local:8090/api/calendhd/trmnl` directly; nothing is exposed to the internet and no token is needed.
3. Set up the TRMNL private plugin using the templates and instructions in [`trmnl-plugin/`](https://github.com/Bazooper-blip/calendhd/tree/main/trmnl-plugin).

### SMTP Configuration (Optional)

For email reminders and password reset:

1. In PocketBase Admin → Settings → Mail settings
2. Configure your SMTP server:
   - Host: `smtp.gmail.com` (or your provider)
   - Port: `587`
   - Username: Your email
   - Password: App password (not your regular password)

## Data Storage

All data is stored in `/config/calendhd/`:

```
/config/calendhd/
├── pb_data/              # PocketBase database and storage
│   ├── data.db           # SQLite database
│   └── storage/          # Uploaded files
├── pb_public/            # Frontend files (copy your build here)
├── pb_hooks/             # Server hooks (synced from the image on start)
└── pb_migrations/        # Schema migrations (applied automatically on start)
```

## Backup

### In-app backup & restore

calenDHD → **Settings** → **Backup**: "Download backup" saves your events, routines, categories, templates, subscribed calendars and settings as one JSON file; "Restore from file…" replaces everything in the calendar with a backup file.

If you reach calenDHD through your own reverse proxy (NGINX, Caddy, Traefik, …), it must accept large uploads and slow responses on `/api/calendhd/restore`: the whole backup file is sent in one request (allow at least 32 MB — NGINX's default of 1 MB fails with "413 Request Entity Too Large") and a big restore can take a while (allow a few minutes, e.g. NGINX `client_max_body_size 32m; proxy_read_timeout 300s;`). The bundled `docker/nginx.conf` already does this.

### Automatic Backups

Your calenDHD data is included in Home Assistant's automatic backups since it's stored in `/config/`.

### Manual Backup

1. Go to PocketBase Admin → Settings → Backups
2. Click "Create backup"
3. Download the ZIP file

### Restore

1. Stop the add-on
2. Replace `/config/calendhd/pb_data/` with your backup
3. Start the add-on

## Network Access

> Note: HA ingress is **disabled** for this addon — the SvelteKit app uses absolute paths that escape the dynamic ingress token prefix. There is no HA sidebar entry; the addon is reachable on port 8090 only.

### Local Access
- Calendar: `http://homeassistant.local:8090/` (or `http://<ha-ip>:8090/`)
- Admin: `http://homeassistant.local:8090/_/`

### Remote / HTTPS Access

The addon serves plain HTTP. PWA install requires HTTPS, and you'll usually want remote access too. Pick one:

- **Cloudflare Tunnel** (recommended) — install the cloudflared HA addon, route `calendhd.example.com` → `http://<ha-ip>:8090`. Pair with **Cloudflare Access** to whitelist family/household email addresses; non-allowed visitors are rejected at Cloudflare's edge before reaching your network.
- **NGINX SSL Proxy** addon + a Let's Encrypt certificate.
- **LAN only** — keep the URL inside your home network, no SSL needed.

If you use your own reverse proxy, raise its upload size and timeout for backup restore — see [In-app backup & restore](#in-app-backup--restore).

### Install as PWA

On your phone or tablet:
1. Open calenDHD in your browser
2. Tap "Add to Home Screen" (Safari) or "Install" (Chrome)
3. The app opens from your home screen like a native app (a connection to your calenDHD server is required)

## Troubleshooting

### Add-on won't start

Check the logs in Home Assistant → Add-ons → calenDHD → Log tab.

Common issues:
- Port 8090 already in use: Change the port in add-on configuration
- Corrupted database: Restore from backup or delete `/config/calendhd/pb_data/data.db`

### Can't access Web UI

1. Ensure the add-on is running (green status)
2. Try accessing directly: `http://<your-ha-ip>:8090/`
3. Check if port 8090 is open in your firewall

### Events not syncing

1. Check your internet connection
2. Look for error messages in the browser console (F12)
3. Try clearing browser cache and reloading

## Support

- [GitHub Issues](https://github.com/Bazooper-blip/calendhd/issues)
- [Home Assistant Community](https://community.home-assistant.io/)
