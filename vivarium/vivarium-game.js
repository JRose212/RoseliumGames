// Vivarium engine - runs the world defined in vivarium-world.js.
//
// Screen: 10x9 tiles of 16px (the original handheld's 160x144), drawn at
// 4x so text stays crisp, then scaled by CSS with nearest-neighbour.
//
// Accounts: the main Fantasy Pokeball Firebase project's logins (shared
// with the league, same sign-in on the same site). Saving and live
// multiplayer both use that project's Realtime Database:
//   vivarium/saves/{uid}     - one player's progress (only they can read it)
//   vivarium/presence/{uid}  - where they are right now (everyone signed in
//                              can read; removed automatically when their
//                              tab closes)
// Rules for both live in vivarium/database.rules.json.
(function () {
  const config = window.siteConfig || {};
  const ART = window.VivariumArt;
  const WORLD = window.VivariumWorld;
  const TILE = ART.TILE;
  const VIEW_W = 10;
  const VIEW_H = 9;
  const SCALE = 4;
  const STEP_MS = 230;
  const FADE_MS = 180;
  const SAVE_EVERY_MS = 15000;
  const STALE_PRESENCE_MS = 5 * 60 * 1000;
  const DB_URL = "https://pokemon-fantasy-football-default-rtdb.firebaseio.com";
  const FONT = '"Press Start 2P", monospace';
  const P = ART.PALETTE;

  const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const OPPOSITE = { up: "down", down: "up", left: "right", right: "left" };

  const $ = (id) => document.getElementById(id);
  const screenEl = $("viv-screen");
  if (!screenEl) return;
  const ctx = screenEl.getContext("2d");
  const authCardEl = $("viv-auth");
  const creatorEl = $("viv-creator");
  const gameEl = $("viv-game");
  const statusEl = $("viv-status");
  const onlineEl = $("viv-online");
  const saveStatusEl = $("viv-save-status");
  const whoEl = $("viv-who");
  const chatFormEl = $("viv-chat-form");
  const chatInputEl = $("viv-chat-input");
  const chatLogEl = $("viv-chat-log");

  const escapeHtml = (value) =>
    String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const showStatus = (text, isError) => {
    if (!text) {
      statusEl.hidden = true;
      return;
    }
    statusEl.hidden = false;
    statusEl.className = `viv-status${isError ? " viv-status--error" : ""}`;
    statusEl.textContent = text;
  };

  if (!config.firebaseConfig || config.firebaseConfig.apiKey === "YOUR_FIREBASE_API_KEY") {
    showStatus("Vivarium isn't configured yet.", true);
    return;
  }
  if (!firebase.apps.length) firebase.initializeApp({ ...config.firebaseConfig, databaseURL: DB_URL });
  const auth = firebase.auth();
  const rtdb = firebase.database();

  // ------------------------------------------------------------------
  // Game state
  // ------------------------------------------------------------------

  let user = null;
  let running = false;
  let saveEnabled = true;
  let dirty = false;
  let lastSaveAt = 0;

  const BAG_MAX = 4;
  const HOME_MAX = 20;

  const game = {
    name: "",
    look: null,
    flags: {},
    cash: 0, // cents
    buffs: {}, // buff id -> expiry time (ms since epoch)
    pocket: null, // Remmy's random coat item this session
    bag: [], // item ids, at most BAG_MAX
    home: [], // item ids in the trunk at home, at most HOME_MAX
    storageOpen: false,
    room: null,
    player: { x: 0, y: 0, dir: "down", fromX: 0, fromY: 0, moving: false, t: 0, step: 0 },
    path: [],
    dialogue: null,
    fade: null,
    banner: null,
    npcDirs: {},
    others: new Map(),
    bubbles: new Map(), // "me" or a player's uid -> { text, until }
    chatLog: [],
  };

  const api = {
    has: (flag) => Boolean(game.flags[flag]),
    carrying: (item) => game.bag.includes(item),
    owns: (item) => game.bag.includes(item) || game.home.includes(item),
    get bagFull() {
      return game.bag.length >= BAG_MAX;
    },
    get name() {
      return game.name;
    },
    // The word the story uses for you: "frog", "raccoon"...
    get species() {
      const choice = game.lookChoice || {};
      const character = WORLD.characters[choice.character];
      const kind = WORLD.species[character ? character.species : choice.species] || WORLD.species.frog;
      return kind.label.toLowerCase();
    },
    // "he/him" / "she/her" for the named characters; older saves made
    // before them fall back to "they/them".
    get pronouns() {
      const character = WORLD.characters[(game.lookChoice || {}).character];
      return character ? character.pronouns : "they/them";
    },
    // Which named character you're playing: g.is("charlie").
    is: (id) => (game.lookChoice || {}).character === id,
    get cash() {
      return game.cash;
    },
    // A stat's current value: the sum of every buff still in effect.
    stat: (name) => activeBuffs().reduce((sum, id) => sum + (WORLD.buffs[id].stats[name] || 0), 0),
  };

  const character = () => WORLD.characters[(game.lookChoice || {}).character] || {};

  const activeBuffs = () => {
    const now = Date.now();
    return Object.keys(game.buffs).filter((id) => WORLD.buffs[id] && game.buffs[id] > now);
  };

  const addBuff = (id) => {
    const buff = WORLD.buffs[id];
    if (!buff) return;
    game.buffs[id] = Date.now() + buff.mins * 60 * 1000;
    dirty = true;
    renderWallet();
    saveGame();
  };

  const changeCash = (cents) => {
    game.cash = Math.max(0, game.cash + cents);
    dirty = true;
    renderWallet();
    saveGame();
  };

  const setFlag = (flag) => {
    if (game.flags[flag]) return;
    game.flags[flag] = true;
    dirty = true;
    saveGame();
  };

  // --- Inventory ---

  const itemName = (id) => (WORLD.items[id] ? WORLD.items[id].name : id);

  // Story gives: backpack first; if it's full, the item waits in the trunk
  // at home. Returns the line of narration to show.
  const giveItem = (id) => {
    if (!WORLD.items[id]) return null;
    dirty = true;
    if (game.bag.length < BAG_MAX) {
      game.bag.push(id);
      renderBag();
      saveGame();
      return `(${itemName(id)} - into your backpack.)`;
    }
    if (game.home.length < HOME_MAX) {
      game.home.push(id);
      saveGame();
      return `(Your backpack's full. The ${itemName(id)} will be waiting in the trunk at home.)`;
    }
    return `(No room in your backpack or your trunk. You have to leave the ${itemName(id)} behind.)`;
  };

  const takeItem = (id) => {
    const from = game.bag.includes(id) ? game.bag : game.home.includes(id) ? game.home : null;
    if (!from) return;
    from.splice(from.indexOf(id), 1);
    dirty = true;
    renderBag();
    saveGame();
  };

  const room = () => WORLD.rooms[game.room];
  const key = (x, y) => `${x},${y}`;

  const visibleNpcs = () => (room().npcs || []).filter((npc) => !npc.when || npc.when(api));
  const npcAt = (x, y) => visibleNpcs().find((npc) => npc.x === x && npc.y === y);
  const objectAt = (x, y) => (room().objects || {})[key(x, y)];

  const inBounds = (x, y) => x >= 0 && y >= 0 && x < room().width && y < room().height;
  // Blocked: solid tiles, NPCs, and anything with an object on it (so a
  // locked door you can read is also a door you can't walk into).
  const blocked = (x, y) => !inBounds(x, y) || room().solid[y][x] || Boolean(objectAt(x, y)) || Boolean(npcAt(x, y));

  // ------------------------------------------------------------------
  // Movement, warps, interaction
  // ------------------------------------------------------------------

  const tryMove = (dir) => {
    const p = game.player;
    const turned = p.dir !== dir;
    p.dir = dir;
    const exit = (room().exits || {})[key(p.x, p.y)];
    if (exit && exit.dir === dir) {
      startWarp(exit.to);
      return;
    }
    const [dx, dy] = DIRS[dir];
    const nx = p.x + dx;
    const ny = p.y + dy;
    if (blocked(nx, ny)) {
      game.path = [];
      if (turned) sendPresence();
      return;
    }
    p.fromX = p.x;
    p.fromY = p.y;
    p.x = nx;
    p.y = ny;
    p.moving = true;
    p.t = 0;
    p.step += 1;
    dirty = true;
    sendPresence();
  };

  const finishStep = () => {
    const p = game.player;
    p.moving = false;
    const warp = (room().warps || {})[key(p.x, p.y)];
    if (warp) {
      game.path = [];
      startWarp(warp);
    }
  };

  // `to` may be a function of the game, e.g. a front door that leads to a
  // different apartment depending on who you're playing.
  const startWarp = (to) => {
    game.path = [];
    game.fade = { phase: "out", t: 0, to: typeof to === "function" ? to(api) : to };
  };

  const enterRoom = (to, { showBanner = true } = {}) => {
    game.room = to.room;
    const p = game.player;
    p.x = p.fromX = to.x;
    p.y = p.fromY = to.y;
    p.dir = to.dir || "down";
    p.moving = false;
    game.npcDirs = {};
    if (showBanner) game.banner = { text: room().name, until: performance.now() + 2200 };
    dirty = true;
    sendPresence();
    saveGame();
    renderOnline();
  };

  const facingTile = () => {
    const p = game.player;
    const [dx, dy] = DIRS[p.dir];
    return [p.x + dx, p.y + dy];
  };

  // Whatever is at (x, y) that the player could talk to / examine - or,
  // for a counter, whoever is standing on the far side of it.
  const interactionAt = (x, y, fromDir) => {
    const npc = npcAt(x, y);
    if (npc) return { npc };
    const obj = objectAt(x, y);
    if (obj) return { obj };
    if (inBounds(x, y) && (room().counters || []).includes(room().tiles[y][x])) {
      const [dx, dy] = DIRS[fromDir];
      const behind = npcAt(x + dx, y + dy);
      if (behind) return { npc: behind };
    }
    return null;
  };

  const interact = () => {
    const [x, y] = facingTile();
    const found = interactionAt(x, y, game.player.dir);
    if (!found) return;
    if (found.npc) {
      if (found.npc.turns !== false) game.npcDirs[found.npc.id] = OPPOSITE[game.player.dir];
      const lines = typeof found.npc.talk === "function" ? found.npc.talk(api) : found.npc.talk;
      startDialogue(lines, found.npc.name);
    } else {
      const lines = typeof found.obj === "function" ? found.obj(api) : found.obj;
      startDialogue(lines, null);
    }
  };

  // Breadth-first path over walkable tiles. Warp tiles are only allowed as
  // the destination (walking through a doorway would take you inside).
  const findPath = (goals) => {
    const p = game.player;
    const goalSet = new Set(goals.map(([x, y]) => key(x, y)));
    if (goalSet.has(key(p.x, p.y))) return [];
    const warps = room().warps || {};
    const queue = [[p.x, p.y]];
    const came = new Map([[key(p.x, p.y), null]]);
    while (queue.length) {
      const [x, y] = queue.shift();
      for (const [dir, [dx, dy]] of Object.entries(DIRS)) {
        const nx = x + dx;
        const ny = y + dy;
        const k = key(nx, ny);
        if (came.has(k) || blocked(nx, ny)) continue;
        if (warps[k] && !goalSet.has(k)) continue;
        came.set(k, { from: key(x, y), dir });
        if (goalSet.has(k)) {
          const dirs = [];
          let cur = k;
          while (came.get(cur)) {
            dirs.unshift(came.get(cur).dir);
            cur = came.get(cur).from;
          }
          return dirs;
        }
        queue.push([nx, ny]);
      }
    }
    return null;
  };

  // Click / tap on a tile: walk there, or walk up to it and interact.
  const handleTileClick = (tx, ty) => {
    const p = game.player;
    const exit = (room().exits || {})[key(tx, ty)];
    if (exit) {
      const path = findPath([[tx, ty]]);
      if (path) game.path = [...path, exit.dir];
      return;
    }
    const neighbours = Object.entries(DIRS).map(([dir, [dx, dy]]) => ({ x: tx - dx, y: ty - dy, face: dir }));
    const target = neighbours.some((n) => interactionAt(tx, ty, n.face)) || npcAt(tx, ty) || objectAt(tx, ty);
    if (target) {
      // Stand next to it (any side it can be reached from), face it, act.
      const reachable = neighbours.filter((n) => interactionAt(tx, ty, n.face) && (!blocked(n.x, n.y) || (n.x === p.x && n.y === p.y)));
      for (const n of reachable) {
        const path = findPath([[n.x, n.y]]);
        if (path) {
          game.path = [...path, { face: n.face }, { interact: true }];
          return;
        }
      }
      return;
    }
    // Counters: clicking the shopkeeper behind one goes to the counter.
    for (const n of neighbours) {
      if (inBounds(n.x, n.y) && (room().counters || []).includes(room().tiles[n.y][n.x]) && npcAt(tx, ty)) {
        handleTileClick(n.x, n.y);
        return;
      }
    }
    if (!blocked(tx, ty)) {
      const path = findPath([[tx, ty]]);
      if (path) game.path = path;
    }
  };

  // ------------------------------------------------------------------
  // Dialogue
  // ------------------------------------------------------------------

  const BOX = { x: 4, y: 96, w: 152, h: 44 }; // in game pixels
  const TEXT_PX = 6; // font size in game pixels
  const LINE_H = 10;
  const MAX_LINES = 3;

  const wrapText = (text, maxWidth) => {
    ctx.font = `${TEXT_PX * SCALE}px ${FONT}`;
    const words = String(text).split(" ");
    const lines = [];
    let line = "";
    words.forEach((word) => {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width / SCALE > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = test;
      }
    });
    if (line) lines.push(line);
    return lines;
  };

  const startDialogue = (lines, speaker) => {
    game.path = [];
    game.dialogue = { queue: [...(lines || [])], speaker, current: null };
    nextLine();
  };

  const nextLine = () => {
    const d = game.dialogue;
    while (d.queue.length) {
      const item = d.queue.shift();
      if (typeof item === "function") {
        d.queue.unshift(...(item(api) || []));
        continue;
      }
      if (item && item.set) {
        setFlag(item.set);
        continue;
      }
      if (item && item.give) {
        const line = giveItem(item.give);
        if (line) d.queue.unshift({ narr: line });
        continue;
      }
      if (item && item.take) {
        takeItem(item.take);
        continue;
      }
      if (item && item.pay) {
        changeCash(-item.pay);
        d.queue.unshift({ narr: `(-${WORLD.money(item.pay)}. ${WORLD.money(game.cash)} left.)` });
        continue;
      }
      if (item && item.earn) {
        changeCash(item.earn);
        continue;
      }
      if (item && item.buff) {
        addBuff(item.buff);
        const stats = Object.entries(WORLD.buffs[item.buff].stats)
          .map(([stat, n]) => `${n > 0 ? "+" : ""}${n} ${WORLD.statNames[stat] || stat}`)
          .join(", ");
        d.queue.unshift({ narr: `(${stats} for ${WORLD.buffs[item.buff].mins} minutes.)` });
        continue;
      }
      if (item && item.openStorage) {
        d.openStorage = true;
        continue;
      }
      let speaker = d.speaker;
      let text = item;
      let options = null;
      if (typeof item === "object") {
        if (item.narr !== undefined) {
          speaker = null;
          text = item.narr;
        } else if (item.choice !== undefined) {
          text = item.choice;
          options = item.options;
        } else {
          speaker = item.s ?? d.speaker;
          text = item.t;
        }
      }
      const maxLines = options ? MAX_LINES - 1 : MAX_LINES;
      const wrapped = wrapText(text, BOX.w - 12);
      if (wrapped.length > maxLines) {
        // Too long for one box - show the first part, queue the rest.
        const rest = wrapped.slice(maxLines).join(" ");
        const restItem = options ? { choice: rest, options } : speaker === null ? { narr: rest } : { s: speaker, t: rest };
        d.queue.unshift(restItem);
        d.current = { speaker, lines: wrapped.slice(0, maxLines), shown: 0, options: null };
      } else {
        d.current = { speaker, lines: wrapped, shown: 0, options };
      }
      d.current.total = d.current.lines.join("").length;
      d.choice = 0;
      return;
    }
    game.dialogue = null;
    if (d.openStorage) openStorage();
  };

  const advanceDialogue = () => {
    const c = game.dialogue.current;
    if (c.shown < c.total) {
      c.shown = c.total;
      return;
    }
    if (c.options) {
      const picked = c.options[game.dialogue.choice];
      game.dialogue.queue.unshift(...(picked.then || []));
    }
    nextLine();
  };

  // ------------------------------------------------------------------
  // Input
  // ------------------------------------------------------------------

  const held = [];
  const holdDir = (dir) => {
    if (!held.includes(dir)) held.push(dir);
  };
  const releaseDir = (dir) => {
    const i = held.indexOf(dir);
    if (i >= 0) held.splice(i, 1);
  };

  const pressA = () => {
    if (!running || game.fade || game.storageOpen) return;
    if (game.dialogue) advanceDialogue();
    else if (!game.player.moving) interact();
  };
  const pressB = () => {
    if (game.storageOpen) {
      closeStorage();
      return;
    }
    if (!running || !game.dialogue) return;
    const c = game.dialogue.current;
    if (c.options && c.shown >= c.total) game.dialogue.choice = c.options.length - 1;
    advanceDialogue();
  };
  const moveChoice = (dir) => {
    const c = game.dialogue && game.dialogue.current;
    if (!c || !c.options || c.shown < c.total) return false;
    if (dir === "up" || dir === "left") game.dialogue.choice = Math.max(0, game.dialogue.choice - 1);
    if (dir === "down" || dir === "right") game.dialogue.choice = Math.min(c.options.length - 1, game.dialogue.choice + 1);
    return true;
  };

  const KEY_DIRS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", w: "up", s: "down", a: "left", d: "right", W: "up", S: "down", A: "left", D: "right" };
  const typing = (event) => /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);

  window.addEventListener("keydown", (event) => {
    if (!running || typing(event)) return;
    if (game.storageOpen) {
      if (["x", "X", "Escape"].includes(event.key)) {
        event.preventDefault();
        closeStorage();
      }
      return;
    }
    const dir = KEY_DIRS[event.key];
    if (dir) {
      event.preventDefault();
      if (game.dialogue) {
        if (!event.repeat) moveChoice(dir);
        return;
      }
      holdDir(dir);
      game.path = [];
      return;
    }
    if ((event.key === "t" || event.key === "T" || event.key === "/") && chatInputEl && !game.dialogue) {
      event.preventDefault();
      held.length = 0;
      chatInputEl.focus();
      return;
    }
    if (["z", "Z", "Enter", " "].includes(event.key)) {
      event.preventDefault();
      if (!event.repeat) pressA();
    } else if (["x", "X", "Escape", "Backspace"].includes(event.key)) {
      event.preventDefault();
      if (!event.repeat) pressB();
    }
  });
  window.addEventListener("keyup", (event) => {
    const dir = KEY_DIRS[event.key];
    if (dir) releaseDir(dir);
  });
  window.addEventListener("blur", () => (held.length = 0));

  // On-screen buttons (phones / touch).
  document.querySelectorAll("[data-viv-dir]").forEach((btn) => {
    const dir = btn.dataset.vivDir;
    const down = (event) => {
      event.preventDefault();
      if (game.dialogue) {
        moveChoice(dir);
        return;
      }
      game.path = [];
      holdDir(dir);
    };
    const up = () => releaseDir(dir);
    btn.addEventListener("pointerdown", down);
    btn.addEventListener("pointerup", up);
    btn.addEventListener("pointerleave", up);
    btn.addEventListener("pointercancel", up);
  });
  const bindButton = (id, fn) => {
    const btn = $(id);
    if (btn)
      btn.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        fn();
      });
  };
  bindButton("viv-btn-a", pressA);
  bindButton("viv-btn-b", pressB);

  // Click / tap the screen.
  screenEl.addEventListener("pointerdown", (event) => {
    if (!running || game.fade || game.storageOpen) return;
    const rect = screenEl.getBoundingClientRect();
    const gx = ((event.clientX - rect.left) / rect.width) * VIEW_W * TILE;
    const gy = ((event.clientY - rect.top) / rect.height) * VIEW_H * TILE;
    if (game.dialogue) {
      const c = game.dialogue.current;
      if (c.options && c.shown >= c.total) {
        const hit = optionRects.findIndex((r) => gx >= r.x && gx <= r.x + r.w && gy >= r.y && gy <= r.y + r.h);
        if (hit >= 0) {
          game.dialogue.choice = hit;
          advanceDialogue();
          return;
        }
      }
      advanceDialogue();
      return;
    }
    const cam = camera();
    handleTileClick(Math.floor((gx + cam.x) / TILE), Math.floor((gy + cam.y) / TILE));
  });

  // ------------------------------------------------------------------
  // Update loop
  // ------------------------------------------------------------------

  const update = (dt, now) => {
    const p = game.player;

    if (game.fade) {
      game.fade.t += dt;
      if (game.fade.phase === "out" && game.fade.t >= FADE_MS) {
        enterRoom(game.fade.to);
        game.fade = { phase: "in", t: 0 };
      } else if (game.fade.phase === "in" && game.fade.t >= FADE_MS) {
        game.fade = null;
      }
    }

    if (p.moving) {
      p.t += dt;
      if (p.t >= STEP_MS) finishStep();
    }

    if (game.dialogue) {
      const c = game.dialogue.current;
      if (c && c.shown < c.total) c.shown = Math.min(c.total, c.shown + dt * 0.06);
    } else if (!p.moving && !game.fade && !game.storageOpen) {
      const dir = held[held.length - 1];
      if (dir) {
        tryMove(dir);
      } else if (game.path.length) {
        const next = game.path.shift();
        if (typeof next === "string") tryMove(next);
        else if (next.face) {
          if (game.player.dir !== next.face) {
            game.player.dir = next.face;
            sendPresence();
          }
        } else if (next.interact) interact();
      }
    }

    // Other players glide toward where they last said they were.
    const speed = TILE / STEP_MS;
    game.others.forEach((o) => {
      const tx = o.x * TILE;
      const ty = o.y * TILE;
      const dx = tx - o.px;
      const dy = ty - o.py;
      const dist = Math.abs(dx) + Math.abs(dy);
      if (dist > TILE * 3) {
        o.px = tx;
        o.py = ty;
      } else if (dist > 0) {
        const move = Math.min(dist, speed * dt);
        o.px += Math.sign(dx) * Math.min(Math.abs(dx), move);
        o.py += Math.sign(dy) * Math.min(Math.abs(dy), move);
        o.walk += move;
      }
      o.moving = dist > 0;
    });

    // NPCs who glance around now and then.
    visibleNpcs().forEach((npc) => {
      if (!npc.turns || game.dialogue) return;
      if (!npc._nextTurn || now > npc._nextTurn) {
        if (npc._nextTurn) game.npcDirs[npc.id] = ["down", "left", "right", "down"][Math.floor(Math.random() * 4)];
        npc._nextTurn = now + 2500 + Math.random() * 4000;
      }
    });

    if (dirty && saveEnabled && now - lastSaveAt > SAVE_EVERY_MS) saveGame();
  };

  // ------------------------------------------------------------------
  // Drawing
  // ------------------------------------------------------------------

  let optionRects = [];

  const playerPixel = () => {
    const p = game.player;
    if (!p.moving) return [p.x * TILE, p.y * TILE];
    const k = Math.min(1, p.t / STEP_MS);
    return [(p.fromX + (p.x - p.fromX) * k) * TILE, (p.fromY + (p.y - p.fromY) * k) * TILE];
  };

  const camera = () => {
    const [px, py] = playerPixel();
    const r = room();
    const viewW = VIEW_W * TILE;
    const viewH = VIEW_H * TILE;
    const mapW = r.width * TILE;
    const mapH = r.height * TILE;
    const cx = mapW <= viewW ? (mapW - viewW) / 2 : Math.max(0, Math.min(mapW - viewW, px + TILE / 2 - viewW / 2));
    const cy = mapH <= viewH ? (mapH - viewH) / 2 : Math.max(0, Math.min(mapH - viewH, py + TILE / 2 - viewH / 2));
    return { x: Math.round(cx), y: Math.round(cy) };
  };

  const drawSprite = (canvas, gx, gy) => ctx.drawImage(canvas, gx * SCALE, gy * SCALE, TILE * SCALE, TILE * SCALE);

  const box = (x, y, w, h) => {
    ctx.fillStyle = P[3];
    ctx.fillRect(x * SCALE, y * SCALE, w * SCALE, h * SCALE);
    ctx.fillStyle = P[0];
    ctx.fillRect((x + 1) * SCALE, (y + 1) * SCALE, (w - 2) * SCALE, (h - 2) * SCALE);
    ctx.strokeStyle = P[2];
    ctx.lineWidth = SCALE;
    ctx.strokeRect((x + 2.5) * SCALE, (y + 2.5) * SCALE, (w - 5) * SCALE, (h - 5) * SCALE);
  };

  const text = (str, gx, gy, sizePx, color, align = "left") => {
    ctx.font = `${sizePx * SCALE}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "top";
    ctx.fillText(str, gx * SCALE, gy * SCALE);
  };

  const nameTag = (name, gx, gy) => {
    ctx.font = `${3.5 * SCALE}px ${FONT}`;
    const w = ctx.measureText(name).width / SCALE + 4;
    const x = gx + TILE / 2 - w / 2;
    ctx.fillStyle = P[3];
    ctx.fillRect(x * SCALE, (gy - 7) * SCALE, w * SCALE, 6 * SCALE);
    text(name, gx + TILE / 2, gy - 6, 3.5, P[0], "center");
  };

  // A cream speech bubble with a little tail, centred over a character
  // whose sprite's top-left is (gx, gy). Kept inside the screen edges.
  const BUBBLE_TEXT = 4;
  // Work out where a bubble goes (without drawing it), so bubbles from
  // players standing close together can be stacked instead of overlapping.
  const layoutBubble = (str, gx, gy) => {
    ctx.font = `${BUBBLE_TEXT * SCALE}px ${FONT}`;
    const maxW = 84;
    const words = str.split(" ");
    const lines = [];
    let line = "";
    words.forEach((word) => {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width / SCALE > maxW && line) {
        lines.push(line);
        line = word;
      } else line = test;
    });
    if (line) lines.push(line);
    if (lines.length > 4) {
      lines.length = 4;
      lines[3] = `${lines[3].slice(0, -1)}…`;
    }
    const textW = Math.max(...lines.map((l) => ctx.measureText(l).width / SCALE));
    const w = Math.ceil(textW) + 6;
    const h = lines.length * 6 + 4;
    const cx = gx + TILE / 2;
    const x = Math.max(1, Math.min(VIEW_W * TILE - w - 1, Math.round(cx - w / 2)));
    const y = Math.max(1, gy - h - 4);
    return { lines, x, y, w, h, cx };
  };

  const drawBubble = ({ lines, x, y, w, h, cx }) => {
    ctx.font = `${BUBBLE_TEXT * SCALE}px ${FONT}`;
    ctx.fillStyle = P[3];
    ctx.fillRect(x * SCALE, y * SCALE, w * SCALE, h * SCALE);
    ctx.fillStyle = P[0];
    ctx.fillRect((x + 1) * SCALE - 2, (y + 1) * SCALE - 2, (w - 2) * SCALE + 4, (h - 2) * SCALE + 4);
    // tail
    const tx = Math.max(x + 2, Math.min(x + w - 4, Math.round(cx - 1)));
    ctx.fillStyle = P[3];
    ctx.fillRect(tx * SCALE, (y + h) * SCALE - 2, 2 * SCALE, 2 * SCALE);
    ctx.fillStyle = P[0];
    ctx.fillRect(tx * SCALE + 2, (y + h - 1) * SCALE, 2 * SCALE - 4, SCALE + 2);
    lines.forEach((l, i) => text(l, x + 3, y + 2.5 + i * 6, BUBBLE_TEXT, P[3]));
  };

  const draw = (now) => {
    const r = room();
    const cam = camera();
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = P[3];
    ctx.fillRect(0, 0, screenEl.width, screenEl.height);

    // Tiles in view
    const x0 = Math.max(0, Math.floor(cam.x / TILE));
    const y0 = Math.max(0, Math.floor(cam.y / TILE));
    const x1 = Math.min(r.width - 1, Math.floor((cam.x + VIEW_W * TILE) / TILE));
    const y1 = Math.min(r.height - 1, Math.floor((cam.y + VIEW_H * TILE) / TILE));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) drawSprite(ART.tileCanvas(r.tiles[y][x]), x * TILE - cam.x, y * TILE - cam.y);
    }

    // Shop signs
    (r.signs || []).forEach((sign) => {
      const cx = sign.x * TILE + (sign.w * TILE) / 2 - cam.x;
      const cy = sign.y * TILE + 5 - cam.y;
      let size = 4;
      ctx.font = `${size * SCALE}px ${FONT}`;
      while (ctx.measureText(sign.text).width / SCALE > sign.w * TILE - 4 && size > 2.5) {
        size -= 0.5;
        ctx.font = `${size * SCALE}px ${FONT}`;
      }
      text(sign.text, cx, cy + (4 - size) / 2, size, P[3], "center");
    });

    // Characters, back to front
    const actors = [];
    visibleNpcs().forEach((npc) => {
      actors.push({ y: npc.y * TILE, gx: npc.x * TILE, look: npc.look, dir: game.npcDirs[npc.id] || npc.dir, frame: 0 });
    });
    game.others.forEach((o) => {
      if (o.room !== game.room) return;
      actors.push({ y: o.py, gx: o.px, look: o.look, dir: o.dir, frame: o.moving && Math.floor(o.walk / (TILE / 2)) % 2 === 0 ? 1 : 0, tag: o.name, id: o.id });
    });
    const [ppx, ppy] = playerPixel();
    const p = game.player;
    actors.push({ y: ppy, gx: ppx, look: game.look, dir: p.dir, frame: p.moving && p.t < STEP_MS / 2 ? 1 : 0, me: true, id: "me" });
    actors.sort((a, b) => a.y - b.y || (a.me ? 1 : -1));
    actors.forEach((a) => {
      const sprites = ART.characterSprites(a.look);
      drawSprite(sprites[a.dir][a.frame], Math.round(a.gx - cam.x), Math.round(a.y - cam.y) - 2);
    });
    actors.forEach((a) => {
      if (a.tag) nameTag(a.tag, Math.round(a.gx - cam.x), Math.round(a.y - cam.y) - 2);
    });
    // Speech bubbles go on top of everything except dialogue boxes. Lowest
    // on screen is placed first; any bubble that would overlap one already
    // placed is lifted above it.
    const placed = [];
    actors
      .slice()
      .sort((a, b) => b.y - a.y)
      .forEach((a) => {
        const bubble = a.id && game.bubbles.get(a.id);
        if (!bubble) return;
        if (now > bubble.until) {
          game.bubbles.delete(a.id);
          return;
        }
        const b = layoutBubble(bubble.text, Math.round(a.gx - cam.x), Math.round(a.y - cam.y) - 2 - (a.tag ? 8 : 0));
        let moved = true;
        while (moved) {
          moved = false;
          for (const o of placed) {
            const overlaps = b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h + 2 && o.y < b.y + b.h + 2;
            if (overlaps && b.y > 1) {
              b.y = Math.max(1, o.y - b.h - 3);
              moved = true;
            }
          }
          if (b.y <= 1) break;
        }
        placed.push(b);
      });
    placed.reverse().forEach(drawBubble);

    // Room name banner
    if (game.banner && now < game.banner.until && !game.dialogue) {
      ctx.font = `${5 * SCALE}px ${FONT}`;
      const w = Math.min(152, ctx.measureText(game.banner.text).width / SCALE + 12);
      box(4, 4, w, 15);
      text(game.banner.text, 10, 9, 5, P[3]);
      if (game.banner.sub) {
        box(4, 20, Math.min(152, game.banner.sub.length * 4 + 12), 12);
        text(game.banner.sub, 10, 24, 4, P[2]);
      }
    }

    // Dialogue box
    optionRects = [];
    if (game.dialogue && game.dialogue.current) {
      const c = game.dialogue.current;
      box(BOX.x, BOX.y, BOX.w, BOX.h);
      if (c.speaker) {
        ctx.font = `${4.5 * SCALE}px ${FONT}`;
        const w = ctx.measureText(c.speaker).width / SCALE + 8;
        ctx.fillStyle = P[3];
        ctx.fillRect(BOX.x * SCALE, (BOX.y - 8) * SCALE, w * SCALE, 9 * SCALE);
        text(c.speaker, BOX.x + 4, BOX.y - 6, 4.5, P[0]);
      }
      let remaining = Math.floor(c.shown);
      c.lines.forEach((line, i) => {
        const part = line.slice(0, Math.max(0, remaining));
        remaining -= line.length;
        text(part, BOX.x + 6, BOX.y + 6 + i * LINE_H, TEXT_PX, P[3]);
      });
      const done = c.shown >= c.total;
      if (done && c.options) {
        // Options sit in their own box above the dialogue box.
        ctx.font = `${TEXT_PX * SCALE}px ${FONT}`;
        const widest = Math.max(...c.options.map((o) => ctx.measureText(o.label).width / SCALE));
        const w = widest + 20;
        const h = c.options.length * 11 + 8;
        const bx = BOX.x + BOX.w - w;
        const by = BOX.y - h - 1;
        box(bx, by, w, h);
        c.options.forEach((o, i) => {
          const oy = by + 5 + i * 11;
          if (i === game.dialogue.choice) text(">", bx + 5, oy, TEXT_PX, P[3]);
          text(o.label, bx + 12, oy, TEXT_PX, P[3]);
          optionRects.push({ x: bx, y: oy - 2, w, h: 11 });
        });
      } else if (done && Math.floor(now / 400) % 2 === 0) {
        text("v", BOX.x + BOX.w - 10, BOX.y + BOX.h - 11, TEXT_PX, P[2]);
      }
    }

    // Fade between rooms
    if (game.fade) {
      const k = Math.min(1, game.fade.t / FADE_MS);
      ctx.globalAlpha = game.fade.phase === "out" ? k : 1 - k;
      ctx.fillStyle = P[3];
      ctx.fillRect(0, 0, screenEl.width, screenEl.height);
      ctx.globalAlpha = 1;
    }
  };

  let lastFrame = 0;
  const frame = (now) => {
    if (!running) return;
    const dt = Math.min(100, now - (lastFrame || now));
    lastFrame = now;
    update(dt, now);
    draw(now);
    requestAnimationFrame(frame);
  };

  // ------------------------------------------------------------------
  // Saving (vivarium/saves/{uid})
  // ------------------------------------------------------------------

  const saveRef = () => rtdb.ref(`vivarium/saves/${user.uid}`);

  const saveGame = () => {
    if (!user || !saveEnabled || !game.room) return;
    const p = game.player;
    lastSaveAt = performance.now();
    dirty = false;
    saveRef()
      .set({
        name: game.name,
        look: game.lookChoice,
        room: game.room,
        x: p.x,
        y: p.y,
        dir: p.dir,
        flags: game.flags,
        v: WORLD.storyVersion,
        cash: game.cash,
        buffs: game.buffs,
        pocket: game.pocket,
        // The database drops empty lists, so `v` marks "has an inventory"
        // - a missing bag/home then really does mean empty.
        inv: { v: 1, bag: game.bag, home: game.home },
        updatedAt: firebase.database.ServerValue.TIMESTAMP,
      })
      .then(() => {
        saveStatusEl.textContent = `Progress saved ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
      })
      .catch((error) => {
        saveStatusEl.textContent = `Couldn't save: ${error.message}`;
      });
  };

  // ------------------------------------------------------------------
  // Live multiplayer (vivarium/presence/{uid})
  // ------------------------------------------------------------------

  let presenceRef = null;
  let presenceListening = false;
  let lastPresence = "";

  const sendPresence = () => {
    if (!presenceRef || !game.room) return;
    const p = game.player;
    const data = { name: game.name, look: game.lookChoice, room: game.room, x: p.x, y: p.y, dir: p.dir };
    const sig = JSON.stringify(data);
    if (sig === lastPresence) return;
    lastPresence = sig;
    presenceRef.set({ ...data, t: firebase.database.ServerValue.TIMESTAMP }).catch(() => {});
  };

  const roomName = (id) => (WORLD.rooms[id] ? WORLD.rooms[id].name : "somewhere");

  const renderOnline = () => {
    if (!onlineEl) return;
    const rows = [`<li><strong>${escapeHtml(game.name)}</strong> (you) <span>${escapeHtml(roomName(game.room))}</span></li>`];
    game.others.forEach((o) => rows.push(`<li><strong>${escapeHtml(o.name)}</strong> <span>${escapeHtml(roomName(o.room))}</span></li>`));
    onlineEl.innerHTML = rows.join("");
  };

  // --- Chat ---
  // Saying something writes { text, id } to your own presence/{uid}/say.
  // Everyone in the same room sees it as a speech bubble over your head
  // and a line in their "Chat nearby" log. The next position update
  // overwrites the presence doc (dropping "say"), which is fine - each
  // viewer already showed the bubble when it arrived.
  const CHAT_MAX = 80;
  const CHAT_LOG_MAX = 8;
  let lastChatAt = 0;

  const bubbleMs = (text) => Math.min(9000, 3500 + text.length * 70);

  const showBubble = (who, text) => {
    game.bubbles.set(who, { text, until: performance.now() + bubbleMs(text) });
  };

  const addChatLog = (name, text) => {
    game.chatLog.push({ name, text });
    if (game.chatLog.length > CHAT_LOG_MAX) game.chatLog.shift();
    if (!chatLogEl) return;
    chatLogEl.innerHTML = game.chatLog
      .map((line) => `<li><strong>${escapeHtml(line.name)}:</strong> ${escapeHtml(line.text)}</li>`)
      .join("");
    chatLogEl.scrollTop = chatLogEl.scrollHeight;
  };

  const sendChat = (raw) => {
    const text = String(raw || "").replace(/\s+/g, " ").trim().slice(0, CHAT_MAX);
    if (!text || !running) return false;
    const now = performance.now();
    if (now - lastChatAt < 1200) return false; // no spamming
    lastChatAt = now;
    showBubble("me", text);
    addChatLog(game.name, text);
    if (presenceRef) {
      presenceRef
        .child("say")
        .set({ text, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: firebase.database.ServerValue.TIMESTAMP })
        .catch(() => {});
    }
    return true;
  };

  const upsertOther = (snap) => {
    if (snap.key === user.uid) return;
    const v = snap.val();
    if (!v || typeof v.x !== "number" || typeof v.y !== "number") return;
    if (typeof v.t === "number" && Date.now() - v.t > STALE_PRESENCE_MS) return;
    const existing = game.others.get(snap.key);
    const look = WORLD.playerLook(v.look || {});
    const name = String(v.name || "Frog").slice(0, 16);
    if (existing && existing.room === v.room) {
      Object.assign(existing, { x: v.x, y: v.y, dir: DIRS[v.dir] ? v.dir : "down", look, name });
    } else {
      game.others.set(snap.key, {
        id: snap.key,
        name,
        look,
        room: v.room,
        x: v.x,
        y: v.y,
        px: v.x * TILE,
        py: v.y * TILE,
        dir: DIRS[v.dir] ? v.dir : "down",
        walk: 0,
        moving: false,
        lastSayId: existing ? existing.lastSayId : null,
      });
    }
    const other = game.others.get(snap.key);
    const say = v.say;
    if (say && typeof say.text === "string" && say.id && say.id !== other.lastSayId) {
      other.lastSayId = say.id;
      // Skip old lines (e.g. someone who spoke a while ago, then you joined).
      const fresh = typeof say.at !== "number" || Math.abs(Date.now() - say.at) < 20000;
      if (fresh && v.room === game.room) {
        const text = say.text.slice(0, CHAT_MAX);
        showBubble(snap.key, text);
        addChatLog(name, text);
      }
    }
    renderOnline();
  };

  const startPresence = () => {
    presenceRef = rtdb.ref(`vivarium/presence/${user.uid}`);
    presenceRef.onDisconnect().remove();
    lastPresence = "";
    sendPresence();
    if (presenceListening) return;
    presenceListening = true;
    const all = rtdb.ref("vivarium/presence");
    all.on("child_added", upsertOther, () => showStatus("Live multiplayer is offline - you can still play.", true));
    all.on("child_changed", upsertOther);
    all.on("child_removed", (snap) => {
      game.others.delete(snap.key);
      renderOnline();
    });
  };

  const stopPresence = () => {
    if (presenceRef) presenceRef.remove().catch(() => {});
    presenceRef = null;
    if (presenceListening) rtdb.ref("vivarium/presence").off();
    presenceListening = false;
    game.others.clear();
  };

  window.addEventListener("pagehide", () => {
    if (running && dirty) saveGame();
    if (presenceRef) presenceRef.remove().catch(() => {});
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && running && dirty) saveGame();
  });

  // ------------------------------------------------------------------
  // Starting up: sign-in -> load save (or make a character) -> play
  // ------------------------------------------------------------------

  // ------------------------------------------------------------------
  // Backpack panel + home trunk
  // ------------------------------------------------------------------

  const bagListEl = $("viv-bag");
  const bagCountEl = $("viv-bag-count");
  const storageEl = $("viv-storage");
  const storageBagEl = $("viv-storage-bag");
  const storageHomeEl = $("viv-storage-home");
  const storageBagCountEl = $("viv-storage-bag-count");
  const storageHomeCountEl = $("viv-storage-home-count");

  const knownItems = (list) => (Array.isArray(list) ? list : Object.values(list || {})).filter((id) => WORLD.items[id]);

  const loadInventory = (save) => {
    if (save.inv && save.inv.v) {
      game.bag = knownItems(save.inv.bag).slice(0, BAG_MAX);
      game.home = knownItems(save.inv.home).slice(0, HOME_MAX);
      return;
    }
    // New game: fill the trunk and the backpack with the character's things.
    game.home = [...(character().homeStart || WORLD.homeStart)];
    game.bag = [...(character().startBag || [])];
    dirty = true;
  };

  // Remmy's coat: each time you play him, the last odd thing in his pocket
  // is gone and a new one has turned up.
  const refillPocket = () => {
    if (!api.is("remmy")) return [];
    if (game.pocket) {
      const i = game.bag.indexOf(game.pocket);
      if (i >= 0) game.bag.splice(i, 1);
    }
    const pool = WORLD.remmyPocket.filter((id) => id !== game.pocket && !game.bag.includes(id) && !game.home.includes(id));
    if (!pool.length) return [];
    game.pocket = pool[Math.floor(Math.random() * pool.length)];
    dirty = true;
    return [{ narr: `You reach into your coat and find... a ${WORLD.items[game.pocket].name}. No idea how it got there.` }, { give: game.pocket }];
  };

  const examineItem = (id) => {
    if (!running || game.dialogue || game.storageOpen || game.fade) return;
    const item = WORLD.items[id];
    if (!item) return;
    const lines = [{ narr: `${item.name}. ${item.about}` }];
    if (item.use) {
      lines.push({
        choice: "Use it?",
        options: [
          { label: item.useLabel || "Use", then: item.use },
          { label: "Put it away", then: [] },
        ],
      });
    }
    startDialogue(lines, null);
    screenEl.focus();
  };

  // --- Wallet and how you're feeling (buffs) ---

  const walletEl = $("viv-wallet");
  const buffsEl = $("viv-buffs");

  const renderWallet = () => {
    if (walletEl) walletEl.textContent = WORLD.money(game.cash);
    if (!buffsEl) return;
    const now = Date.now();
    const rows = activeBuffs().map((id) => {
      const buff = WORLD.buffs[id];
      const mins = Math.max(1, Math.ceil((game.buffs[id] - now) / 60000));
      const stats = Object.entries(buff.stats)
        .map(([stat, n]) => `${n > 0 ? "+" : ""}${n} ${WORLD.statNames[stat] || stat}`)
        .join(", ");
      return `<li><strong>${escapeHtml(buff.label)}</strong> ${escapeHtml(stats)} <span>${mins} min</span></li>`;
    });
    buffsEl.innerHTML = rows.length ? rows.join("") : `<li class="viv-buffs-none">Nothing in your system. Yet.</li>`;
  };
  setInterval(() => {
    if (running) renderWallet();
  }, 15000);

  const slotsHtml = (list, max, action) =>
    Array.from({ length: max }, (_, i) => {
      const id = list[i];
      if (!id) return `<li class="viv-slot viv-slot--empty">empty</li>`;
      return `<li class="viv-slot"><button type="button" class="viv-slot-btn" data-${action}="${i}" title="${escapeHtml(WORLD.items[id].about)}">${escapeHtml(itemName(id))}</button></li>`;
    }).join("");

  const renderBag = () => {
    if (bagListEl) {
      bagCountEl.textContent = `${game.bag.length}/${BAG_MAX}`;
      bagListEl.innerHTML = slotsHtml(game.bag, BAG_MAX, "examine");
      bagListEl.querySelectorAll("[data-examine]").forEach((btn) =>
        btn.addEventListener("click", () => examineItem(game.bag[Number(btn.dataset.examine)]))
      );
    }
    if (game.storageOpen) renderStorage();
  };

  const renderStorage = () => {
    storageBagCountEl.textContent = `${game.bag.length}/${BAG_MAX}`;
    storageHomeCountEl.textContent = `${game.home.length}/${HOME_MAX}`;
    storageBagEl.innerHTML = slotsHtml(game.bag, BAG_MAX, "stash");
    storageHomeEl.innerHTML = slotsHtml(game.home, HOME_MAX, "grab");
    storageBagEl.querySelectorAll("[data-stash]").forEach((btn) => {
      btn.disabled = game.home.length >= HOME_MAX;
      btn.addEventListener("click", () => moveItem(game.bag, game.home, Number(btn.dataset.stash), HOME_MAX));
    });
    storageHomeEl.querySelectorAll("[data-grab]").forEach((btn) => {
      btn.disabled = game.bag.length >= BAG_MAX;
      btn.addEventListener("click", () => moveItem(game.home, game.bag, Number(btn.dataset.grab), BAG_MAX));
    });
  };

  const moveItem = (from, to, index, max) => {
    if (to.length >= max || !from[index]) return;
    to.push(from.splice(index, 1)[0]);
    dirty = true;
    renderBag();
    renderStorage();
    saveGame();
  };

  const openStorage = () => {
    if (!storageEl) return;
    held.length = 0;
    game.path = [];
    game.storageOpen = true;
    storageEl.hidden = false;
    renderStorage();
    const first = storageEl.querySelector("button");
    if (first) first.focus();
  };

  const closeStorage = () => {
    if (!game.storageOpen) return;
    game.storageOpen = false;
    storageEl.hidden = true;
    screenEl.focus();
  };

  if (storageEl) {
    $("viv-storage-close").addEventListener("click", closeStorage);
    storageEl.addEventListener("click", (event) => {
      if (event.target === storageEl) closeStorage();
    });
    storageEl.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        closeStorage();
      }
    });
  }

  const startGame = (save, isNew) => {
    game.name = save.name;
    game.lookChoice = save.look || { hat: "fedora", coat: "dark" };
    game.look = WORLD.playerLook(game.lookChoice);
    game.flags = save.flags || {};
    game.cash = typeof save.cash === "number" ? save.cash : character().startCash || 0;
    game.buffs = save.buffs || {};
    game.pocket = save.pocket || null;
    loadInventory(save);
    const start = character().start || WORLD.start;
    const spot = WORLD.rooms[save.room] ? save : start;
    authCardEl.hidden = true;
    creatorEl.hidden = true;
    gameEl.hidden = false;
    whoEl.textContent = character().fullName || game.name;
    const pocketLines = refillPocket();
    renderBag();
    renderWallet();
    enterRoom({ room: spot.room, x: spot.x, y: spot.y, dir: spot.dir }, { showBanner: false });
    game.banner = { text: room().name, sub: character().dayLabel || WORLD.dayLabel, until: performance.now() + 3500 };
    running = true;
    lastFrame = 0;
    requestAnimationFrame(frame);
    startPresence();
    const opening = [...(isNew ? character().intro || WORLD.intro : []), ...pocketLines];
    if (opening.length) startDialogue(opening, null);
    screenEl.focus();
  };

  if (chatFormEl) {
    chatFormEl.addEventListener("submit", (event) => {
      event.preventDefault();
      if (sendChat(chatInputEl.value)) chatInputEl.value = "";
      // Back to walking around, unless you're on a phone (keeps the
      // keyboard up so you can keep chatting).
      if (!window.matchMedia("(pointer: coarse)").matches) screenEl.focus();
    });
    chatInputEl.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        chatInputEl.blur();
        screenEl.focus();
      }
    });
    chatInputEl.addEventListener("focus", () => (held.length = 0));
  }

  const stopGame = () => {
    closeStorage();
    running = false;
    stopPresence();
    held.length = 0;
    game.bubbles.clear();
    game.chatLog = [];
    if (chatLogEl) chatLogEl.innerHTML = "";
    game.dialogue = null;
    game.room = null;
    gameEl.hidden = true;
  };

  // --- Character creator ---

  const creatorPreview = $("viv-creator-preview");
  const creatorCharacter = $("viv-creator-character");
  const creatorAbout = $("viv-creator-about");
  const creatorHat = $("viv-creator-hat");
  const creatorCoat = $("viv-creator-coat");

  creatorCharacter.innerHTML = Object.entries(WORLD.characters)
    .filter(([, c]) => c.playable)
    .map(([id, c]) => `<option value="${id}">${escapeHtml(c.fullName || c.name)}</option>`)
    .join("");

  const creatorChoice = () => ({ character: creatorCharacter.value, hat: creatorHat.value, coat: creatorCoat.value });

  const describeCharacter = () => {
    const c = WORLD.characters[creatorCharacter.value];
    const own = c.pronouns.startsWith("she") ? "her" : c.pronouns.startsWith("he") ? "his" : "their";
    creatorAbout.textContent = `${c.blurb || ""} Never without ${own} ${c.accessoryLabel}.`.trim();
  };

  const drawPreview = () => {
    const pctx = creatorPreview.getContext("2d");
    pctx.imageSmoothingEnabled = false;
    pctx.fillStyle = P[1];
    pctx.fillRect(0, 0, creatorPreview.width, creatorPreview.height);
    const sprites = ART.characterSprites(WORLD.playerLook(creatorChoice()));
    const size = creatorPreview.height - 16;
    ["down", "left", "up"].forEach((dir, i) => pctx.drawImage(sprites[dir][0], 8 + i * (size + 8), 8, size, size));
  };

  const showCreator = () => {
    authCardEl.hidden = true;
    gameEl.hidden = true;
    creatorEl.hidden = false;
    describeCharacter();
    drawPreview();
  };

  creatorCharacter.addEventListener("change", describeCharacter);
  [creatorCharacter, creatorHat, creatorCoat].forEach((el) => el.addEventListener("change", drawPreview));

  $("viv-creator-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const character = WORLD.characters[creatorCharacter.value];
    if (!character) return;
    if (saveEnabled) showStatus("");
    startGame({ name: character.name, look: creatorChoice(), ...(character.start || WORLD.start), flags: {} }, true);
  });

  // --- Sign in / create account ---

  const authMessageEl = $("viv-auth-message");
  const showAuthMessage = (text, isError) => {
    authMessageEl.hidden = !text;
    authMessageEl.className = `viv-status${isError ? " viv-status--error" : ""}`;
    authMessageEl.textContent = text || "";
  };
  const authEmail = () => $("viv-auth-email").value.trim();
  const authPassword = () => $("viv-auth-password").value;

  $("viv-auth-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      await auth.signInWithEmailAndPassword(authEmail(), authPassword());
    } catch (error) {
      showAuthMessage(error.message, true);
    }
  });
  $("viv-auth-create").addEventListener("click", async () => {
    try {
      // Vivarium-only account: no league team is created for it.
      await auth.createUserWithEmailAndPassword(authEmail(), authPassword());
    } catch (error) {
      showAuthMessage(error.message, true);
    }
  });
  $("viv-auth-reset").addEventListener("click", async () => {
    if (!authEmail()) {
      showAuthMessage("Type your email first, then click Forgot password.", true);
      return;
    }
    try {
      await auth.sendPasswordResetEmail(authEmail());
      showAuthMessage("Password reset email sent.", false);
    } catch (error) {
      showAuthMessage(error.message, true);
    }
  });
  $("viv-signout").addEventListener("click", async () => {
    if (running && dirty) saveGame();
    stopGame();
    await auth.signOut();
  });

  // Restart Story: delete this player's save and go back to making a
  // character. Stopping the game first means nothing re-saves behind it.
  $("viv-restart").addEventListener("click", async () => {
    if (!user) return;
    const ok = window.confirm(
      "Restart your story?\n\nThis wipes your progress - where you are, everything you've found out - and you'll pick a new character. It can't be undone."
    );
    if (!ok) return;
    stopGame();
    try {
      if (saveEnabled) await saveRef().remove();
      showStatus("");
    } catch (error) {
      showStatus(`Couldn't wipe your old save (${error.message}). Starting fresh anyway.`, true);
    }
    showCreator();
  });

  auth.onAuthStateChanged(async (signedIn) => {
    if (running) stopGame();
    user = signedIn;
    showStatus("");
    if (!user) {
      creatorEl.hidden = true;
      gameEl.hidden = true;
      authCardEl.hidden = false;
      return;
    }
    authCardEl.hidden = true;
    showStatus("Loading your save…");
    await document.fonts.load(`16px ${FONT}`).catch(() => {});
    try {
      // A database that doesn't exist yet can leave this hanging rather
      // than failing, so give up after a few seconds.
      const snap = await Promise.race([
        saveRef().get(),
        new Promise((_, reject) => setTimeout(() => reject(new Error("no answer from the database")), 8000)),
      ]);
      saveEnabled = true;
      showStatus("");
      if (snap.exists() && snap.val().v === WORLD.storyVersion) startGame(snap.val(), false);
      else {
        // A save from an older version of the story doesn't fit the new
        // one, so start over (the save is replaced once they pick).
        if (snap.exists()) showStatus("The story has been rewritten since you last played. Pick who you are and start the new day.", false);
        showCreator();
      }
    } catch (error) {
      saveEnabled = false;
      showStatus(`Couldn't reach Vivarium's database (${error.message}). You can play, but progress won't be saved.`, true);
      showCreator();
    }
  });
})();
