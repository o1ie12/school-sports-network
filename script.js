const storage = {
  profileKey: "schoolProfile",
  followedPlayersKey: "followedPlayers",
  followedTeamsKey: "followedTeams",
  adminDataKey: "schoolSportsAdminData",
  gameStateKey: "gameState"
};

const DATA_PATHS = {
  teams: "data/teams.json",
  players: "data/players.json",
  games: "data/games.json",
  gamecast: "data/gamecast.json",
  boxScores: "data/boxscores.json",
  articles: "data/articles.json",
  trending: "data/trending.json"
};

const FALLBACK_DATA = {
  teams: [
    { id: "MAT", name: "Broncos", city: "MAT", conference: "School Basketball" },
    { id: "TIG", name: "Tigers", city: "Taipei Academy", conference: "School Basketball" }
  ],
  players: [
    {
      id: "p1",
      name: "Austin Dam",
      teamId: "MAT",
      position: "PG",
      height: "6'0\"",
      weight: "167 lbs",
      country: "United States, Vietnam, Taiwan",
      points: 24.8,
      rebounds: 7.2,
      assists: 8.1,
      recentGames: [{ game: "TIG", pts: 27, reb: 8, ast: 9 }],
      teammates: []
    }
  ],
  games: [
    {
      id: "g1",
      league: "School Basketball",
      status: "Scheduled",
      gameStatus: "Scheduled",
      timeRemaining: "12:00",
      live: false,
      away: { teamId: "TIG", team: "Taipei Academy Tigers", score: 0 },
      home: { teamId: "MAT", team: "MAT Broncos", score: 0 },
      leaders: ""
    }
  ],
  gamecast: { g1: ["Live gamecast sample event"] },
  boxScores: {
    g1: [{ playerId: "p1", player: "Austin Dam", teamId: "MAT", pts: 0, reb: 0, ast: 0, min: 0 }]
  },
  articles: [
    {
      id: "a1",
      title: "Welcome to School Sports Network",
      author: "Staff",
      time: "now",
      summary: "Starter article content loaded from fallback data.",
      body: "Data file loading failed, so fallback data is shown.",
      playerId: "p1",
      teamId: "MAT"
    }
  ],
  trending: [{ id: "t1", title: "School sports updates", type: "topic" }]
};

const state = {
  statMetric: "points",
  showAdvancedStats: false,
  backendMode: false,
  backendSocket: null,
  profile: readJsonLocal(storage.profileKey, null),
  followedPlayers: readJsonLocal(storage.followedPlayersKey, []),
  followedTeams: readJsonLocal(storage.followedTeamsKey, []),
  teams: [],
  players: [],
  games: [],
  gamecast: {},
  boxScores: {},
  gameMetrics: {},
  gameShots: {},
  articles: [],
  trending: []
};

const els = {
  root: document.getElementById("page-root"),
  topGames: document.getElementById("top-games"),
  followedPlayers: document.getElementById("followed-players"),
  followedTeams: document.getElementById("followed-teams"),
  trendingList: document.getElementById("trending-list"),
  profileCard: document.getElementById("profile-card"),
  profileDialog: document.getElementById("profile-dialog"),
  profileForm: document.getElementById("profile-form"),
  navLinks: Array.from(document.querySelectorAll(".nav-link")),
  adminNav: document.querySelector("[data-admin-nav]"),
  clock: document.getElementById("clock")
};

const topicDescriptions = {
  t1: "Deadline deals and rumors update across leagues.",
  t2: "Status changes and return timelines for key players.",
  t3: "Breakout first-year players with big impact games.",
  t4: "Weekly ranking movement and biggest risers."
};

async function init() {
  bindGlobalEvents();
  await loadAppData();
  await refreshOperatorChrome();
  if (!state.backendMode) {
    applyGameStateFromStorage();
  }
  if (!state.profile) {
    openProfileDialog();
  }
  tickClock();
  setInterval(tickClock, 1000);
  if (state.backendMode) {
    subscribeBackendUpdates();
  } else {
    setInterval(simulateLive, 10000);
  }
  renderChrome();
  route();
}

async function refreshOperatorChrome() {
  if (!(els.adminNav instanceof HTMLElement)) return;

  if (!window.SSNBackend?.isOperatorProtectionEnabled?.()) {
    els.adminNav.hidden = false;
    return;
  }

  try {
    els.adminNav.hidden = !(await window.SSNBackend.hasOperatorSession());
  } catch (_) {
    els.adminNav.hidden = true;
  }
}

function bindGlobalEvents() {
  window.addEventListener("hashchange", route);
  window.addEventListener("storage", handleExternalStorageSync);

  document.body.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;

    if (target.matches("[data-admin-game-select]")) {
      syncAdminGameForm(target.value);
      syncAdminPlayerSelectors(target.value);
      syncAdminMetricsForm(target.value);
      return;
    }

    if (target.matches("[data-admin-player-select]")) {
      const gameSelect = document.getElementById("admin-game-select");
      const gameId = gameSelect instanceof HTMLSelectElement ? gameSelect.value : "";
      syncAdminPlayerStatForm(gameId, target.value);
    }
  });

  els.profileForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(els.profileForm);
    state.profile = {
      name: String(formData.get("name") || "Student Fan"),
      favoritePlayer: String(formData.get("favoritePlayer") || ""),
      favoriteTeam: String(formData.get("favoriteTeam") || "")
    };
    localStorage.setItem(storage.profileKey, JSON.stringify(state.profile));
    if (els.profileDialog && typeof els.profileDialog.close === "function") {
      els.profileDialog.close();
    }
    renderProfileCard();
  });

  document.body.addEventListener("click", async (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;

    if (target.matches("[data-follow-player]")) {
      toggleFollow(state.followedPlayers, storage.followedPlayersKey, target.dataset.followPlayer);
      renderChrome();
      route();
      return;
    }

    if (target.matches("[data-follow-team]")) {
      toggleFollow(state.followedTeams, storage.followedTeamsKey, target.dataset.followTeam);
      renderChrome();
      route();
      return;
    }

    if (target.matches("[data-edit-profile]")) {
      openProfileDialog();
      return;
    }

    if (target.matches("[data-stat]")) {
      state.statMetric = target.dataset.stat || "points";
      route();
      return;
    }

    if (target.matches("[data-toggle-advanced-stats]")) {
      state.showAdvancedStats = !state.showAdvancedStats;
      if (!state.showAdvancedStats && ["blocks", "steals", "turnovers"].includes(state.statMetric)) {
        state.statMetric = "points";
      }
      route();
      return;
    }

    if (target.matches("[data-admin-save]")) {
      handleAdminSave();
      return;
    }

    if (target.matches("[data-admin-save-game]")) {
      handleAdminGameSave();
      return;
    }

    if (target.matches("[data-admin-save-playerstats]")) {
      handleAdminPlayerStatsSave();
      return;
    }

    if (target.matches("[data-admin-save-metrics]")) {
      handleAdminMetricsSave();
      return;
    }

    if (target.matches("[data-admin-download-stats]")) {
      handleAdminDownloadStatsSheet();
      return;
    }

    if (target.matches("[data-admin-reset-sim]")) {
      handleResetSimulation();
      return;
    }

    if (target.matches("[data-admin-reset]")) {
      localStorage.removeItem(storage.adminDataKey);
      await loadAppData();
      applyGameStateFromStorage();
      renderChrome();
      renderAdmin("Reset to `data/*.json` defaults.", false);
      return;
    }
  });
}

async function loadAppData() {
  if (window.SSNBackend?.enabled) {
    try {
      const remote = await window.SSNBackend.bootstrap();
      state.backendMode = true;
      setStateData(remote);
      return;
    } catch (error) {
      console.warn("SSN backend unavailable, falling back to local data.", error);
    }
  }

  state.backendMode = false;
  const base = await fetchBaseData();
  const override = readJsonLocal(storage.adminDataKey, {});
  setStateData({ ...base, ...override });
}

async function handleExternalStorageSync(event) {
  if (state.backendMode) {
    return;
  }

  if (!event || (event.key !== storage.adminDataKey && event.key !== storage.gameStateKey)) {
    return;
  }

  await loadAppData();
  applyGameStateFromStorage();
  renderChrome();

  if (!location.hash.startsWith("#/admin")) {
    route();
  }
}

async function fetchBaseData() {
  try {
    const [teams, players, games, gamecast, boxScores, articles, trending] = await Promise.all([
      fetchJson(DATA_PATHS.teams),
      fetchJson(DATA_PATHS.players),
      fetchJson(DATA_PATHS.games),
      fetchJson(DATA_PATHS.gamecast),
      fetchJson(DATA_PATHS.boxScores),
      fetchJson(DATA_PATHS.articles),
      fetchJson(DATA_PATHS.trending)
    ]);

    return { teams, players, games, gamecast, boxScores, articles, trending, gameMetrics: {}, gameShots: {} };
  } catch (_) {
    return deepCopy({ ...FALLBACK_DATA, gameMetrics: {}, gameShots: {} });
  }
}

function setStateData(data) {
  state.teams = Array.isArray(data.teams) ? data.teams : [];
  state.players = Array.isArray(data.players) ? data.players : [];
  state.games = (Array.isArray(data.games) ? data.games : []).map((game) => normalizeGame(game));
  state.gamecast = isRecord(data.gamecast) ? data.gamecast : {};
  state.boxScores = normalizeBoxScores(data.boxScores);
  state.gameMetrics = normalizeGameMetrics(data.gameMetrics);
  state.gameShots = normalizeGameShots(data.gameShots);
  state.articles = Array.isArray(data.articles) ? data.articles : [];
  state.trending = Array.isArray(data.trending) ? data.trending : [];
}

function normalizeBoxScores(raw) {
  if (!isRecord(raw)) return {};
  const next = {};
  Object.entries(raw).forEach(([gameId, rows]) => {
    if (!Array.isArray(rows)) return;
    next[gameId] = rows.map((row) => normalizeBoxScoreRow(row));
  });
  return next;
}

function normalizeBoxScoreRow(row) {
  return {
    playerId: row.playerId || "",
    player: row.player || "Unknown",
    teamId: row.teamId || "",
    min: toNonNegativeInt(row.min, 0),
    pts: toNonNegativeInt(row.pts, 0),
    reb: toNonNegativeInt(row.reb, 0),
    ast: toNonNegativeInt(row.ast, 0),
    stl: toNonNegativeInt(row.stl, 0),
    blk: toNonNegativeInt(row.blk, 0),
    tov: toNonNegativeInt(row.tov, 0),
    pf: toNonNegativeInt(row.pf, 0),
    plusMinus: toSignedNumber(row.plusMinus, 0),
    fgPct: toPercentNumber(row.fgPct, 0),
    threePct: toPercentNumber(row.threePct, 0),
    ftPct: toPercentNumber(row.ftPct, 0),
    tsPct: toPercentNumber(row.tsPct, 0),
    usg: toPercentNumber(row.usg, 0)
  };
}

function normalizeGameMetrics(raw) {
  if (!isRecord(raw)) return {};
  const next = {};
  Object.entries(raw).forEach(([gameId, metric]) => {
    next[gameId] = normalizeSingleGameMetric(metric);
  });
  return next;
}

function normalizeSingleGameMetric(metric) {
  const safe = isRecord(metric) ? metric : {};
  return {
    home: normalizeTeamMetricSide(safe.home),
    away: normalizeTeamMetricSide(safe.away)
  };
}

function normalizeGameShots(raw) {
  if (!isRecord(raw)) return {};
  const next = {};
  Object.entries(raw).forEach(([gameId, shots]) => {
    if (!Array.isArray(shots)) return;
    next[gameId] = shots
      .map((shot) => normalizeSingleShot(shot))
      .filter((shot) => shot !== null);
  });
  return next;
}

function normalizeSingleShot(shot) {
  if (!isRecord(shot)) return null;
  const x = toNumber(shot.x, -1);
  const y = toNumber(shot.y, -1);
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  return {
    x,
    y,
    made: Boolean(shot.made),
    quarter: toNonNegativeInt(shot.quarter, 1),
    time: typeof shot.time === "string" ? shot.time : "",
    playerId: typeof shot.playerId === "string" ? shot.playerId : "",
    player: typeof shot.player === "string" ? shot.player : ""
  };
}

function normalizeTeamMetricSide(side) {
  const safe = isRecord(side) ? side : {};
  return {
    offRtg: toNumber(safe.offRtg, 0),
    defRtg: toNumber(safe.defRtg, 0),
    pace: toNumber(safe.pace, 0),
    netRtg: toNumber(safe.netRtg, 0)
  };
}

function fetchJson(path) {
  return fetch(path, { cache: "no-store" }).then((response) => {
    if (!response.ok) {
      throw new Error(`Failed to load ${path}`);
    }
    return response.json();
  });
}

function applyGameStateFromStorage() {
  if (state.backendMode) {
    return;
  }

  const saved = readJsonLocal(storage.gameStateKey, null);

  if (isRecord(saved) && Object.keys(saved).length > 0) {
    state.games = state.games.map((game) => {
      const snap = saved[game.id];
      if (!isRecord(snap)) return normalizeGame(game);

      return normalizeGame({
        ...game,
        gameStatus: snap.gameStatus || game.gameStatus || "Scheduled",
        currentQuarter: toNonNegativeInt(snap.currentQuarter, game.currentQuarter || 1),
        quarterLen: toNonNegativeInt(snap.quarterLen, game.quarterLen || 12),
        timeRemaining: typeof snap.timeRemaining === "string" ? snap.timeRemaining : game.timeRemaining,
        away: {
          ...game.away,
          teamId: snap.awayTeamId || game.away?.teamId,
          score: toNonNegativeInt(snap.awayScore, game.away?.score ?? 0),
          fouls: toNonNegativeInt(snap.awayFouls, game.away?.fouls ?? 0),
          timeouts: toNonNegativeInt(snap.awayTimeouts, game.away?.timeouts ?? 0)
        },
        home: {
          ...game.home,
          teamId: snap.homeTeamId || game.home?.teamId,
          score: toNonNegativeInt(snap.homeScore, game.home?.score ?? 0),
          fouls: toNonNegativeInt(snap.homeFouls, game.home?.fouls ?? 0),
          timeouts: toNonNegativeInt(snap.homeTimeouts, game.home?.timeouts ?? 0)
        }
      });
    });
    return;
  }

  state.games = state.games.map((game) => resetGameForNewSimulation(game));
  persistGameState();
}

function subscribeBackendUpdates() {
  if (!window.SSNBackend?.enabled || state.backendSocket) {
    return;
  }

  const socket = window.SSNBackend.connectWebSocket(async (payload) => {
    if (!payload || (payload.type !== "state_changed" && payload.type !== "connected")) {
      return;
    }

    await loadAppData();
    renderChrome();
    route();
  });

  if (!socket) {
    return;
  }

  state.backendSocket = socket;
  socket.addEventListener("close", () => {
    state.backendSocket = null;
    window.setTimeout(() => {
      if (state.backendMode) {
        subscribeBackendUpdates();
      }
    }, 1500);
  });
}

function resetGameForNewSimulation(game) {
  return normalizeGame({
    ...game,
    gameStatus: "Scheduled",
    timeRemaining: "12:00",
    away: { ...game.away, score: 0 },
    home: { ...game.home, score: 0 }
  });
}

function route() {
  if (!location.hash) {
    location.hash = "#/home";
    return;
  }

  highlightNav();
  const [path] = location.hash.slice(1).split("?");
  const segments = path.split("/").filter(Boolean);

  if (segments[0] === "home") return renderHome();
  if (segments[0] === "games" && segments.length === 1) return renderGames();

  if (segments[0] === "game" && segments[1]) {
    const gameId = segments[1];
    const sub = segments[2] || "summary";
    if (sub === "gamecast") return renderGamecast(gameId);
    if (sub === "boxscore") return renderBoxScore(gameId);
    return renderGameSummary(gameId);
  }

  if (segments[0] === "players" && segments.length === 1) return renderPlayers();
  if (segments[0] === "player" && segments[1]) return renderPlayerDetails(segments[1]);

  if (segments[0] === "teams" && segments.length === 1) return renderTeams();
  if (segments[0] === "team" && segments[1]) return renderTeamDetails(segments[1]);

  if (segments[0] === "articles" && segments.length === 1) return renderArticles();
  if (segments[0] === "article" && segments[1]) return renderArticle(segments[1]);

  if (segments[0] === "stats") return renderStats();
  if (segments[0] === "trending") return renderTrendingPage();
  if (segments[0] === "topic" && segments[1]) return renderTopic(segments[1]);
  if (segments[0] === "admin") {
    renderAdminRoute();
    return;
  }

  renderNotFound();
}

async function renderAdminRoute() {
  if (!window.SSNBackend?.isOperatorProtectionEnabled?.()) {
    renderAdmin();
    return;
  }

  els.root.innerHTML = `
    <section class="card">
      <div class="page-head"><h1>Operator Access</h1><p class="subtle">Checking your operator session.</p></div>
    </section>
  `;

  try {
    if (!(await window.SSNBackend.hasOperatorSession())) {
      await window.SSNBackend.requireOperatorSession();
    }

    await refreshOperatorChrome();
    renderAdmin();
  } catch (error) {
    await refreshOperatorChrome();
    renderOperatorAccessDenied(error instanceof Error ? error.message : "Operator sign-in is required.");
  }
}

function renderOperatorAccessDenied(message) {
  els.root.innerHTML = `
    <section class="card">
      <div class="page-head"><h1>Operator Access Required</h1><p class="subtle">This area is only available to signed-in operators.</p></div>
      <p>${escapeHtml(message)}</p>
      <div class="chips">
        <a class="chip" href="#/home">Back to Home</a>
        <a class="chip" href="#/games">View Games</a>
      </div>
    </section>
  `;
}

function renderChrome() {
  renderTopGames();
  renderProfileCard();
  renderFollowedLists();
  renderSidebarTrending();
}

function highlightNav() {
  const hash = location.hash.slice(1);
  els.navLinks.forEach((link) => {
    const match = link.dataset.match || "";
    link.classList.toggle("active", hash.startsWith(match));
  });
}

function renderTopGames() {
  if (!state.games.length) {
    els.topGames.innerHTML = "<p class='subtle'>No games loaded.</p>";
    return;
  }

  els.topGames.innerHTML = state.games
    .map(
      (game) => `
      <article class="strip-game">
        <a href="#/game/${game.id}" class="strip-top">
          <span class="live-chip">${escapeHtml(game.gameStatus === "Final" ? "FINAL" : game.gameStatus === "Live" ? "LIVE" : "SCHED")}</span>
          <span class="status">${escapeHtml(game.status || "")}</span>
        </a>
        <a href="#/team/${game.away?.teamId || ""}" class="score-row"><span>${escapeHtml(game.away?.team || "Away")}</span><strong>${game.away?.score ?? 0}</strong></a>
        <a href="#/team/${game.home?.teamId || ""}" class="score-row"><span>${escapeHtml(game.home?.team || "Home")}</span><strong>${game.home?.score ?? 0}</strong></a>
        <div class="hover-actions">
          <a class="action-btn" href="#/game/${game.id}/gamecast">Gamecast</a>
          <a class="action-btn" href="#/game/${game.id}/boxscore">Box Score</a>
        </div>
      </article>
    `
    )
    .join("");
}

function renderProfileCard() {
  if (!state.profile) {
    els.profileCard.innerHTML = `
      <h3>No profile yet</h3>
      <p class="subtle">Create your profile to personalize the feed.</p>
      <button data-edit-profile type="button">Create Profile</button>
    `;
    return;
  }

  els.profileCard.innerHTML = `
    <h3>${escapeHtml(state.profile.name)}</h3>
    <p class="subtle">Favorite player: ${escapeHtml(state.profile.favoritePlayer)}</p>
    <p class="subtle">Favorite team: ${escapeHtml(state.profile.favoriteTeam)}</p>
    <button data-edit-profile type="button">Edit Profile</button>
  `;
}

function renderFollowedLists() {
  const followedPlayers = state.players.filter((player) => state.followedPlayers.includes(player.id));
  els.followedPlayers.innerHTML = followedPlayers.length
    ? followedPlayers
        .map(
          (player) =>
            `<li><a href="#/player/${player.id}">${escapeHtml(player.name)} <span class="subtle">(${escapeHtml(player.teamId || "")})</span></a></li>`
        )
        .join("")
    : "<li><span class='subtle'>No followed players yet.</span></li>";

  const followedTeams = state.teams.filter((team) => state.followedTeams.includes(team.id));
  els.followedTeams.innerHTML = followedTeams.length
    ? followedTeams
        .map((team) => `<li><a href="#/team/${team.id}">${escapeHtml(team.city || "")} ${escapeHtml(team.name || "")}</a></li>`)
        .join("")
    : "<li><span class='subtle'>No followed teams yet.</span></li>";
}

function renderSidebarTrending() {
  els.trendingList.innerHTML = state.trending.length
    ? state.trending
        .map((item) => `<li><a href="#/topic/${item.id}">${escapeHtml(item.title || "Topic")}</a></li>`)
        .join("")
    : "<li><span class='subtle'>No trending topics.</span></li>";
}

function roundToOne(value) {
  return Math.round(value * 10) / 10;
}

function getPlayerSeasonAveragesMap() {
  const totals = {};

  Object.values(state.boxScores).forEach((rows) => {
    if (!Array.isArray(rows)) return;
    const countedInGame = new Set();

    rows.forEach((rawRow) => {
      const row = normalizeBoxScoreRow(rawRow);
      const playerId = row.playerId;
      if (!playerId) return;

      if (!totals[playerId]) {
        totals[playerId] = { games: 0, points: 0, rebounds: 0, assists: 0, blocks: 0, steals: 0, turnovers: 0 };
      }

      totals[playerId].points += row.pts;
      totals[playerId].rebounds += row.reb;
      totals[playerId].assists += row.ast;
      totals[playerId].blocks += row.blk;
      totals[playerId].steals += row.stl;
      totals[playerId].turnovers += row.tov;

      if (!countedInGame.has(playerId)) {
        totals[playerId].games += 1;
        countedInGame.add(playerId);
      }
    });
  });

  const averages = {};
  state.players.forEach((player) => {
    const total = totals[player.id];
    if (!total || total.games <= 0) {
      averages[player.id] = {
        games: 0,
        points: toNumber(player.points, 0),
        rebounds: toNumber(player.rebounds, 0),
        assists: toNumber(player.assists, 0),
        blocks: toNumber(player.blocks, 0),
        steals: toNumber(player.steals, 0),
        turnovers: toNumber(player.turnovers, 0)
      };
      return;
    }

    averages[player.id] = {
      games: total.games,
      points: roundToOne(total.points / total.games),
      rebounds: roundToOne(total.rebounds / total.games),
      assists: roundToOne(total.assists / total.games),
      blocks: roundToOne(total.blocks / total.games),
      steals: roundToOne(total.steals / total.games),
      turnovers: roundToOne(total.turnovers / total.games)
    };
  });

  return averages;
}

function renderHome() {
  const featuredArticle = state.articles[0];
  const featuredGame = state.games[0];
  const averages = getPlayerSeasonAveragesMap();
  const topPerformance = [...state.players].sort((a, b) => (averages[b.id]?.points || 0) - (averages[a.id]?.points || 0))[0];

  els.root.innerHTML = `
    <div class="page-head"><h1>Home</h1><p class="subtle">Major stories, games, and performances</p></div>
    <div class="home-grid">
      <section class="card">
        ${featuredArticle
          ? `<a class="hero-link" href="#/article/${featuredArticle.id}">
              <h3>${escapeHtml(featuredArticle.title || "")}</h3>
              <p>${escapeHtml(featuredArticle.summary || "")}</p>
              <p class="subtle">${escapeHtml(featuredArticle.author || "")} • ${escapeHtml(featuredArticle.time || "")}</p>
            </a>`
          : "<p class='subtle'>No featured article loaded.</p>"}

        ${featuredGame
          ? `<a class="hero-link" href="#/game/${featuredGame.id}">
              <h3>${escapeHtml(featuredGame.away?.team || "Away")} ${featuredGame.away?.score ?? 0} - ${escapeHtml(featuredGame.home?.team || "Home")} ${featuredGame.home?.score ?? 0}</h3>
              <p>${escapeHtml(featuredGame.status || "")} • ${escapeHtml(featuredGame.league || "")}</p>
              <p class="subtle">${escapeHtml(featuredGame.leaders || "")}</p>
            </a>`
          : "<p class='subtle'>No featured game loaded.</p>"}

        ${topPerformance
          ? `<a class="hero-link" href="#/player/${topPerformance.id}">
              <h3>Performance of the day: ${escapeHtml(topPerformance.name || "")}</h3>
              <p>${averages[topPerformance.id]?.points ?? 0} PPG • ${averages[topPerformance.id]?.rebounds ?? 0} RPG • ${averages[topPerformance.id]?.assists ?? 0} APG</p>
              <p class="subtle">Click for full player profile</p>
            </a>`
          : "<p class='subtle'>No player performance loaded.</p>"}
      </section>

      <section class="list-card">
        <div class="page-head"><h3>Quick Access</h3></div>
        <ul class="simple-list">
          ${state.players
            .slice(0, 4)
            .map((player) => `<li><a href="#/player/${player.id}">${escapeHtml(player.name || "")} (${escapeHtml(player.teamId || "")})</a></li>`)
            .join("")}
          ${state.articles
            .slice(1)
            .map((article) => `<li><a href="#/article/${article.id}">${escapeHtml(article.title || "")}</a></li>`)
            .join("")}
        </ul>
      </section>
    </div>
  `;
}

function renderGames() {
  els.root.innerHTML = `
    <div class="page-head"><h1>Games</h1><p class="subtle">Live and upcoming matchups</p></div>
    <div class="game-list">
      ${state.games
        .map(
          (game) => `
          <article class="game-card">
            <a href="#/game/${game.id}"><strong>${escapeHtml(game.away?.team || "Away")} @ ${escapeHtml(game.home?.team || "Home")}</strong></a>
            <p class="subtle">${escapeHtml(game.status || "")} • ${escapeHtml(game.league || "")}</p>
            <p>${game.away?.score ?? 0} - ${game.home?.score ?? 0}</p>
            <p class="subtle">${escapeHtml(game.leaders || "")}</p>
            <div class="chips">
              <a class="chip" href="#/game/${game.id}/gamecast">Gamecast</a>
              <a class="chip" href="#/game/${game.id}/boxscore">Box Score</a>
            </div>
          </article>
        `
        )
        .join("")}
    </div>
  `;
}

function renderGameSummary(gameId) {
  const game = state.games.find((entry) => entry.id === gameId);
  if (!game) return renderNotFound();

  const metrics = state.gameMetrics[gameId] || normalizeSingleGameMetric({});

  els.root.innerHTML = `
    <div class="page-head">
      <h1>${escapeHtml(game.away?.team || "Away")} ${game.away?.score ?? 0} - ${escapeHtml(game.home?.team || "Home")} ${game.home?.score ?? 0}</h1>
      <p class="subtle">${escapeHtml(game.status || "")} • ${escapeHtml(game.league || "")}</p>
    </div>
    <section class="card">
      <p><strong>Leaders:</strong> ${escapeHtml(game.leaders || "")}</p>
      <p class="subtle">Scoreboard: ${escapeHtml(game.home?.team || "Home")} F ${game.home?.fouls ?? 0} TO ${game.home?.timeouts ?? 0} | ${escapeHtml(game.away?.team || "Away")} F ${game.away?.fouls ?? 0} TO ${game.away?.timeouts ?? 0}</p>
      <div class="admin-form-grid compact">
        <div class="meta-item"><strong>${escapeHtml(game.home?.team || "Home")} ORtg</strong><p>${metrics.home.offRtg.toFixed(1)}</p></div>
        <div class="meta-item"><strong>${escapeHtml(game.home?.team || "Home")} DRtg</strong><p>${metrics.home.defRtg.toFixed(1)}</p></div>
        <div class="meta-item"><strong>${escapeHtml(game.away?.team || "Away")} ORtg</strong><p>${metrics.away.offRtg.toFixed(1)}</p></div>
        <div class="meta-item"><strong>${escapeHtml(game.away?.team || "Away")} DRtg</strong><p>${metrics.away.defRtg.toFixed(1)}</p></div>
      </div>
      <div class="chips">
        <a class="chip" href="#/game/${game.id}/gamecast">Gamecast</a>
        <a class="chip" href="#/game/${game.id}/boxscore">Box Score</a>
      </div>
    </section>
  `;
}

function renderGamecast(gameId) {
  const game = state.games.find((entry) => entry.id === gameId);
  const plays = state.gamecast[gameId] || [];
  const shots = state.gameShots[gameId] || [];
  if (!game) return renderNotFound();

  els.root.innerHTML = `
    <div class="page-head">
      <h1>Gamecast: ${escapeHtml(game.away?.team || "Away")} @ ${escapeHtml(game.home?.team || "Home")}</h1>
      <div class="chips"><a class="chip" href="#/game/${gameId}">Summary</a><a class="chip" href="#/game/${gameId}/boxscore">Box Score</a></div>
    </div>
    <section class="card gamecast-grid">
      <div>
        <p class="subtle">${escapeHtml(game.status || "")}</p>
        <ul class="simple-list">
          ${plays.map((play) => `<li><a href="#/game/${gameId}">${escapeHtml(play)}</a></li>`).join("")}
        </ul>
      </div>
      <div>
        <h3>Shot Map</h3>
        <div class="shot-map" id="shot-map-${gameId}">
          <svg viewBox="0 0 500 470" class="shot-court" aria-hidden="true">
            <rect x="8" y="8" width="484" height="454" fill="#e9e9ea" stroke="#111" stroke-width="4"/>
            <rect x="190" y="20" width="120" height="120" fill="none" stroke="#111" stroke-width="4"/>
            <path d="M 190 140 A 60 60 0 0 0 310 140" fill="none" stroke="#111" stroke-width="4"/>
            <path d="M 75 8 L 75 170 Q 250 438 425 170 L 425 8" fill="none" stroke="#111" stroke-width="4"/>
            <circle cx="250" cy="34" r="8" fill="none" stroke="#111" stroke-width="4"/>
          </svg>
          ${shots
            .map((shot) => {
              const marker = shot.made ? "✓" : "✕";
              const cls = shot.made ? "made" : "miss";
              const label = `${shot.player || "Shot"} ${shot.made ? "made" : "missed"}`;
              return `<span class="shot-marker ${cls}" style="left:${(shot.x * 100).toFixed(2)}%;top:${(shot.y * 100).toFixed(2)}%" title="${escapeHtml(label)}">${marker}</span>`;
            })
            .join("")}
        </div>
      </div>
    </section>
  `;
}

function renderBoxScore(gameId) {
  const game = state.games.find((entry) => entry.id === gameId);
  const rows = (state.boxScores[gameId] || []).map((row) => normalizeBoxScoreRow(row));
  if (!game) return renderNotFound();

  const metrics = state.gameMetrics[gameId] || normalizeSingleGameMetric({});

  els.root.innerHTML = `
    <div class="page-head">
      <h1>Box Score: ${escapeHtml(game.away?.team || "Away")} @ ${escapeHtml(game.home?.team || "Home")}</h1>
      <div class="chips"><a class="chip" href="#/game/${gameId}">Summary</a><a class="chip" href="#/game/${gameId}/gamecast">Gamecast</a></div>
    </div>
    <table class="table">
      <thead>
        <tr><th>Player</th><th>Team</th><th>MIN</th><th>PTS</th><th>REB</th><th>AST</th><th>STL</th><th>BLK</th><th>TOV</th><th>+/-</th></tr>
      </thead>
      <tbody>
        ${rows
          .map(
            (row) =>
              `<tr><td><a href="#/player/${row.playerId || ""}">${escapeHtml(row.player || "")}</a></td><td><a href="#/team/${row.teamId || ""}">${escapeHtml(row.teamId || "")}</a></td><td>${row.min}</td><td>${row.pts}</td><td>${row.reb}</td><td>${row.ast}</td><td>${row.stl}</td><td>${row.blk}</td><td>${row.tov}</td><td>${formatSigned(row.plusMinus)}</td></tr>`
          )
          .join("")}
      </tbody>
    </table>
    <div class="table-wrap">
      <table class="table">
        <thead>
          <tr><th>Player</th><th>FG%</th><th>3P%</th><th>FT%</th><th>TS%</th><th>USG%</th></tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (row) =>
                `<tr><td>${escapeHtml(row.player || "")}</td><td>${row.fgPct.toFixed(1)}</td><td>${row.threePct.toFixed(1)}</td><td>${row.ftPct.toFixed(1)}</td><td>${row.tsPct.toFixed(1)}</td><td>${row.usg.toFixed(1)}</td></tr>`
            )
            .join("")}
        </tbody>
      </table>
    </div>
    <section class="card">
      <h3>Team Advanced Metrics</h3>
      <div class="admin-form-grid compact">
        <div class="meta-item"><strong>${escapeHtml(game.home?.team || "Home")}</strong><p>ORtg ${metrics.home.offRtg.toFixed(1)} | DRtg ${metrics.home.defRtg.toFixed(1)} | Pace ${metrics.home.pace.toFixed(1)} | Net ${metrics.home.netRtg.toFixed(1)}</p></div>
        <div class="meta-item"><strong>${escapeHtml(game.away?.team || "Away")}</strong><p>ORtg ${metrics.away.offRtg.toFixed(1)} | DRtg ${metrics.away.defRtg.toFixed(1)} | Pace ${metrics.away.pace.toFixed(1)} | Net ${metrics.away.netRtg.toFixed(1)}</p></div>
      </div>
    </section>
  `;
}

function renderPlayers() {
  const averages = getPlayerSeasonAveragesMap();

  els.root.innerHTML = `
    <div class="page-head"><h1>Players</h1><p class="subtle">Profiles, stats, and follow controls</p></div>
    <div class="player-grid">
      ${state.players
        .map((player) => {
          const following = state.followedPlayers.includes(player.id);
          const avg = averages[player.id] || { points: 0, rebounds: 0, assists: 0 };
          return `
            <article class="player-card">
              <div class="player-top">
                <a href="#/player/${player.id}"><strong>${escapeHtml(player.name || "")}</strong></a>
                <button class="pill-btn ${following ? "active" : ""}" data-follow-player="${player.id}" type="button">${
            following ? "Following" : "Follow"
          }</button>
              </div>
              <p class="subtle"><a href="#/team/${player.teamId || ""}">${escapeHtml(player.teamId || "")}</a> • ${escapeHtml(player.position || "")}</p>
              <p>${avg.points ?? 0} PPG • ${avg.rebounds ?? 0} RPG • ${avg.assists ?? 0} APG</p>
            </article>
          `;
        })
        .join("")}
    </div>
  `;
}

function renderPlayerDetails(playerId) {
  const player = state.players.find((entry) => entry.id === playerId);
  if (!player) return renderNotFound();

  const relatedArticles = state.articles.filter((article) => article.playerId === playerId || article.teamId === player.teamId);
  const teammates = Array.isArray(player.teammates) ? player.teammates : [];
  const recentGames = Array.isArray(player.recentGames) ? player.recentGames : [];
  const averages = getPlayerSeasonAveragesMap();
  const avg = averages[player.id] || { games: 0, points: 0, rebounds: 0, assists: 0, blocks: 0, steals: 0, turnovers: 0 };

  els.root.innerHTML = `
    <div class="page-head">
      <h1>${escapeHtml(player.name || "")}</h1>
      <button class="pill-btn ${state.followedPlayers.includes(player.id) ? "active" : ""}" data-follow-player="${player.id}" type="button">${
    state.followedPlayers.includes(player.id) ? "Following" : "Follow"
  }</button>
    </div>
    <div class="player-detail">
      <section>
        <div class="detail-meta">
          <div class="meta-item"><strong>Team</strong><p><a href="#/team/${player.teamId || ""}">${escapeHtml(player.teamId || "")}</a></p></div>
          <div class="meta-item"><strong>Height</strong><p>${escapeHtml(player.height || "")}</p></div>
          <div class="meta-item"><strong>Weight</strong><p>${escapeHtml(player.weight || "")}</p></div>
          <div class="meta-item"><strong>Country</strong><p>${escapeHtml(player.country || "")}</p></div>
        </div>

        <section class="card">
          <h3>Season Averages</h3>
          <p class="subtle">Auto-calculated from all logged box scores (${avg.games} games).</p>
          <table class="table">
            <thead><tr><th>PTS</th><th>REB</th><th>AST</th><th>BLK</th><th>STL</th><th>TOV</th></tr></thead>
            <tbody><tr><td>${avg.points}</td><td>${avg.rebounds}</td><td>${avg.assists}</td><td>${avg.blocks}</td><td>${avg.steals}</td><td>${avg.turnovers}</td></tr></tbody>
          </table>
        </section>

        <section class="card">
          <h3>Recent Games</h3>
          <table class="table">
            <thead><tr><th>Opponent</th><th>PTS</th><th>REB</th><th>AST</th></tr></thead>
            <tbody>
              ${recentGames
                .map(
                  (game) =>
                    `<tr><td><a href="#/team/${game.game || ""}">${escapeHtml(game.game || "")}</a></td><td>${game.pts ?? 0}</td><td>${game.reb ?? 0}</td><td>${game.ast ?? 0}</td></tr>`
                )
                .join("")}
            </tbody>
          </table>
        </section>
      </section>

      <aside>
        <section class="card">
          <h3>Teammates</h3>
          <ul class="simple-list">
            ${teammates
              .map((mateId) => {
                const mate = state.players.find((entry) => entry.id === mateId);
                const label = mate ? mate.name : `Player ${mateId}`;
                return `<li><a href="#/player/${mateId}">${escapeHtml(label)}</a></li>`;
              })
              .join("")}
          </ul>
        </section>
        <section class="card">
          <h3>Trending Articles</h3>
          <ul class="simple-list">
            ${relatedArticles
              .map((article) => `<li><a href="#/article/${article.id}">${escapeHtml(article.title || "")}</a></li>`)
              .join("")}
          </ul>
        </section>
      </aside>
    </div>
  `;
}

function renderTeams() {
  els.root.innerHTML = `
    <div class="page-head"><h1>Teams</h1><p class="subtle">Team pages and follow controls</p></div>
    <div class="team-grid">
      ${state.teams
        .map((team) => {
          const following = state.followedTeams.includes(team.id);
          return `
            <article class="team-card">
              <div class="team-top">
                <a href="#/team/${team.id}"><strong>${escapeHtml(team.city || "")} ${escapeHtml(team.name || "")}</strong></a>
                <button class="pill-btn ${following ? "active" : ""}" data-follow-team="${team.id}" type="button">${
            following ? "Following" : "Follow"
          }</button>
              </div>
              <p class="subtle">${escapeHtml(team.id || "")} • ${escapeHtml(team.conference || "")}</p>
            </article>
          `;
        })
        .join("")}
    </div>
  `;
}

function renderTeamDetails(teamId) {
  const team = state.teams.find((entry) => entry.id === teamId);
  if (!team) return renderNotFound();

  const roster = state.players.filter((player) => player.teamId === teamId);
  const relatedGames = state.games.filter((game) => game.home?.teamId === teamId || game.away?.teamId === teamId);

  els.root.innerHTML = `
    <div class="page-head">
      <h1>${escapeHtml(team.city || "")} ${escapeHtml(team.name || "")}</h1>
      <button class="pill-btn ${state.followedTeams.includes(team.id) ? "active" : ""}" data-follow-team="${team.id}" type="button">${
    state.followedTeams.includes(team.id) ? "Following" : "Follow"
  }</button>
    </div>
    <section class="card">
      <p><strong>League:</strong> ${escapeHtml(team.conference || "")}</p>
      <p class="subtle">Team ID: ${escapeHtml(team.id || "")}</p>
    </section>
    <section class="card">
      <h3>Roster Highlights</h3>
      <ul class="simple-list">
        ${roster.length ? roster.map((player) => `<li><a href="#/player/${player.id}">${escapeHtml(player.name || "")}</a></li>`).join("") : "<li><span class='subtle'>No players in dataset.</span></li>"}
      </ul>
    </section>
    <section class="card">
      <h3>Recent or Live Games</h3>
      <ul class="simple-list">
        ${relatedGames
          .map(
            (game) =>
              `<li><a href="#/game/${game.id}">${escapeHtml(game.away?.team || "Away")} ${game.away?.score ?? 0} - ${escapeHtml(game.home?.team || "Home")} ${game.home?.score ?? 0} (${escapeHtml(game.status || "")})</a></li>`
          )
          .join("")}
      </ul>
    </section>
  `;
}

function renderArticles() {
  els.root.innerHTML = `
    <div class="page-head"><h1>Articles</h1><p class="subtle">Latest stories and analysis</p></div>
    <div class="article-grid">
      ${state.articles
        .map(
          (article) => `
          <article class="article-card">
            <a href="#/article/${article.id}"><strong>${escapeHtml(article.title || "")}</strong></a>
            <p class="subtle">${escapeHtml(article.author || "")} • ${escapeHtml(article.time || "")}</p>
            <p>${escapeHtml(article.summary || "")}</p>
          </article>
        `
        )
        .join("")}
    </div>
  `;
}

function renderArticle(articleId) {
  const article = state.articles.find((entry) => entry.id === articleId);
  if (!article) return renderNotFound();

  const relatedPlayer = state.players.find((entry) => entry.id === article.playerId);

  els.root.innerHTML = `
    <div class="page-head"><h1>${escapeHtml(article.title || "")}</h1><p class="subtle">${escapeHtml(article.author || "")} • ${escapeHtml(article.time || "")}</p></div>
    <article class="card">
      <p>${escapeHtml(article.body || "")}</p>
      <p class="subtle">Related: <a href="#/team/${article.teamId || ""}">${escapeHtml(article.teamId || "")}</a>${
    relatedPlayer ? ` • <a href="#/player/${relatedPlayer.id}">${escapeHtml(relatedPlayer.name || "")}</a>` : ""
  }</p>
    </article>
  `;
}

function renderStats() {
  const averages = getPlayerSeasonAveragesMap();
  const baseMetrics = [
    { key: "points", label: "PTS" },
    { key: "rebounds", label: "REB" },
    { key: "assists", label: "AST" }
  ];
  const advancedMetrics = [
    { key: "blocks", label: "BLK" },
    { key: "steals", label: "STL" },
    { key: "turnovers", label: "TOV" }
  ];
  const metrics = state.showAdvancedStats ? [...baseMetrics, ...advancedMetrics] : baseMetrics;
  const metricKeys = metrics.map((metric) => metric.key);
  const activeMetric = metricKeys.includes(state.statMetric) ? state.statMetric : "points";
  state.statMetric = activeMetric;

  const sorted = [...state.players].sort((a, b) => (averages[b.id]?.[activeMetric] || 0) - (averages[a.id]?.[activeMetric] || 0));
  const activeMetricLabel = metrics.find((metric) => metric.key === activeMetric)?.label || activeMetric.toUpperCase();

  els.root.innerHTML = `
    <div class="page-head">
      <h1>Stats Leaders</h1>
      <div class="chips">
        ${metrics
          .map(
            (metric) =>
              `<button type="button" class="chip ${activeMetric === metric.key ? "active" : ""}" data-stat="${metric.key}">${metric.label}</button>`
          )
          .join("")}
        <button type="button" class="chip" data-toggle-advanced-stats>${state.showAdvancedStats ? "Hide Advanced Stats" : "Show Advanced Stats"}</button>
      </div>
    </div>
    <table class="table">
      <thead><tr><th>Rank</th><th>Player</th><th>Team</th><th>${activeMetricLabel}</th></tr></thead>
      <tbody>
        ${sorted
          .map((player, index) => {
            const avg = averages[player.id] || {};
            return `<tr><td>${index + 1}</td><td><a href="#/player/${player.id}">${escapeHtml(player.name || "")}</a></td><td><a href="#/team/${player.teamId || ""}">${escapeHtml(player.teamId || "")}</a></td><td>${avg[activeMetric] ?? 0}</td></tr>`;
          })
          .join("")}
      </tbody>
    </table>
  `;
}

function renderTrendingPage() {
  els.root.innerHTML = `
    <div class="page-head"><h1>Trending Topics</h1><p class="subtle">Most discussed school sports stories</p></div>
    <section class="card">
      <ul class="simple-list">
        ${state.trending.map((item) => `<li><a href="#/topic/${item.id}">${escapeHtml(item.title || "")}</a></li>`).join("")}
      </ul>
    </section>
  `;
}

function renderTopic(topicId) {
  const topic = state.trending.find((entry) => entry.id === topicId);
  if (!topic) return renderNotFound();

  const relatedArticles = state.articles.slice(0, 3);

  els.root.innerHTML = `
    <div class="page-head"><h1>${escapeHtml(topic.title || "")}</h1><p class="subtle">Topic detail page</p></div>
    <section class="card">
      <p>${escapeHtml(topicDescriptions[topic.id] || "Topic summary coming soon.")}</p>
      <h3>Related Articles</h3>
      <ul class="simple-list">
        ${relatedArticles.map((article) => `<li><a href="#/article/${article.id}">${escapeHtml(article.title || "")}</a></li>`).join("")}
      </ul>
    </section>
  `;
}

function renderAdmin(message = "", isError = false, selectedGameId = "") {
  const editable = getEditableData();
  const textareas = [
    { key: "teams", title: "Teams (array)" },
    { key: "players", title: "Players (array)" },
    { key: "gamecast", title: "Gamecast (object)" },
    { key: "articles", title: "Articles (array)" },
    { key: "trending", title: "Trending (array)" }
  ];

  const gameOptions = state.games
    .map((game) => `<option value="${game.id}">${escapeHtml(game.id)}: ${escapeHtml(game.away?.team || "Away")} @ ${escapeHtml(game.home?.team || "Home")}</option>`)
    .join("");

  const defaultGameId = selectedGameId || state.games[0]?.id || "";

  els.root.innerHTML = `
    <div class="page-head"><h1>Admin</h1><p class="subtle">Site configuration and tools</p></div>

    <section class="admin-card">
      <h3>Live Ops Tools</h3>
      <p class="admin-note">Live game controls were moved to the Unified Live Dashboard.</p>
      <div class="admin-form-grid compact">
        <label>Download Stat Sheet (CSV)
          <select id="admin-download-game-select" class="admin-field">${gameOptions}</select>
        </label>
      </div>
      <div class="admin-actions">
        <a class="admin-btn primary" href="./ops-live.html" target="_blank" rel="noreferrer">Open Unified Live Dashboard</a>
        <a class="admin-btn" href="./ops-stats.html" target="_blank" rel="noreferrer">Open Legacy Stats Sheet</a>
        <a class="admin-btn" href="./ops-scoreboard.html" target="_blank" rel="noreferrer">Open Legacy Scoreboard</a>
        <button class="admin-btn" data-admin-download-stats type="button">Download Stat Sheet CSV</button>
      </div>
    </section>

    <section class="card">
      <p class="admin-note">Use these fields for non-live data. Live score/time/stats now run from the Unified Dashboard.</p>
      <div class="admin-actions">
        <button class="admin-btn primary" data-admin-save type="button">Save Other Admin Data</button>
        <button class="admin-btn" data-admin-reset type="button">Reset to data/*.json</button>
      </div>
      <p id="admin-msg" class="admin-msg ${isError ? "error" : "ok"}">${escapeHtml(message)}</p>
    </section>

    <div class="admin-grid">
      ${textareas
        .map(
          (entry) => `
            <section class="admin-card">
              <h3>${entry.title}</h3>
              <textarea id="admin-${entry.key}" class="admin-editor">${escapeTextarea(
            JSON.stringify(editable[entry.key], null, 2)
          )}</textarea>
            </section>
          `
        )
        .join("")}
    </div>
  `;

  if (defaultGameId) {
    const select = document.getElementById("admin-download-game-select");
    if (select instanceof HTMLSelectElement) {
      select.value = defaultGameId;
    }
  }
}

function buildStatSheetCsv(gameId) {
  const game = state.games.find((entry) => entry.id === gameId);
  const rows = Array.isArray(state.boxScores[gameId]) ? state.boxScores[gameId].map((row) => normalizeBoxScoreRow(row)) : [];

  const headers = ["playerId", "player", "teamId", "min", "pts", "reb", "ast", "stl", "blk", "tov", "pf", "plusMinus", "fgPct", "threePct", "ftPct", "tsPct", "usg"];
  const csvRows = [headers.join(",")];

  rows.forEach((row) => {
    const values = headers.map((key) => {
      const raw = row[key] ?? "";
      const value = String(raw);
      return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
    });
    csvRows.push(values.join(","));
  });

  return {
    fileName: `${gameId || "game"}_${(game?.away?.team || "away").replace(/\s+/g, "_")}_at_${(game?.home?.team || "home").replace(/\s+/g, "_")}_stats.csv`,
    text: csvRows.join("\n")
  };
}

function downloadTextFile(fileName, text) {
  const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function handleAdminDownloadStatsSheet() {
  const select = document.getElementById("admin-download-game-select");
  if (!(select instanceof HTMLSelectElement)) {
    renderAdmin("Stats download form is unavailable.", true);
    return;
  }

  const gameId = select.value;
  if (!gameId) {
    renderAdmin("Select a game first.", true);
    return;
  }

  const { fileName, text } = buildStatSheetCsv(gameId);
  downloadTextFile(fileName, text);
  renderAdmin(`Downloaded stat sheet for ${gameId}.`, false, gameId);
}


function syncAdminGameForm(gameId) {
  const game = state.games.find((entry) => entry.id === gameId);
  if (!game) return;

  const homeTeam = document.getElementById("admin-home-team");
  const awayTeam = document.getElementById("admin-away-team");
  const homeScore = document.getElementById("admin-home-score");
  const awayScore = document.getElementById("admin-away-score");
  const status = document.getElementById("admin-game-status");
  const timeRemaining = document.getElementById("admin-time-remaining");
  const homeFouls = document.getElementById("admin-home-fouls");
  const awayFouls = document.getElementById("admin-away-fouls");
  const homeTimeouts = document.getElementById("admin-home-timeouts");
  const awayTimeouts = document.getElementById("admin-away-timeouts");

  if (homeTeam instanceof HTMLSelectElement) homeTeam.value = game.home?.teamId || "";
  if (awayTeam instanceof HTMLSelectElement) awayTeam.value = game.away?.teamId || "";
  if (homeScore instanceof HTMLInputElement) homeScore.value = String(game.home?.score ?? 0);
  if (awayScore instanceof HTMLInputElement) awayScore.value = String(game.away?.score ?? 0);
  if (status instanceof HTMLSelectElement) status.value = game.gameStatus || "Scheduled";
  if (timeRemaining instanceof HTMLInputElement) timeRemaining.value = game.timeRemaining || "12:00";
  if (homeFouls instanceof HTMLInputElement) homeFouls.value = String(game.home?.fouls ?? 0);
  if (awayFouls instanceof HTMLInputElement) awayFouls.value = String(game.away?.fouls ?? 0);
  if (homeTimeouts instanceof HTMLInputElement) homeTimeouts.value = String(game.home?.timeouts ?? 0);
  if (awayTimeouts instanceof HTMLInputElement) awayTimeouts.value = String(game.away?.timeouts ?? 0);
}

function syncAdminPlayerSelectors(gameId) {
  const select = document.getElementById("admin-player-select");
  if (!(select instanceof HTMLSelectElement)) return;

  const players = getGamePlayers(gameId);
  select.innerHTML = players
    .map((player) => `<option value="${player.id}">${escapeHtml(player.name)} (${escapeHtml(player.teamId || "")})</option>`)
    .join("");

  if (players.length) {
    syncAdminPlayerStatForm(gameId, players[0].id);
  } else {
    clearAdminPlayerStatForm();
  }
}

function syncAdminPlayerStatForm(gameId, playerId) {
  const row = getBoxScoreRow(gameId, playerId);
  const safe = normalizeBoxScoreRow(row || {});

  setInputValue("admin-stat-min", safe.min);
  setInputValue("admin-stat-pts", safe.pts);
  setInputValue("admin-stat-reb", safe.reb);
  setInputValue("admin-stat-ast", safe.ast);
  setInputValue("admin-stat-stl", safe.stl);
  setInputValue("admin-stat-blk", safe.blk);
  setInputValue("admin-stat-tov", safe.tov);
  setInputValue("admin-stat-pf", safe.pf);
  setInputValue("admin-stat-plusminus", safe.plusMinus);
  setInputValue("admin-stat-fgpct", safe.fgPct);
  setInputValue("admin-stat-threepct", safe.threePct);
  setInputValue("admin-stat-ftpct", safe.ftPct);
  setInputValue("admin-stat-tspct", safe.tsPct);
  setInputValue("admin-stat-usg", safe.usg);
}

function syncAdminMetricsForm(gameId) {
  const metric = state.gameMetrics[gameId] || normalizeSingleGameMetric({});
  setInputValue("admin-metric-home-ortg", metric.home.offRtg);
  setInputValue("admin-metric-home-drtg", metric.home.defRtg);
  setInputValue("admin-metric-home-pace", metric.home.pace);
  setInputValue("admin-metric-home-net", metric.home.netRtg);
  setInputValue("admin-metric-away-ortg", metric.away.offRtg);
  setInputValue("admin-metric-away-drtg", metric.away.defRtg);
  setInputValue("admin-metric-away-pace", metric.away.pace);
  setInputValue("admin-metric-away-net", metric.away.netRtg);
}

function clearAdminPlayerStatForm() {
  [
    "admin-stat-min",
    "admin-stat-pts",
    "admin-stat-reb",
    "admin-stat-ast",
    "admin-stat-stl",
    "admin-stat-blk",
    "admin-stat-tov",
    "admin-stat-pf",
    "admin-stat-plusminus",
    "admin-stat-fgpct",
    "admin-stat-threepct",
    "admin-stat-ftpct",
    "admin-stat-tspct",
    "admin-stat-usg"
  ].forEach((id) => setInputValue(id, 0));
}

function handleAdminGameSave() {
  const gameIdEl = document.getElementById("admin-game-select");
  const homeTeamEl = document.getElementById("admin-home-team");
  const awayTeamEl = document.getElementById("admin-away-team");
  const homeScoreEl = document.getElementById("admin-home-score");
  const awayScoreEl = document.getElementById("admin-away-score");
  const statusEl = document.getElementById("admin-game-status");
  const timeEl = document.getElementById("admin-time-remaining");
  const homeFoulsEl = document.getElementById("admin-home-fouls");
  const awayFoulsEl = document.getElementById("admin-away-fouls");
  const homeTimeoutsEl = document.getElementById("admin-home-timeouts");
  const awayTimeoutsEl = document.getElementById("admin-away-timeouts");

  if (
    !(gameIdEl instanceof HTMLSelectElement) ||
    !(homeTeamEl instanceof HTMLSelectElement) ||
    !(awayTeamEl instanceof HTMLSelectElement) ||
    !(homeScoreEl instanceof HTMLInputElement) ||
    !(awayScoreEl instanceof HTMLInputElement) ||
    !(statusEl instanceof HTMLSelectElement) ||
    !(timeEl instanceof HTMLInputElement) ||
    !(homeFoulsEl instanceof HTMLInputElement) ||
    !(awayFoulsEl instanceof HTMLInputElement) ||
    !(homeTimeoutsEl instanceof HTMLInputElement) ||
    !(awayTimeoutsEl instanceof HTMLInputElement)
  ) {
    renderAdmin("Game form is unavailable.", true);
    return;
  }

  const gameId = gameIdEl.value;
  const homeTeamId = homeTeamEl.value;
  const awayTeamId = awayTeamEl.value;
  const homeScore = toNonNegativeInt(homeScoreEl.value, 0);
  const awayScore = toNonNegativeInt(awayScoreEl.value, 0);
  const gameStatus = statusEl.value;
  const parsedTime = normalizeTimeString(timeEl.value || (gameStatus === "Final" ? "00:00" : "12:00"));
  const homeFouls = toNonNegativeInt(homeFoulsEl.value, 0);
  const awayFouls = toNonNegativeInt(awayFoulsEl.value, 0);
  const homeTimeouts = toNonNegativeInt(homeTimeoutsEl.value, 0);
  const awayTimeouts = toNonNegativeInt(awayTimeoutsEl.value, 0);

  if (!gameId) {
    renderAdmin("Select a game first.", true);
    return;
  }

  if (!homeTeamId || !awayTeamId) {
    renderAdmin("Select both home and away teams.", true, gameId);
    return;
  }

  if (homeTeamId === awayTeamId) {
    renderAdmin("Home and away teams must be different.", true, gameId);
    return;
  }

  state.games = state.games.map((game) => {
    if (game.id !== gameId) return game;

    const nextTime = gameStatus === "Final" ? "00:00" : parsedTime;

    return normalizeGame({
      ...game,
      away: {
        ...game.away,
        teamId: awayTeamId,
        team: resolveTeamName(awayTeamId, game.away?.team),
        score: awayScore,
        fouls: awayFouls,
        timeouts: awayTimeouts
      },
      home: {
        ...game.home,
        teamId: homeTeamId,
        team: resolveTeamName(homeTeamId, game.home?.team),
        score: homeScore,
        fouls: homeFouls,
        timeouts: homeTimeouts
      },
      gameStatus,
      timeRemaining: nextTime
    });
  });

  updateGameLeaders(gameId);
  persistAdminOverride({ games: deepCopy(state.games) });
  persistGameState();
  renderChrome();
  renderAdmin("Live game updated.", false, gameId);
}

function handleAdminPlayerStatsSave() {
  const gameSelect = document.getElementById("admin-game-select");
  const playerSelect = document.getElementById("admin-player-select");

  if (!(gameSelect instanceof HTMLSelectElement) || !(playerSelect instanceof HTMLSelectElement)) {
    renderAdmin("Player stats form unavailable.", true);
    return;
  }

  const gameId = gameSelect.value;
  const playerId = playerSelect.value;
  const player = state.players.find((entry) => entry.id === playerId);
  if (!gameId || !playerId || !player) {
    renderAdmin("Select a valid game and player.", true, gameId);
    return;
  }

  const row = normalizeBoxScoreRow({
    playerId,
    player: player.name,
    teamId: player.teamId,
    min: readNumberInput("admin-stat-min", 0),
    pts: readNumberInput("admin-stat-pts", 0),
    reb: readNumberInput("admin-stat-reb", 0),
    ast: readNumberInput("admin-stat-ast", 0),
    stl: readNumberInput("admin-stat-stl", 0),
    blk: readNumberInput("admin-stat-blk", 0),
    tov: readNumberInput("admin-stat-tov", 0),
    pf: readNumberInput("admin-stat-pf", 0),
    plusMinus: readNumberInput("admin-stat-plusminus", 0),
    fgPct: readNumberInput("admin-stat-fgpct", 0),
    threePct: readNumberInput("admin-stat-threepct", 0),
    ftPct: readNumberInput("admin-stat-ftpct", 0),
    tsPct: readNumberInput("admin-stat-tspct", 0),
    usg: readNumberInput("admin-stat-usg", 0)
  });

  const currentRows = Array.isArray(state.boxScores[gameId]) ? [...state.boxScores[gameId]] : [];
  const idx = currentRows.findIndex((entry) => entry.playerId === playerId);
  if (idx >= 0) {
    currentRows[idx] = row;
  } else {
    currentRows.push(row);
  }
  state.boxScores[gameId] = currentRows;

  updateGameLeaders(gameId);
  persistAdminOverride({ games: deepCopy(state.games), boxScores: deepCopy(state.boxScores) });
  renderChrome();
  renderAdmin(`Saved live stats for ${player.name}.`, false, gameId);
}

function handleAdminMetricsSave() {
  const gameSelect = document.getElementById("admin-game-select");
  if (!(gameSelect instanceof HTMLSelectElement)) {
    renderAdmin("Metrics form unavailable.", true);
    return;
  }

  const gameId = gameSelect.value;
  if (!gameId) {
    renderAdmin("Select a game first.", true);
    return;
  }

  state.gameMetrics[gameId] = normalizeSingleGameMetric({
    home: {
      offRtg: readNumberInput("admin-metric-home-ortg", 0),
      defRtg: readNumberInput("admin-metric-home-drtg", 0),
      pace: readNumberInput("admin-metric-home-pace", 0),
      netRtg: readNumberInput("admin-metric-home-net", 0)
    },
    away: {
      offRtg: readNumberInput("admin-metric-away-ortg", 0),
      defRtg: readNumberInput("admin-metric-away-drtg", 0),
      pace: readNumberInput("admin-metric-away-pace", 0),
      netRtg: readNumberInput("admin-metric-away-net", 0)
    }
  });

  persistAdminOverride({ gameMetrics: deepCopy(state.gameMetrics) });
  renderAdmin("Team advanced metrics saved.", false, gameId);
}

function handleResetSimulation() {
  localStorage.removeItem(storage.gameStateKey);
  state.games = state.games.map((game) => resetGameForNewSimulation(game));
  persistGameState();
  persistAdminOverride({ games: deepCopy(state.games) });
  renderChrome();
  renderAdmin("Simulation reset. Games restarted at 0-0.", false);
}

function handleAdminSave() {
  const schema = {
    teams: "array",
    players: "array",
    gamecast: "object",
    articles: "array",
    trending: "array"
  };

  const parsed = {};

  try {
    Object.entries(schema).forEach(([key, type]) => {
      const el = document.getElementById(`admin-${key}`);
      if (!(el instanceof HTMLTextAreaElement)) {
        throw new Error(`Missing editor for ${key}`);
      }
      const value = JSON.parse(el.value);
      if (type === "array" && !Array.isArray(value)) {
        throw new Error(`${key} must be a JSON array`);
      }
      if (type === "object" && !isRecord(value)) {
        throw new Error(`${key} must be a JSON object`);
      }
      parsed[key] = value;
    });
  } catch (error) {
    renderAdmin(error instanceof Error ? error.message : "Invalid JSON.", true);
    return;
  }

  const merged = {
    ...readJsonLocal(storage.adminDataKey, {}),
    ...parsed,
    games: deepCopy(state.games),
    boxScores: deepCopy(state.boxScores),
    gameMetrics: deepCopy(state.gameMetrics),
    gameShots: deepCopy(state.gameShots)
  };

  localStorage.setItem(storage.adminDataKey, JSON.stringify(merged));
  setStateData(merged);
  if (!state.backendMode) {
    applyGameStateFromStorage();
  }
  renderChrome();
  renderAdmin("Saved non-game admin data.", false);

  if (state.backendMode && window.SSNBackend?.enabled) {
    window.SSNBackend.pushAdminContent(merged).catch((error) => {
      console.error("Failed to sync admin content to backend.", error);
      renderAdmin("Saved locally, but backend sync failed.", true);
    });
  }
}

function persistAdminOverride(partial) {
  const existing = readJsonLocal(storage.adminDataKey, {});
  const next = { ...existing, ...partial };
  localStorage.setItem(storage.adminDataKey, JSON.stringify(next));
}

function getEditableData() {
  return {
    teams: deepCopy(state.teams),
    players: deepCopy(state.players),
    gamecast: deepCopy(state.gamecast),
    gameShots: deepCopy(state.gameShots),
    articles: deepCopy(state.articles),
    trending: deepCopy(state.trending)
  };
}

function getGamePlayers(gameId) {
  const game = state.games.find((entry) => entry.id === gameId);
  if (!game) return [];

  const allowed = new Set([game.home?.teamId, game.away?.teamId]);
  return state.players.filter((player) => allowed.has(player.teamId));
}

function getBoxScoreRow(gameId, playerId) {
  const rows = Array.isArray(state.boxScores[gameId]) ? state.boxScores[gameId] : [];
  return rows.find((row) => row.playerId === playerId) || null;
}

function updateGameLeaders(gameId) {
  const game = state.games.find((entry) => entry.id === gameId);
  const rows = (state.boxScores[gameId] || []).map((row) => normalizeBoxScoreRow(row));
  if (!game || !rows.length) return;

  const topPts = [...rows].sort((a, b) => b.pts - a.pts)[0];
  const topReb = [...rows].sort((a, b) => b.reb - a.reb)[0];
  const label = `${topPts.player} ${topPts.pts} PTS, ${topReb.player} ${topReb.reb} REB`;

  state.games = state.games.map((entry) => (entry.id === gameId ? { ...entry, leaders: label } : entry));
}

function setInputValue(id, value) {
  const el = document.getElementById(id);
  if (el instanceof HTMLInputElement) el.value = String(value);
}

function readNumberInput(id, fallback) {
  const el = document.getElementById(id);
  if (!(el instanceof HTMLInputElement)) return fallback;
  return toNumber(el.value, fallback);
}

function renderNotFound() {
  els.root.innerHTML = `
    <div class="page-head"><h1>Page not found</h1></div>
    <section class="card">
      <p class="subtle">The page you selected does not exist in this demo.</p>
      <a class="chip" href="#/home">Back Home</a>
    </section>
  `;
}

function toggleFollow(collection, key, id) {
  if (!id) return;
  const index = collection.indexOf(id);
  if (index >= 0) {
    collection.splice(index, 1);
  } else {
    collection.push(id);
  }
  localStorage.setItem(key, JSON.stringify(collection));
}

function simulateLive() {
  const storedState = readJsonLocal(storage.gameStateKey, {});
  const manualIds = new Set(
    Object.entries(storedState)
      .filter(([, snap]) => isRecord(snap) && snap.manual === true)
      .map(([id]) => id)
  );

  state.games = state.games.map((game) => (manualIds.has(game.id) ? normalizeGame(game) : simulateGameStep(game)));

  Object.keys(state.gamecast).forEach((key) => {
    if (manualIds.has(key)) return;
    const plays = state.gamecast[key];
    if (!Array.isArray(plays)) return;
    plays.unshift("Live update: possession change and quick score in transition.");
    if (plays.length > 12) plays.pop();
  });

  persistGameState();
  renderTopGames();

  // Avoid wiping unsaved admin form inputs while typing.
  if (!location.hash.startsWith("#/admin")) {
    route();
  }
}

function simulateGameStep(game) {
  let next = normalizeGame(game);

  if (next.gameStatus === "Final") {
    return next;
  }

  if (next.gameStatus === "Scheduled") {
    return normalizeGame({
      ...next,
      gameStatus: "Live",
      timeRemaining: next.timeRemaining || "12:00"
    });
  }

  if (next.gameStatus === "Live") {
    const awayDelta = Math.random() > 0.55 ? 1 + Math.floor(Math.random() * 3) : 0;
    const homeDelta = Math.random() > 0.55 ? 1 + Math.floor(Math.random() * 3) : 0;
    const remaining = Math.max(0, timeStringToSeconds(next.timeRemaining) - 10);

    if (remaining === 0) {
      return normalizeGame({
        ...next,
        away: { ...next.away, score: (next.away?.score ?? 0) + awayDelta },
        home: { ...next.home, score: (next.home?.score ?? 0) + homeDelta },
        gameStatus: "Final",
        timeRemaining: "00:00"
      });
    }

    return normalizeGame({
      ...next,
      away: { ...next.away, score: (next.away?.score ?? 0) + awayDelta },
      home: { ...next.home, score: (next.home?.score ?? 0) + homeDelta },
      gameStatus: "Live",
      timeRemaining: secondsToTimeString(remaining)
    });
  }

  return next;
}

function persistGameState() {
  const previous = readJsonLocal(storage.gameStateKey, {});
  const payload = {};
  state.games.forEach((game) => {
    payload[game.id] = {
      gameStatus: game.gameStatus,
      timeRemaining: game.timeRemaining,
      homeScore: game.home?.score ?? 0,
      awayScore: game.away?.score ?? 0,
      homeTeamId: game.home?.teamId || "",
      awayTeamId: game.away?.teamId || "",
      homeFouls: game.home?.fouls ?? 0,
      awayFouls: game.away?.fouls ?? 0,
      homeTimeouts: game.home?.timeouts ?? 0,
      awayTimeouts: game.away?.timeouts ?? 0,
      currentQuarter: game.currentQuarter ?? 1,
      quarterLen: game.quarterLen ?? 12,
      manual: Boolean(previous?.[game.id]?.manual)
    };
  });
  localStorage.setItem(storage.gameStateKey, JSON.stringify(payload));
}

function normalizeGame(game) {
  const awayTeamId = game.away?.teamId || "";
  const homeTeamId = game.home?.teamId || "";
  const gameStatus = normalizeGameStatus(game.gameStatus, game.status, game.live);
  const currentQuarter = toNonNegativeInt(game.currentQuarter, 1);
  const quarterLen = toNonNegativeInt(game.quarterLen, 12);
  const timeRemaining = normalizeTimeString(game.timeRemaining || (gameStatus === "Final" ? "00:00" : `${String(quarterLen).padStart(2, "0")}:00`));

  const normalized = {
    ...game,
    away: {
      ...game.away,
      teamId: awayTeamId,
      team: resolveTeamName(awayTeamId, game.away?.team || "Away"),
      score: toNonNegativeInt(game.away?.score, 0),
      fouls: toNonNegativeInt(game.away?.fouls, 0),
      timeouts: toNonNegativeInt(game.away?.timeouts, 0)
    },
    home: {
      ...game.home,
      teamId: homeTeamId,
      team: resolveTeamName(homeTeamId, game.home?.team || "Home"),
      score: toNonNegativeInt(game.home?.score, 0),
      fouls: toNonNegativeInt(game.home?.fouls, 0),
      timeouts: toNonNegativeInt(game.home?.timeouts, 0)
    },
    gameStatus,
    currentQuarter,
    quarterLen,
    timeRemaining,
    live: gameStatus === "Live"
  };

  normalized.status = formatGameStatus(normalized.gameStatus, normalized.timeRemaining, normalized.currentQuarter);
  return normalized;
}

function normalizeGameStatus(gameStatus, statusText, liveFlag) {
  if (gameStatus === "Scheduled" || gameStatus === "Live" || gameStatus === "Final") {
    return gameStatus;
  }

  const status = String(statusText || "").toLowerCase();
  if (status.includes("final")) return "Final";
  if (status.includes("live") || status.includes("q") || status.includes("2nd") || status.includes("3rd") || status.includes("4th")) return "Live";
  if (liveFlag) return "Live";
  return "Scheduled";
}

function formatGameStatus(gameStatus, timeRemaining, currentQuarter = 1) {
  if (gameStatus === "Final") return "Final";
  if (gameStatus === "Live") return `Q${currentQuarter} ${timeRemaining}`;
  return "Scheduled";
}

function resolveTeamName(teamId, fallback) {
  const team = state.teams.find((entry) => entry.id === teamId);
  if (!team) return fallback || teamId || "Team";
  return formatTeamLabel(team);
}

function formatTeamLabel(team) {
  return `${team.city || ""} ${team.name || ""}`.trim() || team.id || "Team";
}

function timeStringToSeconds(value) {
  const clean = normalizeTimeString(value);
  const [mm, ss] = clean.split(":").map((part) => Number.parseInt(part, 10));
  return mm * 60 + ss;
}

function secondsToTimeString(seconds) {
  const safe = Math.max(0, Number.isFinite(seconds) ? Math.floor(seconds) : 0);
  const mm = String(Math.floor(safe / 60)).padStart(2, "0");
  const ss = String(safe % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function normalizeTimeString(value) {
  const raw = String(value || "12:00").trim();
  const parts = raw.split(":");
  if (parts.length !== 2) return "12:00";
  const mm = toNonNegativeInt(parts[0], 12);
  const ss = Math.min(59, toNonNegativeInt(parts[1], 0));
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

function toSignedNumber(value, fallback) {
  const parsed = Number.parseFloat(String(value));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toNonNegativeInt(value, fallback) {
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return parsed;
}

function toPercentNumber(value, fallback) {
  const parsed = Number.parseFloat(String(value));
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, Math.min(100, parsed));
}

function toNumber(value, fallback) {
  const parsed = Number.parseFloat(String(value));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function formatSigned(value) {
  const n = toNumber(value, 0);
  return n > 0 ? `+${n}` : `${n}`;
}

function tickClock() {
  els.clock.textContent = new Date().toLocaleString([], {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function openProfileDialog() {
  if (!els.profileDialog || typeof els.profileDialog.showModal !== "function") return;

  if (state.profile) {
    const nameInput = els.profileForm.querySelector('input[name="name"]');
    const favPlayerInput = els.profileForm.querySelector('input[name="favoritePlayer"]');
    const favTeamInput = els.profileForm.querySelector('input[name="favoriteTeam"]');
    if (nameInput) nameInput.value = state.profile.name || "";
    if (favPlayerInput) favPlayerInput.value = state.profile.favoritePlayer || "";
    if (favTeamInput) favTeamInput.value = state.profile.favoriteTeam || "";
  }

  els.profileDialog.showModal();
}

function readJsonLocal(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

function deepCopy(value) {
  return JSON.parse(JSON.stringify(value));
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function escapeTextarea(value) {
  return String(value).replaceAll("</textarea", "&lt;/textarea");
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

init();
