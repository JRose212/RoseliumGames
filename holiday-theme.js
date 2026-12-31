// Holiday themes for every league page (Pokeball, Big Woof, Powderpuff).
// Purely additive: on a US holiday it sets data-holiday on <html> and adds
// a header stripe, a greeting banner, a small emoji on the league badge and
// a few drifting emoji (New Year's gets confetti and fireworks instead) - the league's own theme stays as it is. It only
// applies on the holiday itself (viewer's local date) and an open tab
// switches over at midnight, so the next day everything is back to normal.
//
// Preview any theme with ?holiday=<key> (e.g. ?holiday=halloween), or
// ?holiday=none to turn it off for that page load.
(function () {
  const nthWeekday = (year, month, weekday, n) => {
    const first = new Date(year, month, 1).getDay();
    return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
  };
  const lastWeekday = (year, month, weekday) => {
    const lastDate = new Date(year, month + 1, 0);
    return lastDate.getDate() - ((lastDate.getDay() - weekday + 7) % 7);
  };
  // Easter Sunday (Anonymous Gregorian algorithm) as [month, day].
  const easter = (year) => {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31) - 1;
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return [month, day];
  };

  const SUN = 0, MON = 1, THU = 4;

  // key, greeting, emoji (first one goes on the badge), colors [a, b, c],
  // and when it falls: (year) => [monthIndex, day].
  const holidays = [
    { key: "new-years-day", greeting: "Happy New Year!", emoji: ["🎉", "🎊", "✨", "🥂"], colors: ["#f5c542", "#c0c0c0", "#1d1d3b"], date: () => [0, 1] },
    { key: "mlk-day", greeting: "Honoring Dr. Martin Luther King Jr.", emoji: ["🕊️", "✊", "⭐"], colors: ["#3b3b98", "#f5c542", "#e2e2f0"], date: (y) => [0, nthWeekday(y, 0, MON, 3)] },
    { key: "valentines-day", greeting: "Happy Valentine's Day!", emoji: ["💖", "💘", "💕", "🌹"], colors: ["#e63973", "#ff9ec4", "#b5174f"], date: () => [1, 14] },
    { key: "presidents-day", greeting: "Happy Presidents' Day!", emoji: ["🇺🇸", "⭐", "🎩"], colors: ["#b22234", "#f5f5f5", "#3c3b6e"], date: (y) => [1, nthWeekday(y, 1, MON, 3)] },
    { key: "st-patricks-day", greeting: "Happy St. Patrick's Day!", emoji: ["☘️", "🍀", "🌈", "🪙"], colors: ["#169b62", "#7ed957", "#f5c542"], date: () => [2, 17] },
    { key: "easter", greeting: "Happy Easter!", emoji: ["🐣", "🥚", "🐰", "🌷"], colors: ["#c9a7f5", "#ffe58a", "#9ee6c4"], date: (y) => easter(y) },
    { key: "mothers-day", greeting: "Happy Mother's Day!", emoji: ["💐", "🌸", "💗"], colors: ["#f49ac1", "#ffd1e3", "#b05c8f"], date: (y) => [4, nthWeekday(y, 4, SUN, 2)] },
    { key: "memorial-day", greeting: "Memorial Day - remembering those who served.", emoji: ["🇺🇸", "🌺", "⭐"], colors: ["#b22234", "#f5f5f5", "#3c3b6e"], date: (y) => [4, lastWeekday(y, 4, MON)] },
    { key: "fathers-day", greeting: "Happy Father's Day!", emoji: ["👔", "🏆", "💙"], colors: ["#2f6fb5", "#9cc7ef", "#1b3c64"], date: (y) => [5, nthWeekday(y, 5, SUN, 3)] },
    { key: "juneteenth", greeting: "Happy Juneteenth!", emoji: ["✊🏾", "⭐", "🎉"], colors: ["#d62828", "#1f1f1f", "#2a9d4a"], date: () => [5, 19] },
    { key: "independence-day", greeting: "Happy 4th of July!", emoji: ["🎆", "🇺🇸", "🎇", "⭐"], colors: ["#b22234", "#f5f5f5", "#3c3b6e"], date: () => [6, 4] },
    { key: "labor-day", greeting: "Happy Labor Day!", emoji: ["🛠️", "🇺🇸", "⭐"], colors: ["#3c3b6e", "#f5c542", "#b22234"], date: (y) => [8, nthWeekday(y, 8, MON, 1)] },
    { key: "indigenous-peoples-day", greeting: "Indigenous Peoples' Day", emoji: ["🪶", "🌾", "🍂"], colors: ["#b5562c", "#e8b04a", "#2f6b4f"], date: (y) => [9, nthWeekday(y, 9, MON, 2)] },
    { key: "halloween", greeting: "Happy Halloween!", emoji: ["🎃", "👻", "🦇", "🕸️"], colors: ["#ff7a1a", "#6b2fb3", "#1a1a1a"], date: () => [9, 31] },
    { key: "veterans-day", greeting: "Thank you, veterans.", emoji: ["🇺🇸", "🎖️", "⭐"], colors: ["#b22234", "#f5f5f5", "#3c3b6e"], date: () => [10, 11] },
    { key: "thanksgiving", greeting: "Happy Thanksgiving!", emoji: ["🦃", "🍁", "🍂", "🥧"], colors: ["#e8742a", "#a8323e", "#e9b83c"], date: (y) => [10, nthWeekday(y, 10, THU, 4)] },
    { key: "christmas-eve", greeting: "Merry Christmas Eve!", emoji: ["🎄", "❄️", "⭐", "🎁"], colors: ["#c8102e", "#1e7b3c", "#f5f5f5"], date: () => [11, 24] },
    { key: "christmas", greeting: "Merry Christmas!", emoji: ["🎄", "🎁", "❄️", "⛄"], colors: ["#c8102e", "#1e7b3c", "#f5f5f5"], date: () => [11, 25] },
    { key: "new-years-eve", greeting: "Happy New Year's Eve!", emoji: ["🥳", "🎆", "✨", "🎊"], colors: ["#f5c542", "#8a5cf6", "#1d1d3b"], date: () => [11, 31] },
  ];

  const holidayFor = (date) => {
    const y = date.getFullYear();
    return holidays.find((h) => {
      const [month, day] = h.date(y);
      return month === date.getMonth() && day === date.getDate();
    }) || null;
  };

  // One-off: Christmas theme runs the whole stretch from Dec 15 through
  // Dec 25 2026 (not just the single calendar day the "christmas" entry
  // above normally matches), but only for Pokeball and Powderpuff - Big
  // Woof keeps the normal single-day-only behavior. Scoped to this one
  // year on purpose (not a standing rule for every December), and to
  // just those two leagues by URL path, since all three share this file.
  const CHRISTMAS_SEASON_START = new Date(2026, 11, 15, 0, 0, 0);
  const CHRISTMAS_SEASON_END = new Date(2026, 11, 26, 0, 0, 0); // exclusive - through end of Dec 25
  const inExtendedSeasonLeague = () => !window.location.pathname.includes("/big-woof-league/");

  // Same one-off idea as the Christmas stretch above: New Year's runs Dec
  // 30 2026 through Jan 3 2027 (covering both New Year's Eve and Day plus
  // the days around them, not just those two single calendar days), same
  // Pokeball/Powderpuff-only scoping, same one-year-only intent.
  const NEWYEAR_SEASON_START = new Date(2026, 11, 30, 0, 0, 0);
  const NEWYEAR_SEASON_END = new Date(2027, 0, 4, 0, 0, 0); // exclusive - through end of Jan 3

  const override = new URLSearchParams(window.location.search).get("holiday");
  const pickHoliday = () => {
    if (override === "none") return null;
    if (override) return holidays.find((h) => h.key === override) || null;
    const now = new Date();
    if (now >= CHRISTMAS_SEASON_START && now < CHRISTMAS_SEASON_END && inExtendedSeasonLeague()) {
      return holidays.find((h) => h.key === "christmas") || null;
    }
    if (now >= NEWYEAR_SEASON_START && now < NEWYEAR_SEASON_END && inExtendedSeasonLeague()) {
      return holidays.find((h) => h.key === "new-years-day") || null;
    }
    return holidayFor(now);
  };

  const root = document.documentElement;
  let decorations = [];

  const clear = () => {
    delete root.dataset.holiday;
    ["--holiday-a", "--holiday-b", "--holiday-c"].forEach((v) => root.style.removeProperty(v));
    decorations.forEach((el) => el.remove());
    decorations = [];
  };

  // Runs in <head> so data-holiday is on the page before first paint.
  const applyRootTheme = (h) => {
    root.dataset.holiday = h.key;
    root.style.setProperty("--holiday-a", h.colors[0]);
    root.style.setProperty("--holiday-b", h.colors[1]);
    root.style.setProperty("--holiday-c", h.colors[2]);
  };

  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    el.className = className;
    if (text) el.textContent = text;
    decorations.push(el);
    return el;
  };

  // New Year's (Eve and Day) swaps the drifting emoji for confetti shot in
  // from both sides of the screen, plus the occasional firework rising from
  // the bottom and bursting at a random height. Drawn on one canvas that
  // only animates while something is on screen, and stops for good once the
  // canvas is removed (see clear()).
  const startNewYearsParty = (canvas) => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const colors = ["#f5c542", "#ff5d8f", "#4dc3ff", "#8a5cf6", "#5be49b", "#ff8a3d"];
    const rand = (min, max) => min + Math.random() * (max - min);
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    let width = 0;
    let height = 0;
    let confetti = [];
    let rockets = [];
    let sparks = [];
    let running = false;
    let last = 0;

    const resize = () => {
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
    };

    const shootConfetti = () => {
      const count = width < 700 ? 22 : 45;
      const y = height * rand(0.45, 0.75);
      [1, -1].forEach((direction) => {
        for (let i = 0; i < count; i++) {
          confetti.push({
            x: direction === 1 ? -8 : width + 8,
            y: y + rand(-10, 10),
            vx: direction * width * rand(0.12, 0.95),
            vy: -height * rand(0.45, 1.25),
            size: rand(3.5, 6.5),
            angle: rand(0, Math.PI * 2),
            spin: rand(-7, 7),
            flip: rand(0, Math.PI * 2),
            flipSpeed: rand(5, 11),
            color: pick(colors),
            age: 0,
            life: rand(3.2, 5),
          });
        }
      });
    };

    const launchFirework = () => {
      rockets.push({
        x: width * rand(0.12, 0.88),
        drift: rand(-30, 30),
        targetY: height * rand(0.12, 0.65),
        color: pick(colors),
        age: 0,
        life: rand(0.9, 1.3),
      });
    };

    const explode = (x, y, color) => {
      const count = width < 700 ? 44 : 70;
      const reach = Math.min(width, height) * rand(0.45, 0.8);
      const second = pick(colors);
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + rand(-0.05, 0.05);
        const speed = reach * (i % 3 === 0 ? rand(0.35, 0.6) : rand(0.85, 1));
        sparks.push({
          x, y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color: i % 3 === 0 ? second : color,
          age: 0,
          life: rand(1.1, 1.8),
        });
      }
    };

    const step = (dt) => {
      confetti.forEach((c) => {
        c.age += dt;
        const drag = Math.exp(-1.7 * dt);
        c.vx *= drag;
        c.vy = c.vy * drag + 380 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.angle += c.spin * dt;
        c.flip += c.flipSpeed * dt;
      });
      confetti = confetti.filter((c) => c.age < c.life && c.y < height + 20);

      rockets.forEach((r) => {
        r.age += dt;
        if (r.age >= r.life) explode(r.x + r.drift, r.targetY, r.color);
      });
      rockets = rockets.filter((r) => r.age < r.life);

      sparks.forEach((s) => {
        s.age += dt;
        const drag = Math.exp(-2.4 * dt);
        s.vx *= drag;
        s.vy = s.vy * drag + 70 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
      });
      sparks = sparks.filter((s) => s.age < s.life);
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      ctx.lineCap = "round";

      confetti.forEach((c) => {
        ctx.save();
        ctx.globalAlpha = 0.85 * Math.min(1, c.life - c.age);
        ctx.translate(c.x, c.y);
        ctx.rotate(c.angle);
        ctx.scale(1, Math.cos(c.flip)); // tumbling paper
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.size / 2, -c.size * 0.3, c.size, c.size * 0.6);
        ctx.restore();
      });

      rockets.forEach((r) => {
        const at = (age) => {
          const t = Math.max(0, age / r.life);
          const eased = 1 - (1 - t) * (1 - t);
          return [r.x + r.drift * t, height + (r.targetY - height) * eased];
        };
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(...at(r.age - 0.08));
        ctx.lineTo(...at(r.age));
        ctx.stroke();
      });

      ctx.lineWidth = 3;
      sparks.forEach((s) => {
        ctx.globalAlpha = 0.9 * (1 - s.age / s.life);
        ctx.strokeStyle = s.color;
        ctx.beginPath();
        ctx.moveTo(s.x - s.vx * 0.06, s.y - s.vy * 0.06);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
    };

    const frame = (now) => {
      if (!canvas.isConnected) return;
      step(Math.min((now - last) / 1000, 0.05));
      last = now;
      draw();
      running = confetti.length + rockets.length + sparks.length > 0;
      if (running) requestAnimationFrame(frame);
    };

    // Fires an effect, then again after a random wait. Skipped while the
    // tab is in the background so nothing piles up for the return.
    const repeat = (effect, firstWait, minWait, maxWait) => {
      const run = () => {
        if (!canvas.isConnected) return;
        if (!document.hidden) {
          effect();
          if (!running) {
            running = true;
            last = performance.now();
            requestAnimationFrame(frame);
          }
        }
        setTimeout(run, rand(minWait, maxWait));
      };
      setTimeout(run, firstWait);
    };

    resize();
    const onResize = () => {
      if (canvas.isConnected) resize();
      else window.removeEventListener("resize", onResize);
    };
    window.addEventListener("resize", onResize);
    repeat(shootConfetti, 600, 30000, 30000);
    repeat(launchFirework, 2200, 4000, 9000);
  };

  const addDecorations = (h) => {
    const stickyTop = document.querySelector(".sticky-top");
    if (stickyTop) {
      stickyTop.appendChild(make("div", "holiday-stripe"));
      const banner = make("div", "holiday-banner");
      banner.setAttribute("role", "note");
      const text = document.createElement("span");
      text.className = "holiday-banner-text";
      text.textContent = `${h.emoji[0]} ${h.greeting} ${h.emoji[0]}`;
      banner.appendChild(text);
      stickyTop.insertAdjacentElement("afterend", banner);

      // Christmas gets a string-lights strip and a garland strip
      // stacked right under the greeting banner.
      if (h.key === "christmas") {
        const bulbColors = ["#ff4d4d", "#4dff88", "#4da6ff", "#ffd24d"];
        const lights = make("div", "holiday-lights");
        lights.setAttribute("aria-hidden", "true");
        for (let i = 0; i < 24; i++) {
          const bulb = document.createElement("span");
          bulb.className = "holiday-light-bulb";
          bulb.style.setProperty("--bulb-color", bulbColors[i % bulbColors.length]);
          bulb.style.animationDelay = `${(i * 0.18) % 2.4}s`;
          lights.appendChild(bulb);
        }
        banner.insertAdjacentElement("afterend", lights);

        const garland = make("div", "holiday-garland");
        garland.setAttribute("aria-hidden", "true");
        lights.insertAdjacentElement("afterend", garland);
      }
    }

    const badge = document.querySelector(".pokemon-nav-badge");
    if (badge) {
      const mark = make("span", "holiday-badge-mark", h.emoji[0]);
      mark.setAttribute("aria-hidden", "true");
      badge.appendChild(mark);
    }

    if (h.key === "new-years-eve" || h.key === "new-years-day") {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const canvas = make("canvas", "holiday-party");
      canvas.setAttribute("aria-hidden", "true");
      document.body.appendChild(canvas);
      startNewYearsParty(canvas);
      return;
    }

    const layer = make("div", "holiday-drift");
    layer.setAttribute("aria-hidden", "true");
    // Christmas: pieces 1, 5, 9 and 13 are real Poke Ball item sprites
    // (one of each ball below) and piece 7 is a Rare Candy, instead of
    // emoji - a nod to the league theme mixed into the snow.
    const balls = ["poke-ball", "ultra-ball", "master-ball", "heavy-ball"];
    for (let i = 0; i < 14; i++) {
      const isBall = h.key === "christmas" && i % 4 === 1;
      const isCandy = h.key === "christmas" && i === 7;
      const piece = document.createElement(isBall ? "img" : "span");
      if (isBall) {
        piece.className = "holiday-drift-piece holiday-drift-ball";
        piece.src = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/${balls[(i - 1) / 4]}.png`;
        piece.alt = "";
      } else if (isCandy) {
        piece.className = "holiday-drift-piece holiday-drift-candy";
      } else {
        piece.className = "holiday-drift-piece";
        piece.textContent = h.emoji[i % h.emoji.length];
      }
      piece.style.left = `${(i * 7.1 + (i % 3) * 2.3) % 100}%`;
      piece.style.animationDelay = `${-(i * 1.7) % 22}s`;
      piece.style.animationDuration = `${16 + (i % 5) * 2.5}s`;
      piece.style.fontSize = `${0.9 + (i % 4) * 0.25}rem`;
      layer.appendChild(piece);
    }
    document.body.appendChild(layer);

    // Christmas gets an extra snow layer on top of its normal drifting
    // emoji - plain small flakes falling straight-ish down, for a
    // snowier feel without overwhelming the page.
    if (h.key === "christmas") {
      const snow = make("div", "holiday-snow");
      snow.setAttribute("aria-hidden", "true");
      const flakes = ["❄", "❅", "❆"];
      for (let i = 0; i < 22; i++) {
        const flake = document.createElement("span");
        flake.className = "holiday-snow-piece";
        flake.textContent = flakes[i % flakes.length];
        flake.style.left = `${(i * 3.7 + (i % 5) * 1.9) % 100}%`;
        flake.style.animationDelay = `${-(i * 0.9) % 18}s`;
        flake.style.animationDuration = `${9 + (i % 7) * 1.4}s`;
        flake.style.fontSize = `${0.5 + (i % 5) * 0.18}rem`;
        flake.style.opacity = `${0.25 + (i % 4) * 0.12}`;
        snow.appendChild(flake);
      }
      document.body.appendChild(snow);
    }
  };

  const apply = () => {
    clear();
    const h = pickHoliday();
    if (!h) return;
    applyRootTheme(h);
    if (document.body) addDecorations(h);
    else document.addEventListener("DOMContentLoaded", () => { if (root.dataset.holiday === h.key) addDecorations(h); }, { once: true });
  };

  // Re-check just after each local midnight so an open tab picks up (or
  // drops) a holiday without a reload.
  const scheduleMidnight = () => {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
    setTimeout(() => {
      apply();
      scheduleMidnight();
    }, next - now);
  };

  apply();
  if (!override) {
    scheduleMidnight();
    // A laptop that slept through midnight can fire the timer late, so
    // also re-check whenever the tab comes back into view.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible") return;
      const h = pickHoliday();
      if ((h ? h.key : undefined) !== root.dataset.holiday) apply();
    });
  }
})();
