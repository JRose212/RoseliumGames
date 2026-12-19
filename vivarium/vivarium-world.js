// Vivarium world - maps, characters, objects and story for the game.
// Everything a writer would want to change lives here; the engine
// (vivarium-game.js) just runs it.
//
// Source of truth: the "Vivarium - Planning Hub" Google Sheet (Roadmap,
// Ideas, World bible, Characters, Chapter 1, Remmy). This file follows its
// Working / Accepted rows. Anything marked TBD there is kept vague here
// (Lou's species and pronouns, the human's origin, the password...).
//
// Audience: Vivarium is written for adults. Characters talk and act like
// grown-ups - swearing, drinking, smoking, flirting, dark humour, crime
// and moral grey areas are all fair game in dialogue, choices and
// actions. Write it like a 1930s noir for grown-ups, not a kids' game.
//
// Maps are rows of characters, one per tile, looked up in that room's
// legend. Dialogue is a list of steps:
//   "text"                         spoken by whoever you're talking to
//   { s: "Name", t: "text" }       spoken by someone else
//   { narr: "text" }               narration (no speaker)
//   { set: "flag" }                remember something (saved to the player)
//   { give: "itemId" }             put an item (from `items` below) in the
//                                  backpack - or, if it's full, the trunk at home
//   { take: "itemId" }             remove an item (backpack first, then home)
//   { pay: cents } / { earn: cents }  money out of / into the wallet
//   { buff: "coffee" }             a consumable kicks in (see `buffs` below)
//   { openStorage: true }          open the home trunk (backpack <-> trunk)
//   { choice: "text", options: [{ label, then: [...steps] }] }
//   (g) => [...steps]              decide at the moment, using g.has(flag),
//                                  g.is("charlie"), g.name, g.cash (cents),
//                                  g.stat("perception"), g.carrying(item),
//                                  g.owns(item) (backpack or home) etc.
//
// Stats (World bible W15 - proposals, not locked): everyone starts at 0;
// coffee, cigarettes, cognac and breakfast raise or lower them for a few
// minutes, and some dialogue options only appear when a stat is 1 or more.
(function () {
  // --- Map builder ---
  // legend: char -> tile name, or { tile, solid }. Anything not marked
  // solid is walkable.
  const buildRoom = (def) => {
    const rows = def.map;
    const height = rows.length;
    const width = rows[0].length;
    rows.forEach((row, y) => {
      if (row.length !== width) throw new Error(`${def.id}: row ${y} is ${row.length} wide, expected ${width}`);
    });
    const tiles = [];
    const solid = [];
    rows.forEach((row, y) => {
      tiles.push([]);
      solid.push([]);
      [...row].forEach((ch, x) => {
        const entry = def.legend[ch];
        if (!entry) throw new Error(`${def.id}: no legend entry for "${ch}" at ${x},${y}`);
        const info = typeof entry === "string" ? { tile: entry } : entry;
        tiles[y].push(info.tile);
        solid[y].push(Boolean(info.solid));
      });
    });
    return { ...def, width, height, tiles, solid };
  };

  // Shorthand for character looks.
  const look = (species, fur, coat, hat = "none", extra = {}) => ({ species, fur, coat, hat, ...extra });

  // "5c", "60c", "$1.00"
  const money = (cents) => (cents >= 100 ? `$${(cents / 100).toFixed(2)}` : `${cents}c`);

  // Remmy's Logic trait (Remmy tab): he reaches a confident conclusion from
  // whatever's in front of him. Sometimes he's right. Shown only when you
  // play Remmy.
  const remmyTake = (g, text) => (g.is("remmy") ? [{ narr: `Remmy's take: ${text}` }] : []);

  // The morning radio bulletin, heard at the alarm and on the set.
  const bulletin = [
    { s: "RADIO", t: "...repeat, police are asking residents to stay calm after reports of a human - yes, a human - near the old trolley yard this morning." },
    { s: "RADIO", t: "Witnesses describe it as tall, walking upright, with no fur, no feathers and no scales." },
    { s: "RADIO", t: "Authorities insist there is nothing to worry about. And now, a word from Crisp Flies, the breakfast that-" },
  ];

  // --- Elm Street (outdoors) ---

  const streetRows = (() => {
    const W = 28;
    const rows = [
      "ZRRRRRRRARRRRRRRARRRRRAOooOZ",
      "ZRRRRRRRARRRRRRRARRRRRAOooOZ",
      "ZCCCCCCCACCCCCCCACCCCCACCCCZ",
      "ZWBWBWBWFWBWBWBWFWBWBWFooooZ",
      "ZWBSSSBWFSSSSSSSFSSSSSFSSSSZ",
      "ZBBBDBBBFWWBGBWWFWBDBWFoEOoZ",
      "s".repeat(W),
      "s".repeat(W),
      "X" + "r".repeat(W - 2) + "X",
      "X" + "-".repeat(W - 2) + "X",
      "X" + "r".repeat(W - 2) + "X",
      "s".repeat(W),
      "s".repeat(W),
      "h".repeat(W),
      "T" + "g".repeat(W - 2) + "T",
      "T" + "g".repeat(W - 2) + "T",
      "T" + "g".repeat(W - 2) + "T",
      "T".repeat(W),
    ].map((row) => [...row]);
    const set = (x, y, ch) => (rows[y][x] = ch);
    // North sidewalk furniture
    set(3, 7, "L");
    set(14, 7, "L");
    set(25, 7, "L");
    set(21, 7, "k");
    // Charlie's cab, parked outside Lou's
    set(10, 8, "c");
    set(11, 8, "d");
    // South sidewalk
    set(6, 11, "P");
    set(7, 11, "b");
    set(16, 11, "H");
    set(22, 11, "L");
    // Park: gaps in the hedge, paths, fountain, benches, flowers, trees
    set(6, 13, "p");
    set(20, 13, "p");
    for (let x = 6; x <= 20; x++) set(x, 15, "p");
    set(6, 14, "p");
    set(20, 14, "p");
    set(13, 15, "N");
    set(10, 14, "n");
    set(16, 14, "n");
    set(3, 14, "f");
    set(24, 15, "f");
    set(4, 16, "f");
    set(2, 16, "T");
    set(9, 16, "T");
    set(17, 16, "T");
    set(25, 16, "T");
    set(12, 16, "f");
    return rows.map((row) => row.join(""));
  })();

  const rooms = {};

  // --- The flat tire (Chapter 1, S03) ---
  // Spare's in the trunk (needs the cab keys); the jack is missing. Ways to
  // get going: rent a jack off the hyenas (or catch them out - it's yours),
  // take the one Remmy finds in his coat, or pay Mack the mechanic.
  // Fixing it lets Charlie drive off after the human - the first near miss.

  const changeTire = [
    { narr: "You jack up the cab, wrestle the flat off and the spare on. Your good shirt will never recover." },
    { narr: "It's a little bald, but it's round. Round is all you ask of a tire." },
    { set: "fixedTire" },
  ];

  const nearMiss = [
    { narr: "You drive to the old trolley yard with the radio on. It talks about the human the whole way." },
    { narr: "By the time you get there it's rope, police whistles and a crowd breaking up." },
    { s: "OFFICER", t: "You missed it, pal. Whatever it was, it walked out the back twenty minutes ago." },
    { narr: "Twenty minutes. Story of your life." },
    { narr: "You drive back to Elm Street to think it over." },
    { set: "nearMiss1" },
    { narr: "(Chapter 1 continues from here. The trolley yard and the rest of the city are still being built.)" },
  ];

  const cab = (g) => {
    if (!g.is("charlie")) {
      return [
        { narr: "Charlie Kokee's cab. Checker yellow, dented in all the honest places." },
        ...(g.has("fixedTire") ? [] : [{ narr: "The front tire is flat as a pancake." }]),
        ...remmyTake(g, "slow leak, started Thursday. You can tell from the general vibe of it."),
      ];
    }
    if (g.has("fixedTire")) {
      return [
        { narr: g.has("nearMiss1") ? "Your cab. Back on four round tires, for now." : "Your cab, on four round tires. The meter's waiting." },
        {
          choice: "Drive to the old trolley yard?",
          options: [
            { label: "Drive", then: g.has("nearMiss1") ? [{ narr: "You've been. The human's long gone. You need a new lead." }] : nearMiss },
            { label: "Not yet", then: [] },
          ],
        },
      ];
    }
    const steps = [];
    if (!g.has("sawFlat")) {
      steps.push({ narr: "Your cab. Checker yellow, dented in all the honest places." });
      steps.push({ narr: "And the front tire is flat as a pancake. Of course it is. It's your day off." });
      steps.push({ set: "sawFlat" });
    } else {
      steps.push({ narr: "Your cab, sitting low on one side like it had a rough night too." });
    }
    // Perception spots that it wasn't an accident. Cognac makes it harder.
    if (!g.has("sawValve")) {
      if (g.stat("perception") >= 1) {
        steps.push({ narr: "You crouch for a closer look. No nail, no gash. The valve cap's gone - somebody let the air out. On purpose." });
        steps.push({ set: "sawValve" });
      } else if (g.stat("perception") < 0) {
        steps.push({ narr: "You crouch for a closer look. The tire is flat. Everything's a little flat this morning. The cognac agrees." });
      }
    }
    if (!g.carrying("keys")) {
      steps.push({ narr: "The spare's in the trunk, and the trunk's locked. Your keys are upstairs." });
      return steps;
    }
    if (!g.has("openedTrunk")) {
      steps.push({ narr: "You pop the trunk. The spare's there. The jack isn't." });
      steps.push({ narr: "You always keep the jack in there. Always. Somebody's been in your trunk." });
      steps.push({ set: "openedTrunk" });
    }
    if (g.carrying("jack")) {
      steps.push({
        choice: "Change the tire?",
        options: [
          { label: "Get to work", then: changeTire },
          { label: "Not yet", then: [] },
        ],
      });
    } else {
      steps.push({ narr: "No jack, no tire change. Somebody around here has to have one." });
    }
    return steps;
  };

  rooms.street = buildRoom({
    id: "street",
    name: "Elm Street",
    map: streetRows,
    legend: {
      R: { tile: "roof", solid: true },
      C: { tile: "cornice", solid: true },
      B: { tile: "brick", solid: true },
      W: { tile: "brickWindow", solid: true },
      S: { tile: "signBoard", solid: true },
      D: "door",
      G: "doorGlass",
      O: { tile: "stone", solid: true },
      o: { tile: "stoneWindow", solid: true },
      E: "stoneDoor",
      A: { tile: "alley", solid: true },
      F: { tile: "fence", solid: true },
      Z: { tile: "edgeWall", solid: true },
      s: "sidewalk",
      L: { tile: "lamp", solid: true },
      k: { tile: "kiosk", solid: true },
      r: "road",
      "-": "roadLine",
      X: { tile: "barricade", solid: true },
      c: { tile: "taxiLeft", solid: true },
      d: { tile: "taxiRight", solid: true },
      P: { tile: "busStop", solid: true },
      b: { tile: "bench", solid: true },
      H: { tile: "hydrant", solid: true },
      h: { tile: "hedge", solid: true },
      g: "grass",
      T: { tile: "tree", solid: true },
      f: "flowers",
      p: "path",
      N: { tile: "fountain", solid: true },
      n: { tile: "parkBench", solid: true },
    },
    signs: [
      { x: 3, y: 4, w: 3, text: "ELM APTS" },
      { x: 9, y: 4, w: 7, text: "LOU'S" },
      { x: 17, y: 4, w: 5, text: "DAILY CROAK" },
      { x: 23, y: 4, w: 4, text: "BRINDLE INS." },
    ],
    // Walk onto these tiles to go inside. A function picks the destination
    // when you get there (Charlie and Remmy live on different floors).
    warps: {
      "4,5": (g) => (g.is("remmy") ? { room: "remmyApt", x: 4, y: 7, dir: "up" } : { room: "apartment", x: 4, y: 7, dir: "up" }),
      "12,5": { room: "diner", x: 5, y: 8, dir: "up" },
      "24,5": { room: "office", x: 4, y: 7, dir: "up" },
    },
    npcs: [
      {
        id: "pip",
        name: "Pip",
        x: 22,
        y: 7,
        dir: "down",
        look: look("bird", "bird", "mustard", "cap", { hatShade: "tanDk", pants: "cocoa" }),
        talk: (g) => {
          if (g.has("boughtPaper")) return ["Read all about it! ...You already did. Go on, mister, scram!"];
          return [
            "EXTRA! EXTRA! HUMAN SPOTTED AT THE OLD TROLLEY YARD!",
            {
              choice: "Two cents for the Daily Croak, mister?",
              options: [
                {
                  label: "Buy one",
                  then:
                    g.cash >= 2
                      ? [
                          { pay: 2 },
                          { set: "boughtPaper" },
                          { give: "newspaper" },
                          { narr: "The headline reads: IS IT ONE OF THEM?" },
                          { narr: "Below it, a blurry photograph. A tall shape in a long coat. No ears you can see. No tail." },
                          "Spooky, huh? My granny says they used to be everywhere. Before.",
                        ]
                      : ["No dough, no news, mister. Go find your wallet."],
                },
                { label: "No thanks", then: ["Suit yourself! EXTRA! EXTRA!"] },
              ],
            },
          ];
        },
      },
      {
        id: "hutch",
        name: "Mrs. Hutch",
        x: 6,
        y: 6,
        dir: "down",
        turns: true,
        look: look("rabbit", "rabbit", "rose", "cloche", { hatShade: "teal", pants: "roseDk" }),
        talk: (g) => [
          g.is("charlie")
            ? "Charlie Kokee. You were singing under my window at two in the morning. Badly."
            : `Good morning, ${g.name}. Off to the insurance place? You'll be late. You're always late.`,
          "And now there's a creature with no fur walking around bold as brass. I've locked my door twice. Three times. I lost count.",
        ],
      },
      {
        id: "barker",
        name: "Officer Barker",
        x: 17,
        y: 12,
        dir: "left",
        turns: true,
        look: look("dog", "dog", "navy", "police", { pants: "navyDk" }),
        talk: (g) => [
          "Move along, citizen. Trolley yard's closed. Official business.",
          g.has("nearMiss1")
            ? "You went up there? Then you saw nothing, same as everybody. Keep it that way."
            : "If you hear about a human, you didn't. That's my advice.",
        ],
      },
      {
        id: "mole",
        name: "Commuter",
        x: 5,
        y: 11,
        dir: "right",
        look: look("mouse", "mouse", "ash", "fedora", { hatShade: "charcoal", pants: "charcoal" }),
        talk: ["The 7:15 is late.", "The 7:15 is always late. I've been waiting for the 7:15 since 1931."],
      },
      // Mack: the honest, expensive way to fix the tire.
      {
        id: "mack",
        name: "Mack",
        x: 9,
        y: 12,
        dir: "up",
        turns: true,
        look: look("dog", "dog", "olive", "cap", { hatShade: "oliveDk", pants: "charcoal" }),
        talk: (g) => {
          const intro = "Name's Mack. I fix things. Cars, mostly. Marriages, never.";
          if (!g.is("charlie") || !g.has("sawFlat") || g.has("fixedTire")) {
            return [intro, g.has("fixedTire") ? "Your cab's rolling again, I see. Didn't need me. Fine. I'm fine." : "Waiting on the bus to my garage. Like a sucker."];
          }
          return [
            "That your cab with the pancake tire? I seen it from here.",
            {
              choice: `${money(100)} and I swap it for you. Got a jack in my truck.`,
              options: [
                {
                  label: `Pay ${money(100)}`,
                  then: !g.carrying("keys")
                    ? ["Pop the trunk and I'll get to it.", { narr: "You pat your pockets. No keys. They're upstairs." }, "Come back when you can open your own car, pal."]
                    : g.cash < 100
                      ? ["You're short. I don't do credit. I did credit once. Once."]
                      : [
                          { pay: 100 },
                          { narr: "Mack gets the spare out, cranks up the cab, and has the tire changed before you've finished a cigarette." },
                          "There. Bald as my uncle, but she'll get you there.",
                          { set: "fixedTire" },
                          { set: "fixedByMack" },
                        ],
                },
                { label: "Too rich for me", then: ["Then I hope you like walking."] },
              ],
            },
          ];
        },
      },
      // The hyena hustlers (Characters N02). They took the jack out of
      // Charlie's trunk last night and now want to rent it back to him.
      ...[
        { id: "hyena1", x: 17, y: 7, dir: "down", coat: "brick" },
        { id: "hyena2", x: 18, y: 7, dir: "left", coat: "mustard" },
      ].map((h) => ({
        id: h.id,
        name: "Hyena",
        x: h.x,
        y: h.y,
        dir: h.dir,
        turns: true,
        look: look("hyena", "hyena", h.coat, "cap", { hatShade: "charcoal", pants: "charcoal" }),
        talk: (g) => {
          if (!g.is("charlie")) {
            return [
              `${g.name}! You still owe us - no, wait. We owe you. Heh. Forget we said anything.`,
              ...remmyTake(g, "these two are running a numbers racket out of the bus stop. Almost certainly."),
            ];
          }
          if (g.has("gotJack") || g.has("fixedTire")) return ["No hard feelings, cabbie! Heh heh heh."];
          if (!g.has("sawFlat")) return ["Heyyy, it's the cabbie! Rough night, huh? Heh heh heh.", "You look like you could use a hand with somethin'. Just a feelin'."];
          const options = [];
          if (g.cash >= 50) {
            options.push({
              label: `Pay ${money(50)}`,
              then: [{ pay: 50 }, { give: "jack" }, { set: "gotJack" }, "Pleasure doin' business! Heh heh."],
            });
          }
          if (g.stat("perception") >= 1) {
            options.push({
              label: "Look at that jack",
              then: [
                { narr: "Scratched into the handle, in your own handwriting: C. KOKEE." },
                { narr: "It's your jack. From your trunk." },
                "...Heh. Heh heh. What are the odds, huh?",
                { give: "jack" },
                { set: "gotJack" },
                { set: "caughtHyenas" },
                "Take it, take it. Call it a loan. No, a gift. We're givers.",
              ],
            });
          }
          if (g.has("knowsHyenas")) {
            options.push({
              label: "Molly saw you",
              then: [
                "Molly? Molly's got a big mouth. A big, beautiful mouth.",
                "...Fine. Here. We were just keepin' it safe for ya.",
                { give: "jack" },
                { set: "gotJack" },
                { set: "caughtHyenas" },
              ],
            });
          }
          if (g.stat("composure") >= 1 && g.cash >= 25) {
            options.push({
              label: "Haggle",
              then: [
                { narr: "You take a slow drag and look at them until they stop giggling." },
                "...Two bits? Two bits. For you. Heh.",
                { pay: 25 },
                { give: "jack" },
                { set: "gotJack" },
              ],
            });
          }
          options.push({ label: "No deal", then: ["Your loss, cabbie. Long walk to anywhere. Heh heh."] });
          return [
            "Flat tire? Ooh, tough break. Real tough.",
            { choice: `We happen to have a jack. Rent it to ya. ${money(50)}.`, options },
          ];
        },
      })),
    ],
    objects: {
      "6,11": (g) => [
        { narr: "BUS STOP - LINE 9 - DOWNTOWN." },
        { narr: "Someone has scratched into the paint: WHERE DID THEY GO?" },
        {
          choice: "Wait for the bus?",
          options: [
            { label: "Wait", then: [{ narr: "You wait. And wait." }, { narr: "The bus does not come. (The bus line opens in a later chapter.)" }] },
            { label: "Not now", then: [] },
          ],
        },
      ],
      "7,11": [{ narr: "A bench. Someone carved 'H + ?' into the armrest, a long time ago." }],
      "16,11": [{ narr: "A fire hydrant, freshly painted. It smells of turpentine and ambition." }],
      "21,7": [{ narr: "Pip's newsstand. Yesterday's papers are tied up with string. MAYOR PROMISES NEW TROLLEY LINE BY 1937." }],
      "10,8": (g) => cab(g),
      "11,8": (g) => cab(g),
      "13,15": (g) => [
        { narr: "A stone fountain. The statue in the middle is of... someone." },
        { narr: "Its face has been worn smooth by the weather. It has no muzzle, no beak, no whiskers. Just a face." },
        { narr: "The plaque underneath has been scraped away." },
        ...remmyTake(g, "a hairless otter. Classic otter jawline. Case closed."),
      ],
      "19,5": (g) =>
        g.carrying("skeletonKey")
          ? [
              { narr: "The Daily Croak. Locked. You try the skeleton key from your coat. It turns like it was made for this door." },
              { narr: "Inside: an empty newsroom and a corkboard of clippings about human sightings going back fifty years." },
              { narr: "No two of them agree. One says they flew. One says they lived underground. One says they were never here at all." },
              ...remmyTake(g, "they're all true. Different humans. Obviously."),
              { narr: "You lock up behind you. Nobody needs to know." },
            ]
          : [{ narr: "The Daily Croak. The door is locked." }, { narr: "A note is taped to the glass: GONE TO CHASE THE STORY. BACK NEVER, PROBABLY. - ED." }],
      "0,8": [{ narr: "DETOUR. ROAD CLOSED FOR REPAIRS." }, { narr: "It has been closed for repairs for six years." }],
      "0,9": [{ narr: "DETOUR. ROAD CLOSED FOR REPAIRS." }],
      "0,10": [{ narr: "DETOUR. ROAD CLOSED FOR REPAIRS." }],
      "27,8": [{ narr: "ROAD CLOSED. Beyond the barricade, the street fades into fog." }, { narr: "On foot, the rest of the city is a long way off." }],
      "27,9": [{ narr: "ROAD CLOSED. Beyond the barricade, the street fades into fog." }],
      "27,10": [{ narr: "ROAD CLOSED. Beyond the barricade, the street fades into fog." }],
    },
  });

  // --- Charlie's apartment (Chapter 1, S01) ---

  rooms.apartment = buildRoom({
    id: "apartment",
    name: "Apt 2B",
    map: [
      "wVwwKwMwVw",
      "QD....OpI.",
      "q.........",
      "U..uu....D",
      "U..uu.hJ..",
      "..........",
      "..........",
      "....m....Z",
    ],
    legend: {
      Z: { tile: "trunk", solid: true },
      w: { tile: "wall", solid: true },
      V: { tile: "wallWindow", solid: true },
      K: { tile: "wallClock", solid: true },
      M: { tile: "mirror", solid: true },
      ".": "floorWood",
      Q: { tile: "bedTop", solid: true },
      q: { tile: "bedBottom", solid: true },
      D: { tile: "counter", solid: true },
      O: { tile: "stove", solid: true },
      p: { tile: "coffeePot", solid: true },
      I: { tile: "icebox", solid: true },
      U: { tile: "bookshelf", solid: true },
      h: { tile: "armchair", solid: true },
      J: { tile: "radioTable", solid: true },
      u: "rug",
      m: "doormat",
    },
    // Stand on the mat and walk down to leave.
    exits: { "4,7": { dir: "down", to: { room: "street", x: 4, y: 6, dir: "down" } } },
    objects: {
      "9,7": [{ narr: "Your old steamer trunk. Everything you own that doesn't fit in a backpack." }, { openStorage: true }],
      "0,1": [{ narr: "Your bed. It makes a compelling argument." }, { narr: "But there's a human in town. When does that happen? Never. That's when." }],
      "0,2": [{ narr: "Your bed. It makes a compelling argument." }, { narr: "But there's a human in town. When does that happen? Never. That's when." }],
      // Nightstand: wallet, keys, smokes.
      "1,1": (g) =>
        g.has("tookWallet")
          ? [{ narr: "The nightstand. A ring from a glass of cognac and a matchbook with no matches." }]
          : [
              { narr: "The nightstand. Your wallet, your cab keys, and a crushed pack of Bayou Blends with a lighter tucked inside." },
              { set: "tookWallet" },
              { earn: 115 },
              { narr: "Wallet: $1.15. You spent the rest at Lou's last night, apparently." },
              { give: "keys" },
              { give: "smokes" },
            ],
      "4,0": [{ narr: "7:04 AM. Your day off. You forgot to switch the alarm off. Again." }],
      "6,0": (g) => [
        { narr: "A tired frog looks back at you. Last night is written all over your face, in cognac." },
        { narr: `You straighten your bow tie. Good morning, ${g.name}.` },
      ],
      "1,0": [{ narr: "Gray morning. Smoke from a hundred chimneys. Down at the curb, your cab is sitting funny." }],
      "8,0": [{ narr: "Next door, the lights are on at Lou's. Molly's already got the coffee going." }],
      "6,1": [{ narr: "The stove. You burnt the toast. You always burn the toast." }],
      "7,1": (g) => [
        { narr: "Yesterday's coffee, reheated. Black as your prospects." },
        {
          choice: "Drink a cup?",
          options: [
            { label: "Drink", then: [{ narr: "It's terrible. Your eyes open a little wider anyway." }, { buff: "coffee" }] },
            { label: "Leave it", then: [] },
          ],
        },
      ],
      "8,1": [{ narr: "The icebox. Half a lemon, a jar of pickled flies, and milk that turned on Thursday." }, { narr: "Breakfast of champions. Or you could eat at Lou's." }],
      // Liquor cabinet
      "9,3": [
        { narr: "The liquor cabinet. Mostly empty bottles, and one good cognac you were saving for a special occasion." },
        {
          choice: "A human in town counts, right?",
          options: [
            { label: "One for courage", then: [{ narr: "It goes down warm. You feel charming. You feel a little less sharp." }, { buff: "cognac" }] },
            { label: "It's 7 AM", then: [{ narr: "It is 7 AM. You close the cabinet. You feel proud of yourself, briefly." }] },
          ],
        },
      ],
      "0,3": [{ narr: "A strip of photo-booth pictures tucked in the shelf: you and four different dates. You're making the same face in all of them." }],
      "0,4": [{ narr: "A dusty book with no title. Inside, pictures of tall creatures with bare faces, walking dogs on leashes." }, { narr: "Dogs. On leashes. You close it quickly." }],
      "6,4": [{ narr: "Your armchair. It has a frog-shaped dent in it." }],
      "7,4": (g) =>
        g.has("heardRadio")
          ? [{ narr: "The radio alarm clock. No TV in here - the radio's the only company that talks back." }, { choice: "Turn it on?", options: [{ label: "Listen", then: [...bulletin, { narr: "You turn it off." }] }, { label: "Leave it", then: [] }] }]
          : [...bulletin, { set: "heardRadio" }],
    },
  });

  // --- Remmy's apartment (Remmy tab: top floor, big windows on main street) ---

  rooms.remmyApt = buildRoom({
    id: "remmyApt",
    name: "Top Floor",
    map: [
      "wVVVVVVVVw",
      "Q.....OpI.",
      "q.........",
      "U...uu....",
      "U...uu.hJ.",
      "..TT......",
      "..........",
      "....m....Z",
    ],
    legend: {
      Z: { tile: "trunk", solid: true },
      w: { tile: "wall", solid: true },
      V: { tile: "wallWindow", solid: true },
      ".": "floorWood",
      Q: { tile: "bedTop", solid: true },
      q: { tile: "bedBottom", solid: true },
      O: { tile: "stove", solid: true },
      p: { tile: "coffeePot", solid: true },
      I: { tile: "icebox", solid: true },
      U: { tile: "bookshelf", solid: true },
      h: { tile: "armchair", solid: true },
      J: { tile: "radioTable", solid: true },
      T: { tile: "desk", solid: true },
      u: "rug",
      m: "doormat",
    },
    exits: { "4,7": { dir: "down", to: { room: "street", x: 4, y: 6, dir: "down" } } },
    objects: {
      "9,7": [{ narr: "Your trunk. It's full of things you've been meaning to fix." }, { openStorage: true }],
      "0,1": [{ narr: "Your bed, made with military corners. You were up at five. You had a thought." }],
      "0,2": [{ narr: "Your bed, made with military corners. You were up at five. You had a thought." }],
      ...Object.fromEntries(
        [1, 2, 3, 4, 5, 6, 7, 8].map((x) => [
          `${x},0`,
          (g) => [
            { narr: "Big windows over the main street. You can see the whole block from up here: Lou's, the bus stop, Charlie's cab sitting low on one side." },
            ...remmyTake(g, "the human's hiding in plain sight. Somewhere on this street. You'd put money on it. You'd put Charlie's money on it."),
          ],
        ])
      ),
      "6,1": [{ narr: "The stove. Spotless. You don't cook, you assemble." }],
      "7,1": [
        { narr: "A percolator you rebuilt yourself. It only leaks a little." },
        {
          choice: "Pour a cup?",
          options: [
            { label: "Pour", then: [{ narr: "Strong enough to strip paint. Perfect." }, { buff: "coffee" }] },
            { label: "Later", then: [] },
          ],
        },
      ],
      "8,1": [{ narr: "Benjie's drawing is taped to the icebox: you, as a raccoon superhero, bigger than the building. You're wearing a cape." }, { narr: "Eight years old and already a better artist than you." }],
      "0,3": [{ narr: "A stack of bills, sorted by color. Under it, three IOUs - from other people, to you." }, { narr: "You'll get round to it. Everything works out." }],
      "0,4": [{ narr: "ACTUARIAL TABLES, VOL. III. You read it for fun. Nobody believes you." }],
      "7,4": [{ narr: "Your armchair. There's a screwdriver down the side of the cushion. There's always a screwdriver." }],
      "8,4": (g) => [
        { narr: "The radio alarm clock. You took it apart twice and it works better than new. Mostly." },
        { choice: "Turn it on?", options: [{ label: "Listen", then: [...bulletin, ...remmyTake(g, "the trolley company. Publicity stunt. They want that new line funded.")] }, { label: "Leave it", then: [] }] },
      ],
      "2,5": [{ narr: "Your workbench. A half-built radio, a half-built clock, a half-built birdhouse." }, { narr: "All of them will be finished. Someday. Probably." }],
      "3,5": [{ narr: "Your workbench. A half-built radio, a half-built clock, a half-built birdhouse." }, { narr: "All of them will be finished. Someday. Probably." }],
    },
  });

  // --- Lou's (Chapter 1, S02) ---

  // Molly: smart-mouthed, flirtatious, knows Charlie's usual. Coffee and
  // breakfast cost money and give buffs; she knows who was at his cab.
  const mollyMenu = (g) => {
    const options = [
      {
        label: `Coffee ${money(5)}`,
        then: g.cash >= 5 ? [{ pay: 5 }, { narr: "Molly pours. Black, scalding, perfect." }, { buff: "coffee" }, "Drink up, handsome. You look like you need eyes in the back of your head."] : ["You're broke, sugar. Water's free. So's my advice."],
      },
      {
        label: `Eggs ${money(15)}`,
        then: g.cash >= 15 ? [{ pay: 15 }, { narr: "Two eggs over easy, toast, and a look that says she knows exactly how your night went." }, { buff: "breakfast" }] : ["No dough, no eggs. That's the whole economy, hon."],
      },
      {
        label: "Ask about Lou",
        then: [
          "Lou? Heard the radio and tore out of here before I'd even tied my apron.",
          "Went to see this human for themselves. Left me running the place.",
          "And Lou's got tonight's password, so if you were planning a nightcap in the back, you're outta luck till Lou's back.",
          { set: "heardLou" },
        ],
      },
      {
        label: "Ask about the human",
        then: [
          "Depends who you ask. Hamm says it's a shaved bear in a raincoat. The milkman says it's seven feet tall and glows.",
          "I say anything with no fur'd freeze its ass off in this weather. Poor thing.",
        ],
      },
    ];
    if (g.is("charlie") && g.has("sawFlat") && !g.has("knowsHyenas") && !g.has("fixedTire")) {
      options.push({
        label: "Ask about my cab",
        then:
          g.stat("charisma") >= 1 || g.has("paidTab")
            ? [
                g.stat("charisma") >= 1 ? "Ooh, somebody's charming this morning. Fine, I'll tell you." : "Since you paid up like a gentleman...",
                "Those two hyena boys were hanging round your cab after you stumbled out. Giggling. Hyenas are always giggling, but still.",
                { set: "knowsHyenas" },
              ]
            : ["Your cab? Settle your tab and maybe I'll remember things, handsome."],
      });
    }
    if (g.is("charlie") && !g.has("paidTab")) {
      options.push({
        label: `Pay last night's tab ${money(60)}`,
        then: g.cash >= 60 ? [{ pay: 60 }, { set: "paidTab" }, "Well, look at you. A frog of his word. Don't let it go to your head."] : ["You're short. Shocking. Truly."],
      });
    }
    options.push({ label: "That's all", then: ["Holler if you need me. You know you will."] });
    return { choice: "What'll it be?", options };
  };

  rooms.diner = buildRoom({
    id: "diner",
    name: "Lou's",
    map: [
      "wVwwMwwMwwVb",
      "............",
      "===+====+==.",
      ".o.o.o.o.o..",
      "............",
      "B.........BB",
      "B..........B",
      "J..........B",
      ".....m......",
    ],
    legend: {
      w: { tile: "dinerWall", solid: true },
      V: { tile: "dinerWindow", solid: true },
      M: { tile: "wallMenu", solid: true },
      b: { tile: "door", solid: true },
      ".": "floorTile",
      "=": { tile: "dinerCounter", solid: true },
      "+": { tile: "dinerCounterPie", solid: true },
      o: { tile: "stool", solid: true },
      B: { tile: "booth", solid: true },
      J: { tile: "jukebox", solid: true },
      m: "dinerDoormat",
    },
    // Talk to whoever is standing behind these.
    counters: ["dinerCounter", "dinerCounterPie"],
    exits: { "5,8": { dir: "down", to: { room: "street", x: 12, y: 6, dir: "down" } } },
    npcs: [
      {
        id: "molly",
        name: "Molly",
        x: 4,
        y: 1,
        dir: "down",
        turns: true,
        look: look("rat", "rat", "mint", "none", { pants: "mintDk", accessory: "lipstick" }),
        talk: (g) => {
          if (!g.is("charlie")) {
            return [
              `Morning, ${g.name}. Coffee, and whatever theory you're selling today?`,
              ...remmyTake(g, "Molly knows more than she's saying. Everybody does. That's just good sense."),
              mollyMenu(g),
            ];
          }
          if (!g.has("metMolly")) {
            return [
              { set: "metMolly" },
              "Well, well. Look what crawled out of the pond. Morning, Charlie.",
              "The usual? Black coffee, eggs over easy, and an apology for last night?",
              {
                choice: "What happened last night?",
                options: [
                  { label: "Do I want to know?", then: ["You were a perfect gentleman. For about ten minutes.", "Then you serenaded the jukebox. It didn't call you back either."] },
                  { label: "I regret nothing", then: ["That's the spirit. Your tab regrets plenty, though."] },
                ],
              },
              mollyMenu(g),
            ];
          }
          return ["Back again? You're sweet on me, aren't you. Everybody is. It's exhausting.", mollyMenu(g)];
        },
      },
      {
        id: "hamm",
        name: "Mr. Hamm",
        x: 7,
        y: 3,
        dir: "up",
        look: look("pig", "pig", "cocoa", "fedora", { hatShade: "walnut", pants: "cocoaDk" }),
        talk: (g) => [
          "A human! Ha! It's a shaved bear in a raincoat. I've seen it done. At a wedding.",
          g.has("boughtPaper") ? "You bought that rag too? 'IS IT ONE OF THEM.' Is it one of my ass." : "And I'm the Queen of Sheba. Pass the ketchup.",
        ],
      },
      // Remmy, before work - the "Remmy at Lou's" encounter (Ideas I20),
      // only when you're playing Charlie. Free jack, if you humour him.
      {
        id: "remmy",
        name: "Remmy",
        x: 9,
        y: 4,
        dir: "left",
        turns: true,
        look: look("raccoon", "raccoon", "slate", "fedora", { hatShade: "charcoal", pants: "slateDk", accessory: "pocketsquare" }),
        when: (g) => g.is("charlie"),
        talk: (g) => {
          if (g.has("fixedTire")) {
            return [g.has("sawValve") ? "Let down on purpose, you say? Sabotage. What did I tell you." : "Rolling again? Told you. Sabotage. You're welcome.", "Me? Late for Brindle. They'll live."];
          }
          if (g.has("remmySpite")) return ["Oh, it's the frog who knows best. Fix it yourself. You said so."];
          if (g.has("gotJack")) return ["Got yourself a jack? Good. Now ask yourself who wanted you to need one."];
          if (!g.has("sawFlat")) {
            return [
              "Charlie. You look like a frog who lost a fight with a bottle. Sit. I've got a theory about this human business.",
              "It's the trolley company. Publicity. They want that new line funded. Mark my words.",
              "Me? Late for work. Again. Brindle and Sons will survive without me for ten more minutes.",
            ];
          }
          return [
            "A flat? Today? That's no accident, Charlie.",
            "Somebody doesn't want you finding that human. That fox lawyer, probably. He's had it in for your cab for years.",
            {
              choice: "Well?",
              options: [
                {
                  label: "You're right, Remmy",
                  then: [
                    "Course I'm right. Here.",
                    { narr: "Remmy rummages in his coat and pulls out a car jack. A full-sized car jack. From his coat." },
                    "Don't ask where it came from. I stopped asking years ago.",
                    { give: "jack" },
                    { set: "gotJack" },
                  ],
                },
                {
                  label: "It's just a flat",
                  then: [
                    "Just a flat. JUST a flat. That's exactly what they want you to think.",
                    "Tires don't just go flat, Charlie. Well, they do. But not like this. Not today. Not to you.",
                    "...Fine. Fix it yourself, then.",
                    { set: "remmySpite" },
                  ],
                },
              ],
            },
          ];
        },
      },
    ],
    objects: {
      "4,0": [{ narr: "MENU: EGGS 15c. TOAST 5c. FLYSIDE UP 20c. COFFEE 5c (BOTTOMLESS, LIKE LOU'S OPINIONS)." }],
      "7,0": [{ narr: "TODAY'S SPECIAL: WHATEVER MOLLY SAYS IT IS." }],
      "0,7": [{ narr: "A jukebox. It only plays one song: 'Tadpole Blues.'" }, { narr: "It looks at you like it remembers last night." }],
      "3,2": [{ narr: "A cherry pie under a glass dome. It looks at you. You look at it." }],
      "8,2": [{ narr: "Another pie. This one is labeled DO NOT. You respect that." }],
      "1,0": [{ narr: "Outside, Elm Street is waking up. A cab sits at the curb with a flat. Poor sap." }],
      "10,0": [{ narr: "A crack in the window has been taped over in the shape of an X." }],
      "0,5": [{ narr: "A booth. The seat squeaks when nobody is sitting in it." }],
      "0,6": [{ narr: "A booth. Someone left half a crossword. 7 down: 'Gone, but not forgotten' (6 letters)." }],
      "10,5": [{ narr: "The back booth. Somebody's initials and a phone number are carved into the table." }],
      "11,5": [{ narr: "The back booth. Somebody's initials and a phone number are carved into the table." }],
      "11,6": [{ narr: "A booth by the back door. Even in the morning it smells faintly of cigar smoke and bad decisions." }],
      "11,7": [{ narr: "A booth by the back door. Even in the morning it smells faintly of cigar smoke and bad decisions." }],
      // The speakeasy (S07): closed till evening, password required.
      "11,0": (g) => [
        { narr: "The back door. Steel, painted to look like wood. There's a slot at eye level." },
        {
          choice: "Knock?",
          options: [
            {
              label: "Knock",
              then: [
                { narr: "Nobody answers. A card is wedged in the slot: CLOSED TILL NINE. PASSWORD AT THE DOOR." },
                ...(g.is("charlie")
                  ? [{ narr: "You try last night's password. You can't remember last night's password. You can barely remember last night." }]
                  : remmyTake(g, "the password's 'Benjamin'. It's always something sentimental. ...It isn't 'Benjamin'.")),
                ...(g.has("heardLou") ? [{ narr: "Molly doesn't know tonight's password. Lou does, and Lou's off chasing the human." }] : []),
                { set: "knowsSpeakeasy" },
                { narr: "(The speakeasy opens in the evening, in a later update.)" },
              ],
            },
            { label: "Leave it", then: [] },
          ],
        },
      ],
    },
  });

  // --- Brindle & Sons Insurance (lobby) - Remmy's work ---

  rooms.office = buildRoom({
    id: "office",
    name: "Brindle & Sons Insurance",
    map: [
      "SwVwwKwwLw",
      ".P.......P",
      "..........",
      "...TYT....",
      "..........",
      "P........P",
      "..........",
      "....m.....",
    ],
    legend: {
      w: { tile: "officeWall", solid: true },
      V: { tile: "officeWindow", solid: true },
      K: { tile: "officeClock", solid: true },
      L: { tile: "elevator", solid: true },
      S: { tile: "stairs", solid: true },
      ".": "floorCarpet",
      T: { tile: "desk", solid: true },
      Y: { tile: "deskPhone", solid: true },
      P: { tile: "plant", solid: true },
      m: "officeMat",
    },
    counters: ["desk", "deskPhone"],
    exits: { "4,7": { dir: "down", to: { room: "street", x: 24, y: 6, dir: "down" } } },
    npcs: [
      {
        id: "hoot",
        name: "Miss Hoot",
        x: 4,
        y: 2,
        dir: "down",
        look: look("owl", "owl", "oxblood", "none", { pants: "walnut" }),
        talk: (g) =>
          g.is("remmy")
            ? ["Mr. Sutherland. Early, for once. I'll mark the calendar.", "Your claims are piling up like your excuses. Elevator's busted. Take the stairs."]
            : ["Can I help you? ...Oh. The cab driver.", "We don't insure taxis that smell of cognac, Mr. Kokee. Good day."],
      },
      {
        id: "whiskers",
        name: "Mr. Whiskers",
        x: 7,
        y: 1,
        dir: "up",
        turns: true,
        look: look("mouse", "mouse", "slate", "fedora", { hatShade: "cocoa", pants: "slateDk" }),
        talk: (g) =>
          g.is("remmy")
            ? ["Remmy. You still owe me a theory about the coffee machine.", "Elevator's out. Again. I've been waiting since Tuesday. I'm not sure which Tuesday."]
            : ["Elevator's out. Again.", "I've been waiting for it since Tuesday. I'm not sure which Tuesday."],
      },
    ],
    objects: {
      "0,0": (g) =>
        g.is("remmy")
          ? [{ narr: "The stairs. Seven flights up to Claims, and your desk." }, { narr: "Maybe later. (Your desk opens in a later chapter.)" }]
          : [{ narr: "Seven flights of stairs, for a job you don't have. Pass." }],
      "8,0": [{ narr: "The elevator. A sign: OUT OF ORDER. Below it, an older sign: OUT OF ORDER. Below that, an even older one." }],
      "5,0": (g) => [{ narr: g.is("remmy") ? "8:55 AM. Five minutes until you're officially late. Plenty of time." : "8:55 AM. Somebody else's problem. It's your day off." }],
      "2,0": [{ narr: "From up here you can see the whole of Elm Street. Pip is still shouting about the human." }],
      "4,3": [{ narr: "A black telephone. It's polished so well you can see your own tired face in it." }],
      "1,1": [{ narr: "A potted fern. It is doing better than you." }],
      "9,1": [{ narr: "A potted fern. Someone has been watering it with coffee." }],
      "0,5": [{ narr: "A potted fern. There is a tiny 'Employee of the Month' ribbon tied to it." }],
      "9,5": (g) => [{ narr: "A potted fern. It's plastic." }, ...remmyTake(g, "you noticed that in your first week. You told everyone. Nobody believed you.")],
    },
  });

  // --- Start of the game ---

  window.VivariumWorld = {
    // Bump when the story changes so much that old saves no longer make
    // sense; players with an older save start over with the new one.
    storyVersion: 2,
    rooms,
    money,
    // Fallbacks for anything a character doesn't set.
    start: { room: "apartment", x: 1, y: 2, dir: "down" },
    dayLabel: "MONDAY  7:04 AM",
    intro: [],
    // Consumables (World bible W15 - proposals). Each lasts `mins` real
    // minutes; taking the same one again restarts the clock.
    buffs: {
      coffee: { label: "Coffee", mins: 10, stats: { perception: 1 } },
      cigarette: { label: "Cigarette", mins: 10, stats: { composure: 1 } },
      cognac: { label: "Cognac", mins: 10, stats: { charisma: 1, perception: -1 } },
      breakfast: { label: "Breakfast", mins: 15, stats: { composure: 1 } },
    },
    statNames: { perception: "Perception", composure: "Composure", charisma: "Charisma" },
    // Everything the player can carry. The backpack holds 4 items, the
    // trunk at home holds 20 (limits live in vivarium-game.js). Items with
    // `use` can be used from the backpack.
    items: {
      keys: { name: "Cab Keys", about: "Your cab keys, on a ring with a rabbit's foot that isn't a rabbit's foot. You never asked." },
      smokes: { name: "Bayou Blends", about: "A crushed pack of cigarettes with a lighter tucked inside. Steadies the nerves.", useLabel: "Light one", use: [{ narr: "You light up. The world slows down to a speed you can handle." }, { buff: "cigarette" }] },
      flask: { name: "Hip Flask", about: "Dented silver, half full of cognac. For emergencies. Mondays count.", useLabel: "Take a nip", use: [{ narr: "Warm all the way down. You feel charming, and a little less sharp." }, { buff: "cognac" }] },
      jack: { name: "Car Jack", about: "A car jack. Heavy, greasy, and exactly what a flat tire needs." },
      newspaper: { name: "Daily Croak", about: "This morning's paper. IS IT ONE OF THEM? The photo is blurry enough to be anything. Or anyone." },
      umbrella: { name: "Umbrella", about: "Black, one bent spoke. It has survived three winters and one very bad date." },
      matchbook: { name: "Matchbook", about: "From the Blue Lantern Club. Six matches left. Someone wrote a phone number inside and you don't remember who." },
      photo: { name: "Photo of Benjie", about: "Your boy, gap-toothed and grinning, holding a fish bigger than his arm. You keep it on you. Always." },
      // Remmy's coat (Remmy tab): each time you play him, something new
      // turns up in his pocket. He doesn't know how it gets there.
      bikeChain: { name: "Bike Chain", about: "A greasy bike chain. You could start a car with this and a lighter. Probably." },
      skeletonKey: { name: "Skeleton Key", about: "An old brass skeleton key. Looks like it'd fit an old door. Like the ones on Elm Street." },
      whistle: { name: "Tin Whistle", about: "A tin whistle. It plays one note, badly." },
      cufflink: { name: "Cufflink", about: "One gold cufflink. Just the one. Initials R.J.S. - yours? You don't own cufflinks." },
      doorknob: { name: "Doorknob", about: "A glass doorknob with no door. You feel strongly that it's important." },
      cards: { name: "Deck of Cards", about: "A deck of cards with no aces. Somebody's been cheating, or somebody's about to." },
      soldier: { name: "Toy Soldier", about: "One of Benjie's tin soldiers. He'll be looking for this." },
      // Kept so saves from the first version still load cleanly.
      device: { name: "Black Glass", about: "A small rectangle of black glass. Warm, like something alive." },
      coin: { name: "Strange Coin", about: "Heavier than it looks. A face on one side - bare, no snout, no whiskers." },
    },
    remmyPocket: ["bikeChain", "skeletonKey", "whistle", "cufflink", "doorknob", "cards", "soldier"],
    homeStart: ["umbrella", "flask", "matchbook"],
    // Who the player can be (Characters tab). Charlie is the authored lead;
    // Remmy is playable straight away (Remmy tab). The others are concepts
    // only - kept here so older saves and other players still draw, but
    // they can't be picked.
    characters: {
      charlie: {
        name: "Charlie Kokee",
        species: "frog",
        pronouns: "he/him",
        accessory: "bowtie",
        accessoryLabel: "oxblood bow tie",
        playable: true,
        blurb: "A frog in his early thirties who drives a cab and drinks at Lou's. It's his day off. The radio says there's a human in town.",
        start: { room: "apartment", x: 1, y: 2, dir: "down" },
        dayLabel: "MONDAY 7:04 AM - DAY OFF",
        startCash: 0,
        homeStart: ["umbrella", "flask", "matchbook"],
        intro: [
          { narr: "BZZZT. The radio alarm clicks on at seven sharp." },
          ...bulletin,
          { narr: "You slap the radio quiet. It's your day off. You forgot to switch the alarm off. Again." },
          { narr: "Your head is pounding. Last night at Lou's is a little blurry around the edges." },
          { narr: "A human. In town. Nobody's seen one in... well. Nobody's seen one." },
          { narr: "Might be worth a look. Grab your wallet and keys off the nightstand." },
          { set: "heardRadio" },
        ],
      },
      remmy: {
        name: "Remmy",
        fullName: "Remmington J. Sutherland",
        species: "raccoon",
        pronouns: "he/him",
        accessory: "pocketsquare",
        accessoryLabel: "pocket square",
        playable: true,
        blurb: "Remmington J. Sutherland, 38. Insurance man at Brindle & Sons, tinkerer, dad to Benjie. Always sure of himself. Not always right. Something new turns up in his coat every time you play him.",
        start: { room: "remmyApt", x: 4, y: 5, dir: "down" },
        dayLabel: "MONDAY 7:04 AM",
        startCash: 240,
        homeStart: ["umbrella", "matchbook"],
        startBag: ["photo"],
        intro: [
          { narr: "The radio alarm clicks on at seven sharp. You were already awake. You're always already awake." },
          ...bulletin,
          { narr: "A human. You've already got a theory about that. You've got a theory about most things." },
          { narr: "Work at nine at Brindle & Sons. Plenty of time to crack this first." },
          { set: "heardRadio" },
        ],
      },
      earl: { name: "Earl Davis", species: "cricket", pronouns: "he/him", accessory: "spectacles", accessoryLabel: "wire spectacles" },
      lucy: { name: "Lucy Lane", species: "pangolin", pronouns: "she/her", accessory: "scarf", accessoryLabel: "brick-red scarf" },
      phineas: { name: "Phineas Mallard", species: "duck", pronouns: "he/him", accessory: "monocle", accessoryLabel: "brass monocle" },
    },
    // Species -> the word the story uses, and the fur/feather colour. The
    // bear/cat/dog/penguin entries are only here so very old saves still
    // draw the same.
    species: {
      frog: { label: "Frog", fur: "frog" },
      raccoon: { label: "Raccoon", fur: "raccoon" },
      cricket: { label: "Cricket", fur: "cricket" },
      pangolin: { label: "Pangolin", fur: "pangolin" },
      duck: { label: "Duck", fur: "duck" },
      bear: { label: "Bear", fur: "bear" },
      cat: { label: "Cat", fur: "tabby" },
      dog: { label: "Dog", fur: "dog" },
      penguin: { label: "Penguin", fur: "penguin" },
    },
    // The player's own character. Saves store { character, hat, coat };
    // older ones { species, hat, coat } with no accessory.
    playerLook: (choice) => {
      const character = window.VivariumWorld.characters[choice.character];
      const wanted = character ? character.species : choice.species;
      const kind = window.VivariumWorld.species[wanted] ? wanted : "frog";
      const coats = {
        dark: ["navy", "charcoal"],
        navy: ["navy", "charcoal"],
        light: ["sand", "tanDk"],
        tweed: ["cocoa", "walnut"],
        gray: ["ash", "charcoal"],
        olive: ["olive", "oliveDk"],
      };
      const [coat, pants] = coats[choice.coat] || coats.navy;
      const hatColours = { fedora: "walnut", cap: "ash", cloche: "oxblood" };
      const hat = choice.hat || "fedora";
      return look(kind, window.VivariumWorld.species[kind].fur, coat, hat, {
        pants,
        hatShade: hatColours[hat] || "walnut",
        accessory: character ? character.accessory : "none",
      });
    },
  };
})();
