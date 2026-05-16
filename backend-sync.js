(() => {
  const isLocalHost = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  const apiBase = isLocalHost ? `http://${window.location.hostname}:8000` : null;
  const documentKeys = ["teams", "players", "games", "gamecast", "boxScores", "articles", "trending", "gameMetrics", "gameShots"];
  let cachedSupabaseClient = null;
  let cachedSupabaseKey = "";

  function normalizeSupabaseUrl(url) {
    const value = String(url || "").trim();
    if (!value) return "";
    return value.replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/g, "");
  }

  function readConfig() {
    const explicit = window.SSN_SUPABASE_CONFIG || {};
    let stored = {};
    try {
      stored = JSON.parse(localStorage.getItem("ssnSupabaseConfig") || "{}");
    } catch (_) {
      stored = {};
    }

    return {
      url: normalizeSupabaseUrl(explicit.url || stored.url || localStorage.getItem("ssnSupabaseUrl") || ""),
      anonKey: explicit.anonKey || stored.anonKey || localStorage.getItem("ssnSupabaseAnonKey") || ""
    };
  }

  function getSupabaseClient() {
    const config = readConfig();
    const cacheKey = `${config.url}::${config.anonKey}`;
    if (!config.url || !config.anonKey || !window.supabase) {
      cachedSupabaseClient = null;
      cachedSupabaseKey = "";
      return null;
    }

    if (cachedSupabaseClient && cachedSupabaseKey === cacheKey) {
      return cachedSupabaseClient;
    }

    cachedSupabaseClient = window.supabase.createClient(config.url, config.anonKey);
    cachedSupabaseKey = cacheKey;
    return cachedSupabaseClient;
  }

  function hasSupabaseConfig() {
    const config = readConfig();
    return Boolean(config.url && config.anonKey && window.supabase);
  }

  function getWriteToken() {
    try {
      return localStorage.getItem("ssnWriteToken") || "";
    } catch (_) {
      return "";
    }
  }

  async function request(path, options = {}) {
    if (!apiBase) {
      throw new Error("Backend API is unavailable for this host.");
    }

    const headers = new Headers(options.headers || {});
    if (!headers.has("Content-Type") && options.body) {
      headers.set("Content-Type", "application/json");
    }

    const token = getWriteToken();
    if (token) {
      headers.set("x-ssn-write-token", token);
    }

    const response = await fetch(`${apiBase}${path}`, {
      ...options,
      headers
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(text || `Request failed: ${response.status}`);
    }

    if (response.status === 204) {
      return null;
    }

    return response.json();
  }

  async function readJson(path, fallback) {
    try {
      const response = await fetch(path, { cache: "no-store" });
      if (!response.ok) return fallback;
      return response.json();
    } catch (_) {
      return fallback;
    }
  }

  async function localBootstrap() {
    const [teams, players, games, gamecast, boxScores, articles, trending] = await Promise.all([
      readJson("data/teams.json", []),
      readJson("data/players.json", []),
      readJson("data/games.json", []),
      readJson("data/gamecast.json", {}),
      readJson("data/boxscores.json", {}),
      readJson("data/articles.json", []),
      readJson("data/trending.json", [])
    ]);

    return { teams, players, games, gamecast, boxScores, articles, trending, gameMetrics: {}, gameShots: {} };
  }

  async function ensureSupabaseSession() {
    const supabaseClient = getSupabaseClient();
    if (!supabaseClient) return;

    const sessionResult = await supabaseClient.auth.getSession();
    if (sessionResult.data.session) return;

    const email = window.prompt("Operator email");
    if (!email) throw new Error("Supabase operator sign-in cancelled.");

    const password = window.prompt("Operator password");
    if (!password) throw new Error("Supabase operator sign-in cancelled.");

    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }

  async function getSupabaseSession() {
    const supabaseClient = getSupabaseClient();
    if (!supabaseClient) return null;
    const sessionResult = await supabaseClient.auth.getSession();
    return sessionResult.data.session || null;
  }

  function isOperatorProtectionEnabled() {
    return !isLocalHost && hasSupabaseConfig();
  }

  async function hasOperatorSession() {
    const session = await getSupabaseSession();
    return Boolean(session);
  }

  async function supabaseBootstrap() {
    const supabaseClient = getSupabaseClient();
    if (!supabaseClient) {
      throw new Error("Supabase is not configured.");
    }

    const { data, error } = await supabaseClient.from("ssn_documents").select("key,payload");
    if (error) throw error;

    if (!data || data.length === 0) {
      return localBootstrap();
    }

    const payload = {};
    data.forEach((row) => {
      payload[row.key] = row.payload;
    });

    const fallback = await localBootstrap();
    return { ...fallback, ...payload };
  }

  async function upsertSupabaseDocuments(documents) {
    const supabaseClient = getSupabaseClient();
    if (!supabaseClient) {
      throw new Error("Supabase is not configured.");
    }

    await ensureSupabaseSession();
    const rows = Object.entries(documents)
      .filter(([key]) => documentKeys.includes(key))
      .map(([key, payload]) => ({ key, payload }));

    if (!rows.length) return { ok: true };

    const { error } = await supabaseClient.from("ssn_documents").upsert(rows, { onConflict: "key" });
    if (error) throw error;
    return { ok: true };
  }

  async function pushSupabaseBoxScores(gameId, rows) {
    const snapshot = await supabaseBootstrap();
    const boxScores = snapshot.boxScores || {};
    const games = Array.isArray(snapshot.games) ? snapshot.games : [];
    boxScores[gameId] = rows;

    const updatedGames = games.map((game) => {
      if (game.id !== gameId) return game;
      const topPts = [...rows].sort((a, b) => (b.pts || 0) - (a.pts || 0))[0];
      const topReb = [...rows].sort((a, b) => (b.reb || 0) - (a.reb || 0))[0];
      if (!topPts || !topReb) return game;
      return {
        ...game,
        leaders: `${topPts.player || topPts.playerId} ${topPts.pts || 0} PTS, ${topReb.player || topReb.playerId} ${topReb.reb || 0} REB`
      };
    });

    return upsertSupabaseDocuments({ boxScores, games: updatedGames });
  }

  function connectWebSocket(onMessage) {
    const supabaseClient = getSupabaseClient();
    if (supabaseClient) {
      const channel = supabaseClient
        .channel("ssn-live-documents")
        .on("postgres_changes", { event: "*", schema: "public", table: "ssn_documents" }, (payload) => {
          onMessage({ type: "state_changed", scope: "supabase", payload });
        })
        .subscribe();

      return {
        close() {
          supabaseClient.removeChannel(channel);
        },
        addEventListener() {}
      };
    }

    if (!apiBase) return null;

    const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${wsProtocol}//${window.location.hostname}:8000/ws/live`;
    const socket = new WebSocket(wsUrl);

    socket.addEventListener("message", (event) => {
      try {
        const payload = JSON.parse(event.data);
        onMessage(payload);
      } catch (_) {
        onMessage({ type: "raw", payload: event.data });
      }
    });

    return socket;
  }

  async function diagnose() {
    const config = readConfig();
    const supabaseClient = getSupabaseClient();
    const diagnosis = {
      host: window.location.host,
      apiBase,
      mode: supabaseClient ? "supabase" : "fastapi",
      enabled: Boolean(supabaseClient || apiBase),
      hasSupabaseLibrary: Boolean(window.supabase),
      hasSupabaseUrl: Boolean(config.url),
      hasSupabaseAnonKey: Boolean(config.anonKey),
      supabaseUrlPreview: config.url ? `${config.url.slice(0, 40)}${config.url.length > 40 ? "..." : ""}` : "",
      sessionEmail: null,
      tableReachable: false,
      rowCount: null,
      error: null
    };

    if (!supabaseClient) {
      return diagnosis;
    }

    try {
      const sessionResult = await supabaseClient.auth.getSession();
      diagnosis.sessionEmail = sessionResult.data.session?.user?.email || null;

      const { count, error } = await supabaseClient
        .from("ssn_documents")
        .select("key", { count: "exact", head: true });

      if (error) throw error;
      diagnosis.tableReachable = true;
      diagnosis.rowCount = count ?? 0;
    } catch (error) {
      diagnosis.error = error?.message || String(error);
    }

    return diagnosis;
  }

  window.SSNBackend = {
    apiBase,
    get mode() {
      return hasSupabaseConfig() ? "supabase" : "fastapi";
    },
    get enabled() {
      return Boolean(hasSupabaseConfig() || apiBase);
    },
    request,
    connectWebSocket,
    diagnose,
    isOperatorProtectionEnabled,
    hasOperatorSession,
    getSession: getSupabaseSession,
    requireOperatorSession: ensureSupabaseSession,
    bootstrap() {
      if (hasSupabaseConfig()) return supabaseBootstrap();
      return request("/api/bootstrap");
    },
    pushSnapshot(snapshot) {
      if (hasSupabaseConfig()) return upsertSupabaseDocuments(snapshot);
      return request("/api/live/snapshot", {
        method: "POST",
        body: JSON.stringify(snapshot)
      });
    },
    pushBoxScores(gameId, rows) {
      if (hasSupabaseConfig()) return pushSupabaseBoxScores(gameId, rows);
      return request(`/api/boxscores/${encodeURIComponent(gameId)}`, {
        method: "POST",
        body: JSON.stringify({ rows })
      });
    },
    pushAdminContent(payload) {
      if (hasSupabaseConfig()) return upsertSupabaseDocuments(payload);
      return request("/api/admin/content", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    health() {
      return request("/health");
    }
  };
})();
