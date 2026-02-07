const express = require("express");
const app = express();

const OWNER = "OzanYDZ51";
const REPOS = {
  game: "SpaceGame",
  launcher: "SpaceGameLauncher",
};

// --- Cache ---
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes
let cache = { data: null, ts: 0 };

async function fetchLatestRelease(repo) {
  const url = `https://api.github.com/repos/${OWNER}/${repo}/releases/latest`;
  const headers = { "User-Agent": "SpaceGameServer/1.0" };
  if (process.env.GITHUB_TOKEN) {
    headers["Authorization"] = `token ${process.env.GITHUB_TOKEN}`;
  }

  const res = await fetch(url, { headers });
  if (!res.ok) return null;

  const data = await res.json();
  const version = data.tag_name.replace(/^v/, "");
  const assets = data.assets.map((a) => ({
    name: a.name,
    url: a.browser_download_url,
    size: a.size,
  }));

  return { version, assets };
}

async function getVersions() {
  if (cache.data && Date.now() - cache.ts < CACHE_TTL) {
    return cache.data;
  }

  const [game, launcher] = await Promise.all([
    fetchLatestRelease(REPOS.game).catch(() => null),
    fetchLatestRelease(REPOS.launcher).catch(() => null),
  ]);

  const result = {
    game: game
      ? {
          version: game.version,
          download_url:
            game.assets.find((a) => a.name.endsWith(".zip"))?.url || null,
          size:
            game.assets.find((a) => a.name.endsWith(".zip"))?.size || 0,
        }
      : null,
    launcher: launcher
      ? {
          version: launcher.version,
          download_url:
            launcher.assets.find((a) => a.name.endsWith(".exe"))?.url || null,
          size:
            launcher.assets.find((a) => a.name.endsWith(".exe"))?.size || 0,
        }
      : null,
  };

  cache = { data: result, ts: Date.now() };
  return result;
}

// --- CORS ---
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  next();
});

// --- Routes ---

// Main update endpoint - launcher calls this on startup
app.get("/api/updates", async (req, res) => {
  try {
    const versions = await getVersions();
    res.json(versions);
  } catch (err) {
    console.error("Error fetching versions:", err.message);
    res.status(500).json({ error: "Failed to fetch update info" });
  }
});

// Force cache refresh (useful after a new release)
app.post("/api/refresh", async (req, res) => {
  cache = { data: null, ts: 0 };
  try {
    const versions = await getVersions();
    res.json({ refreshed: true, versions });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Health check (Railway uses this)
app.get("/health", (req, res) => {
  res.json({ status: "ok", uptime: process.uptime() });
});

// --- Start ---
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`SpaceGame update server running on port ${PORT}`);
});
