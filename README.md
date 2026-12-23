# Ghostline: Global Overwatch

A self-hosted, cyberpunk-styled signals deck: one very wide screen of live, real-world data (earthquakes, space weather, the ISS, exploited vulnerabilities, internet outages, cloud status pages, armed-conflict reports, Bitcoin's mempool, market stress, world headlines and more), drawn with the ORBIT / HUD-KIT web components. Every reading comes from a real public feed. Only the year (2077) is fiction.

![The deck, five bays](docs/screenshot.png)

It is one small Node.js program with **no npm dependencies**. It serves the page and refreshes the data on its own schedule. It runs on macOS, Linux, Windows (through WSL or Docker) or in Docker.

---

## Contents

1. [Step 1: Get your own API keys (do this first)](#step-1-get-your-own-api-keys-do-this-first)
2. [Step 2: Install](#step-2-install)
   - [macOS](#macos)
   - [Linux](#linux)
   - [Docker (any OS)](#docker-any-os)
   - [Windows](#windows)
   - [Just try it, no service](#just-try-it-no-service)
3. [Step 3: Check that it works](#step-3-check-that-it-works)
4. [Using the deck](#using-the-deck)
5. [Configuration](#configuration)
6. [Making it public](#making-it-public)
7. [Updating and uninstalling](#updating-and-uninstalling)
8. [Troubleshooting](#troubleshooting)
9. [How it works](#how-it-works)
10. [Data sources](#data-sources)
11. [Files](#files)
12. [Caveats](#caveats)
13. [License](#license)

---

## Step 1: Get your own API keys (do this first)

The deck runs without any keys. Two optional keys make it complete, and both are **free**. Get your own: keys are personal, so never use someone else's, and never commit yours to git. This repository's `.gitignore` already keeps both key files out of git.

| Key | Without it | With it |
| --- | --- | --- |
| Cloudflare Radar API token | The **Net outages** panel shows [IODA](https://ioda.inetintel.cc.gatech.edu/) detections only | It also shows outages [Cloudflare Radar](https://radar.cloudflare.com/outage-center) has confirmed, each with a cause and scope |
| NASA API key | The near-Earth-object feed uses NASA's shared `DEMO_KEY`, which is rate-limited per IP address and fails now and then | The feed is reliable |

### 1a. Cloudflare Radar API token

1. **Create a free Cloudflare account** at [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up), or sign in if you have one. You don't need a domain or a paid plan.
2. Open **My Profile → API Tokens**: [dash.cloudflare.com/profile/api-tokens](https://dash.cloudflare.com/profile/api-tokens).
3. Click **Create Token**, then scroll to **Custom token** and click **Get started**.
4. **Token name:** anything, for example `ghostline-radar`.
5. **Permissions:** set the three drop-downs to **Account** · **Radar** · **Read**. This is the only permission it needs, as [Cloudflare's Radar guide](https://developers.cloudflare.com/radar/get-started/first-request/) describes. Don't add any others.
6. **Account Resources:** leave it as *Include · your account*. Leave the IP filtering and TTL fields empty, or set an expiry date if you like to rotate keys.
7. Click **Continue to summary**, then **Create Token**.
8. **Copy the token now.** Cloudflare shows it only once. If you lose it, roll or recreate it on the same page.

**Test it** (replace `YOUR_TOKEN`). The answer should contain `"success":true`:

```bash
curl -s "https://api.cloudflare.com/client/v4/radar/annotations/outages?limit=1" \
  -H "Authorization: Bearer YOUR_TOKEN" | head -c 200; echo
```

### 1b. NASA API key

1. Go to [api.nasa.gov](https://api.nasa.gov/) and fill in **Generate API Key** (first name, last name, email).
2. The key appears on the page and is emailed to you.

### 1c. How to use the keys

The server looks for each key in two places, in this order:

| Key | Environment variable | Or a file (one line, nothing else) |
| --- | --- | --- |
| Cloudflare Radar | `CF_RADAR_TOKEN` | `bin/radar-token.txt` |
| NASA | `NASA_API_KEY` | `bin/nasa-key.txt` |

**macOS, Linux and "just try it": use the files.** They work with the login service and need no other setup. After you've cloned the repository in Step 2, run this from inside the `ghostline-server` folder:

```bash
printf '%s' 'YOUR_CLOUDFLARE_TOKEN' > bin/radar-token.txt
printf '%s' 'YOUR_NASA_KEY'         > bin/nasa-key.txt
chmod 600 bin/radar-token.txt bin/nasa-key.txt     # readable by you only
```

**Docker: use a `.env` file** beside `docker-compose.yml`:

```bash
cp .env.example .env
# then edit .env:
#   CF_RADAR_TOKEN=YOUR_CLOUDFLARE_TOKEN
#   NASA_API_KEY=YOUR_NASA_KEY
```

How the keys are kept safe:

- **Never served.** The web server only serves files inside `public/`, so neither key file can be downloaded.
- **Never written into the data.** The Cloudflare token reaches `curl` on standard input, so it never appears in a command line, a log line or the published snapshot. The NASA key is part of NASA's request URL, so it can appear in the local failure log (`data/last-snapshot-failure.log`) when that feed fails. That file stays on your machine and git ignores it.
- **Picked up automatically.** Each hourly refresh re-reads the key files. Adding or changing a key takes effect at the next refresh without a restart. For Docker, run `docker compose up -d` again after editing `.env`.
- **If a key leaks,** revoke it: Cloudflare on the API Tokens page (Roll or Delete); NASA by requesting a new key.

---

## Step 2: Install

### What every install needs

- **Node.js 18 or newer** ([nodejs.org](https://nodejs.org/en/download)). No `npm install` step: there are no packages.
- **`curl`** and **`unzip`**. These ship with macOS. On Linux, install them with your package manager.
- **An always-on internet connection.** About 40 public feeds are polled; see [Data sources](#data-sources).
- **About 20 MB of disk.** Most of it is the rolling 24-hour cache of GDELT conflict files (about 7 MB).

### macOS

1. **Install Homebrew** (skip if `brew --version` already works). Follow [brew.sh](https://brew.sh/).
2. **Install Node.js and git:**
   ```bash
   brew install node git
   node --version          # must print v18 or higher
   ```
3. **Clone into your home folder.** Don't clone into Desktop, Documents, Downloads or iCloud Drive: macOS privacy protection stops login services from reading those folders, and the installer refuses to run there.
   ```bash
   cd ~
   git clone https://github.com/StuK359/ghostline-overwatch.git ghostline-server
   cd ghostline-server
   ```
4. **Add your keys** as in [Step 1c](#1c-how-to-use-the-keys) (optional).
5. **Install the login service:**
   ```bash
   ./install-mac.sh
   ```
   This registers a launch agent (`~/Library/LaunchAgents/com.ghostline.overwatch.plist`). It starts the server when you log in and restarts it if it ever stops. The first data refresh begins about 15 seconds after start and takes 1–3 minutes.
6. **Open** [http://localhost:8077/](http://localhost:8077/).

**Keeping it running on a Mac.** The launch agent runs while your user is logged in. To keep the Mac from sleeping, open **System Settings → Energy** (or **Battery → Options** on a laptop) and turn on *Prevent automatic sleeping when the display is off*. On a headless Mac mini, also turn on automatic login.

Installer options (put them before the command; they are remembered until you reinstall):

```bash
PORT=9000 ./install-mac.sh              # another port
HOST=0.0.0.0 ./install-mac.sh           # accept connections from other machines
REFRESH_MINUTES=30 CRASH_HOURS=3 ./install-mac.sh
```

### Linux

Written for systemd distributions (Debian, Ubuntu, Fedora, Raspberry Pi OS 64-bit and similar). The server itself has been run on Linux; the installer script has not yet been tested on a real systemd machine, so please report any problems.

1. **Install the prerequisites:**
   ```bash
   # Debian / Ubuntu / Raspberry Pi OS
   sudo apt update && sudo apt install -y curl unzip git
   # Fedora
   sudo dnf install -y curl unzip git
   ```
2. **Install Node.js 18+.** Distribution packages are often too old, so check with `node --version`. If it's missing or below 18, use the official instructions at [nodejs.org/en/download](https://nodejs.org/en/download) (nvm, or NodeSource packages for Debian/Ubuntu).
3. **Clone:**
   ```bash
   cd ~
   git clone https://github.com/StuK359/ghostline-overwatch.git ghostline-server
   cd ghostline-server
   ```
4. **Add your keys** as in [Step 1c](#1c-how-to-use-the-keys) (optional).
5. **Install the service:**
   ```bash
   ./install-linux.sh
   ```
   This creates a systemd *user* service (`~/.config/systemd/user/ghostline.service`), enables it and starts it. It asks for your password once to run `loginctl enable-linger`, which lets the service run at boot and after you log out. It takes the same `PORT`, `HOST`, `REFRESH_MINUTES` and `CRASH_HOURS` options as the macOS installer.
6. **Open** [http://localhost:8077/](http://localhost:8077/). For a headless box, install with `HOST=0.0.0.0` and browse to `http://<that-machine's-IP>:8077/`. Open the port in your firewall if needed (for example `sudo ufw allow 8077/tcp`).

Useful commands:

```bash
systemctl --user status ghostline        # is it running?
systemctl --user restart ghostline
tail -f ~/ghostline-server/logs/ghostline.log
```

> **Using nvm?** The installer records the full path of the `node` it finds. If you later remove that Node version with nvm, run `./install-linux.sh` again.

### Docker (any OS)

Needs [Docker Desktop](https://docs.docker.com/get-started/get-docker/) or Docker Engine with the Compose plugin.

```bash
git clone https://github.com/StuK359/ghostline-overwatch.git ghostline-server
cd ghostline-server
cp .env.example .env          # then put your keys in .env (Step 1c), or leave them empty
docker compose up -d --build
```

Open [http://localhost:8077/](http://localhost:8077/).

- **Reachable from this computer only** by default. To accept connections from your network, change `"127.0.0.1:8077:8077"` to `"8077:8077"` in `docker-compose.yml`.
- **Logs:** `docker compose logs -f`. **Health:** `docker ps` shows `healthy` once the first refresh is done.
- **History is not kept across rebuilds.** The container keeps its data while it exists. `docker compose down` followed by `up` starts the history charts again, and market history starts again from the seed copy.

Without Compose:

```bash
docker build -t ghostline .
docker run -d --name ghostline --restart unless-stopped -p 127.0.0.1:8077:8077 \
  -e CF_RADAR_TOKEN=YOUR_CLOUDFLARE_TOKEN -e NASA_API_KEY=YOUR_NASA_KEY ghostline
```

### Windows

Use either option:

- **Docker Desktop** ([docs.docker.com](https://docs.docker.com/desktop/setup/install/windows-install/)): follow the [Docker](#docker-any-os) steps in PowerShell.
- **WSL 2** ([learn.microsoft.com/windows/wsl/install](https://learn.microsoft.com/en-us/windows/wsl/install)): install Ubuntu, then follow the [Linux](#linux) steps inside it. To use systemd, WSL needs it turned on; see [Microsoft's systemd guide](https://learn.microsoft.com/en-us/windows/wsl/systemd). Otherwise use `node server.js` in a WSL terminal. Windows browsers reach it at `http://localhost:8077/`.

### Just try it, no service

From the cloned folder, on any OS with Node 18+, curl and unzip:

```bash
node server.js                       # serves http://localhost:8077/ until you press Ctrl+C
node server.js --once                # runs both data refreshes once, prints the result, exits
PORT=9000 HOST=0.0.0.0 node server.js
```

`npm start` and `npm run once` do the same things.

---

## Step 3: Check that it works

1. **The page.** Open [http://localhost:8077/](http://localhost:8077/). Within about 20 seconds the top-left label reads `LIVE UPLINK · nn/33 FEEDS` and the panels fill in. Your browser fetches most feeds live. Aircraft, AP headlines, World Wire, Global Conflict and Cloudflare Radar arrive with the server's first snapshot, 1–3 minutes after start.
2. **The health check.** Open [http://localhost:8077/healthz](http://localhost:8077/healthz). For the first minute or two after a fresh install it returns HTTP 503 with `"healthy": false`, because no snapshot exists yet. Once the first refresh finishes it returns 200 with `"healthy": true` and the result of the last snapshot and market runs. It goes back to 503 if the snapshot is older than 2.5 refresh intervals, so any uptime monitor can watch this URL.
3. **The log** (`logs/ghostline.log`, or `docker compose logs`). Each refresh writes one line, for example:
   ```
   2026-12-16T23:53:21.676Z snapshot updated OK 34 feeds / FAILED 2: outage air / WROTE 163584 bytes in 75 s
   ```
   A few failed feeds is normal: public APIs have outages and rate limits, and a failed feed keeps its previous reading. A feed that fails for many runs in a row shows a streak, such as `neo (x6 in a row)`, and is worth a look. See [Troubleshooting](#troubleshooting).

---

## Using the deck

- **Layout.** By default the deck has five bays on a 10000 × 1600 stage: **The Net**, **The World**, **Sky + Ground**, **Crash Watch** (U.S. market stress) and **World Wire** (headlines).
- **Fitting the screen.** On a very wide display the whole deck fits. Otherwise it fits to the screen height and you pan sideways. The button in the bottom-right corner switches between the two.
- **Auto-pan.** The deck slowly pans left and right. Any click, tap, scroll or key press stops it, and it starts again after 60 seconds without input. It stays off if your system has *reduce motion* turned on.
- **Drill-down.** Click almost any panel title, row or reading to open a detail sheet with the source, history and a link to the original publisher.
- **Jet EWS.** Business jets in the air against a forecast, as a level from 1 to 5, from the [Apocalypse Early Warning System](https://ews.kylemcdonald.net/). Holiday travel can raise it. It isn't part of the heat index.
- **Reported outages.** Headlines that read like an outage (World Wire, AP, Wikipedia) appear in the event stream as `REPORTED` for 24 hours. They are matched on wording alone and are not measurements.
- **Optional Lola bays (6–8).** These show a separate local AI agent project, Lola, which this repository does not include. They are off by default. If you run Lola's status API, open `http://localhost:8077/?lola=1` (default address `http://127.0.0.1:8078`) or `?lola=http://host:port`. Your browser remembers the choice; `?lola=0` turns the bays off again.

---

## Configuration

All settings are optional environment variables. The installers write them into the service definition; for Docker, set them in `docker-compose.yml` or `.env`.

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8077` | Port to listen on |
| `HOST` | `127.0.0.1` (Docker: `0.0.0.0`) | Address to bind. `127.0.0.1` is this computer only; `0.0.0.0` accepts connections from other machines |
| `REFRESH_MINUTES` | `60` | Snapshot interval, minimum 10. The history charts assume roughly hourly; for a heavier refresh, consider the providers' rate limits first |
| `CRASH_HOURS` | `6` | Market-data interval, minimum 1. The underlying data is daily or monthly |
| `CF_RADAR_TOKEN` | none | Cloudflare Radar token ([Step 1a](#1a-cloudflare-radar-api-token)); or `bin/radar-token.txt` |
| `NASA_API_KEY` | `DEMO_KEY` | NASA key ([Step 1b](#1b-nasa-api-key)); or `bin/nasa-key.txt` |

To change a setting for an installed service, run the installer again with the new value, for example `PORT=9000 ./install-mac.sh`.

---

## Making it public

The server is read-only. It answers only `GET` and `HEAD`, serves only plain file names directly inside `public/`, and refuses everything else, including `../` and encoded-path tricks. Each viewer's browser fetches the live feeds itself, so viewers don't add load to your server or use up your IP address's rate limits.

Pick one of these:

1. **[Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/) (recommended).** No open ports, free HTTPS. For a quick test with a temporary `trycloudflare.com` address: install `cloudflared` ([releases](https://github.com/cloudflare/cloudflared/releases); on a Mac, `brew install cloudflared`), then run `cloudflared tunnel --url http://localhost:8077`. A permanent address needs your own domain on Cloudflare; follow the linked guide.
2. **[Tailscale Funnel](https://tailscale.com/kb/1223/funnel).** If you use Tailscale, `tailscale funnel 8077` publishes the deck at your machine's `ts.net` address.
3. **Router port forward.** Install with `HOST=0.0.0.0` and forward a router port to this machine's port 8077. This serves plain HTTP and reveals your home IP address, so use it only if the first two aren't options.

The optional Lola bays are safe to leave on when the deck is public. Each viewer's browser looks for Lola on *its own* computer and shows `LOLA OFFLINE` when it finds nothing, so your camera and microphone never pass through this server.

---

## Updating and uninstalling

**Update:**

```bash
cd ~/ghostline-server
git pull
./install-mac.sh        # or ./install-linux.sh; restarts the service. Docker: docker compose up -d --build
```

Updating keeps your keys, `data/`, `logs/`, the GDELT cache and the current `public/snapshot.js` and `public/crash.js`, because git ignores all of them.

**Uninstall:**

```bash
./uninstall-mac.sh      # or ./uninstall-linux.sh; Docker: docker compose down
```

This stops the server and removes the service. The folder stays where it is; delete it yourself if you want it gone.

---

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Installer: *"This folder is inside Desktop, Documents, Downloads or iCloud Drive"* | macOS won't let login services read those folders. Move the folder, e.g. `mv "$PWD" ~/ghostline-server`, then install from there |
| Installer: *"Port 8077 is already in use by: …"* | Another program, often a copy you started by hand with `node server.js`, holds the port. Stop it (for an old Ghostline: `kill $(lsof -tiTCP:8077 -sTCP:LISTEN)`) or install on another port: `PORT=9000 ./install-mac.sh` |
| Log repeats *"listen EADDRINUSE"* | Same as above: something else is on the port. Stop it and the service recovers within 30 seconds |
| *"Node.js is not installed"* or *"too old"* | Install or upgrade Node 18+ (`brew install node` on macOS; [nodejs.org](https://nodejs.org/en/download) elsewhere), then run the installer again |
| `/healthz` stays at 503 | Read `data/last-snapshot-failure.log`. *TOO FEW FEEDS* means fewer than 10 feeds answered, usually because there's no internet, a firewall or proxy is blocking outbound HTTPS, or DNS is failing. Fix the connection, then run `node server.js --once` to test |
| `outage` fails | Neither source answered: [IODA](https://ioda.inetintel.cc.gatech.edu/) is read first, and Cloudflare Radar traffic anomalies stand in when it fails, if you set a token. If it fails for many runs in a row, open the *Net outages* sheet for the feed's age, and test your token with the `curl` command in [Step 1a](#1a-cloudflare-radar-api-token) |
| `radar` fails, or the log says *radar: no token* | No Cloudflare token, a mistyped one, or one without the *Account · Radar · Read* permission. Test it as above |
| `neo` fails now and then | NASA's shared `DEMO_KEY` is rate-limited per IP address. Add your own key ([Step 1b](#1b-nasa-api-key)) |
| `air` fails | [OpenSky Network](https://opensky-network.org/) limits anonymous use and refuses many cloud servers. The server then samples aircraft around 59 major hubs from [adsb.fi](https://adsb.fi/) and [adsb.lol](https://adsb.lol/), which adds 1–2 minutes to a refresh and gives a lower, partial count. `air` fails only if all of them do; the panel keeps its last reading |
| `conflict` fails | GDELT publishes every 15 minutes and sometimes skips a file. Needs `unzip` |
| Market bay shows `COPY` with an age | Normal. It's reading `crash.js`, which refreshes every `CRASH_HOURS`. Its log line is `crash: …` |
| Market fetch: `FAILED n: …` | That source (FRED, multpl or FINRA) didn't answer. Held readings are kept, and the next run tries again |
| Fonts look plain | The page loads Chakra Petch and JetBrains Mono from Google Fonts. Offline, it falls back to matched local fonts |

---

## How it works

| Piece | What it does | How often |
| --- | --- | --- |
| Viewer's browser | Polls about 30 public feeds directly (USGS, NOAA, NASA, CISA, mempool, status pages, NWS, IODA, Tor, DShield and the rest), each on its own schedule, and draws the deck | Continuously while open |
| `server.js` | Serves `public/`, answers `/healthz`, and runs the two jobs below | Always on |
| `bin/refresh.js` | Fetches every feed with `curl` and writes `public/snapshot.js`: the first paint, the rolling history behind the charts, and the only source for feeds that browsers can't fetch directly (aircraft, AP headlines, the nine World Wire RSS feeds, GDELT conflict reports, Cloudflare Radar). Writes through a temporary file and a rename, so a half-written file is never served. Refuses to write anything if fewer than 10 feeds answer | Every `REFRESH_MINUTES` (60) |
| `bin/refresh.js`, conflict part | Downloads the last 24 hours of [GDELT](https://www.gdeltproject.org/) 2.0 event files into `bin/gdelt-cache/`, keeps armed-actor and heavy-weapons events, and builds the conflict hotspots and their weight in the heat index | Same run; only new 15-minute files after the first |
| `bin/crash-fetch.js` → `bin/crash-build.js` | Fetches ten market-stress indicators, appends only readings newer than those already held, checks every value, and rewrites `public/crash.js` | Every `CRASH_HOURS` (6) |
| `seed/crash.js` | Market history to start from. A fresh install copies it to `public/crash.js` so the Crash Watch bay is full immediately | First start only |

---

## Data sources

Each source belongs to its publisher and has its own terms of use. Please respect their rate limits; the defaults here are deliberately gentle.

**Earth and sky:** [USGS earthquakes](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php) · [NOAA Space Weather Prediction Center](https://www.swpc.noaa.gov/) (Kp index, scales, solar wind, magnetic field) · [Where the ISS at?](https://wheretheiss.at/) · [NASA EONET](https://eonet.gsfc.nasa.gov/) natural events · [NASA NeoWs](https://api.nasa.gov/) near-Earth objects · [Launch Library 2](https://thespacedevs.com/llapi) upcoming launches · [NWS active alerts](https://www.weather.gov/documentation/services-web-api) · [OpenSky Network](https://opensky-network.org/) aircraft, with [adsb.fi](https://adsb.fi/) and [adsb.lol](https://adsb.lol/) as fallback · [Apocalypse Early Warning System](https://ews.kylemcdonald.net/) by Kyle McDonald ([data and model](https://github.com/kylemcdonald/ews), MIT): business jets airborne against a forecast

**The net:** [CISA Known Exploited Vulnerabilities](https://www.cisa.gov/known-exploited-vulnerabilities-catalog) ([GitHub mirror](https://github.com/cisagov/kev-data)) · [SANS ISC / DShield](https://isc.sans.edu/api/) attack sources, ports and Infocon, located with [GeoJS](https://www.geojs.io/) · [Tor Onionoo](https://metrics.torproject.org/onionoo.html) · [mempool.space](https://mempool.space/docs/api) · [IODA](https://ioda.inetintel.cc.gatech.edu/) and [Cloudflare Radar](https://radar.cloudflare.com/outage-center) outages · Statuspage feeds for [Cloudflare](https://www.cloudflarestatus.com/), [GitHub](https://www.githubstatus.com/), [OpenAI](https://status.openai.com/), [Discord](https://discordstatus.com/), [Reddit](https://www.redditstatus.com/), [Dropbox](https://status.dropbox.com/), [DigitalOcean](https://status.digitalocean.com/), [Twilio](https://status.twilio.com/), [npm](https://status.npmjs.org/), [Atlassian](https://status.atlassian.com/)

**The world:** [GDELT 2.0](https://www.gdeltproject.org/) events · [Wikipedia Current Events](https://en.wikipedia.org/wiki/Portal:Current_events) · AP stories via [Google News RSS](https://news.google.com/) · World Wire RSS: [BBC World](https://www.bbc.com/news/world), [The Guardian](https://www.theguardian.com/world), [Al Jazeera](https://www.aljazeera.com/), [NPR World](https://www.npr.org/sections/world/), [DW](https://www.dw.com/en/), [France 24](https://www.france24.com/en/), [CBC World](https://www.cbc.ca/news/world), [ABC Australia](https://www.abc.net.au/news/world), [CNN World](https://edition.cnn.com/world)

**Markets:** [FRED](https://fred.stlouisfed.org/) (high-yield spread, jobless claims, unemployment, 10-year Treasury, VIX, Brent crude, CPI, S&P 500) · [multpl](https://www.multpl.com/shiller-pe) (Shiller CAPE) · [FINRA margin statistics](https://www.finra.org/rules-guidance/key-topics/margin-accounts/margin-statistics)

---

## Files

```
server.js              web server and scheduler (no dependencies)
bin/refresh.js         feed snapshot builder
bin/crash-fetch.js     market-data fetcher
bin/crash-build.js     market-data checker and packager
public/                the deck: index.html, hud-kit.js/.css (ORBIT / HUD-KIT components), drill.js, market.js,
                       conflict.js, wire.js, lola.js (optional bays)
seed/crash.js          starting market history
install-mac.sh, uninstall-mac.sh       macOS launch agent
install-linux.sh, uninstall-linux.sh   Linux systemd user service
Dockerfile, docker-compose.yml, .env.example
docs/screenshot.png

Created at run time (git-ignored):
public/snapshot.js, public/crash.js, data/, logs/, bin/gdelt-cache/
bin/radar-token.txt, bin/nasa-key.txt, .env    ← your keys
```

---

## Caveats

- **Not investment advice.** Crash Watch compares public indicators against fixed thresholds. It doesn't predict anything.
- **Global Conflict is machine-coded from news.** A hotspot means "reported here", not a verified incident. The drill-down sheets explain the method and its limits.
- **Market sources can lag.** FRED's VIX and Brent series can trail CBOE and EIA by a day. A month the source never published (for example, a missing CPI month) is skipped rather than estimated.
- **Nothing is ever estimated.** A feed that fails keeps its last real reading and shows its age.

---

## License

[MIT](LICENSE) © 2026 StuK359. The data each feed returns belongs to its publisher and is subject to that publisher's terms; see [Data sources](#data-sources).
