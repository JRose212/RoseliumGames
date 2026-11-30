// Vivarium world - maps, characters, objects and story for the game.
// Everything a writer would want to change lives here; the engine
// (vivarium-game.js) just runs it.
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
//   { openStorage: true }          open the home trunk (backpack <-> trunk)
//   { choice: "text", options: [{ label, then: [...steps] }] }
//   (g) => [...steps]              decide at the moment, using g.has(flag),
//                                  g.name (the player's name),
//                                  g.carrying(item) (in the backpack),
//                                  g.owns(item) (backpack or home) etc.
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
    // Parked taxi outside the diner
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
      { x: 9, y: 4, w: 7, text: "MOE'S DINER" },
      { x: 17, y: 4, w: 5, text: "DAILY CROAK" },
      { x: 23, y: 4, w: 4, text: "BRINDLE INS." },
    ],
    // Walk onto these tiles to go inside.
    warps: {
      "4,5": { room: "apartment", x: 4, y: 7, dir: "up" },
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
        talk: (g) =>
          g.has("boughtPaper")
            ? ["Read all about it! ...You already did. Go on, mister, scram!"]
            : [
                "EXTRA! EXTRA! STRANGE CREATURE SPOTTED AT THE OLD TROLLEY YARD!",
                {
                  choice: "Two cents for the Daily Croak, mister?",
                  options: [
                    {
                      label: "Buy one",
                      then: [
                        { set: "boughtPaper" },
                        { give: "newspaper" },
                        { narr: "You hand over two cents. The headline reads: IS IT ONE OF THEM?" },
                        { narr: "Below it, a blurry photograph. A tall shape in a long coat. No ears you can see. No tail." },
                        "Spooky, huh? My granny says they used to be everywhere. Before.",
                      ],
                    },
                    { label: "No thanks", then: ["Suit yourself! EXTRA! EXTRA!"] },
                  ],
                },
              ],
      },
      {
        id: "hutch",
        name: "Mrs. Hutch",
        x: 6,
        y: 6,
        dir: "down",
        turns: true,
        look: look("rabbit", "rabbit", "rose", "cloche", { hatShade: "teal", pants: "roseDk" }),
        talk: (g) =>
          g.has("heardRadio")
            ? [
                "Oh! You heard it too, didn't you? On the wireless?",
                "A creature with no fur, walking around bold as brass. I've locked my door twice. Three times. I lost count.",
              ]
            : [`Good morning, ${g.name}, dear. You look tired. You always look tired.`, `Do eat something. A ${g.species} can't live on coffee.`],
      },
      {
        id: "barker",
        name: "Officer Barker",
        x: 17,
        y: 12,
        dir: "left",
        turns: true,
        look: look("dog", "dog", "navy", "police", { pants: "navyDk" }),
        talk: (g) =>
          g.has("sawStranger")
            ? [`You look pale, citizen. Paler than usual. For a ${g.species}.`, "If you saw something, you didn't. That's my advice. Move along."]
            : ["Move along, citizen. Nothing to see here.", "...There's nothing to see here. Right? You'd tell me?"],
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
      "10,8": [{ narr: "A taxi. The driver, an old basset hound, is asleep at the wheel." }, { narr: "You decide not to wake him. (Taxis open in a later chapter.)" }],
      "11,8": [{ narr: "A taxi. The meter reads 0.00. The driver snores like a radiator." }],
      "13,15": [
        { narr: "A stone fountain. The statue in the middle is of... someone." },
        { narr: "Its face has been worn smooth by the weather. It has no muzzle, no beak, no whiskers. Just a face." },
        { narr: "The plaque underneath has been scraped away." },
      ],
      "19,5": [{ narr: "The Daily Croak. The door is locked." }, { narr: "A note is taped to the glass: GONE TO CHASE THE STORY. BACK NEVER, PROBABLY. - ED." }],
      "0,8": [{ narr: "DETOUR. ROAD CLOSED FOR REPAIRS." }, { narr: "It has been closed for repairs for six years." }],
      "0,9": [{ narr: "DETOUR. ROAD CLOSED FOR REPAIRS." }],
      "0,10": [{ narr: "DETOUR. ROAD CLOSED FOR REPAIRS." }],
      "27,8": [{ narr: "ROAD CLOSED. Beyond the barricade, the street fades into fog." }],
      "27,9": [{ narr: "ROAD CLOSED. Beyond the barricade, the street fades into fog." }],
      "27,10": [{ narr: "ROAD CLOSED. Beyond the barricade, the street fades into fog." }],
    },
  });

  // --- Your apartment ---

  rooms.apartment = buildRoom({
    id: "apartment",
    name: "Apt 2B",
    map: [
      "wVwwKwMwVw",
      "Q.....OpI.",
      "q.........",
      "U..uu.....",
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
      "0,1": [{ narr: "Your bed. Still warm. It is calling your name." }, { narr: "No. It's Monday." }],
      "0,2": [{ narr: "Your bed. Still warm. It is calling your name." }, { narr: "No. It's Monday." }],
      "4,0": [{ narr: "7:02 AM. The bus comes at 7:15." }, { narr: "Probably." }],
      "6,0": (g) => [
        { narr: `A tired ${g.species} looks back at you.` },
        { narr: `You straighten your tie. It un-straightens itself. Good morning, ${g.name}.` },
      ],
      "1,0": [{ narr: "Gray morning. Smoke from a hundred chimneys. The city is already awake, and it didn't wait for you." }],
      "8,0": [{ narr: "Across the street, Moe is flipping the diner sign to OPEN." }],
      "6,1": [{ narr: "The stove. You burnt the toast. You always burn the toast." }],
      "7,1": [{ narr: "The coffee is burnt too. You drink it anyway." }, { narr: "You feel 4% more awake." }],
      "8,1": [{ narr: "The icebox. A jar of pickled crickets and half a lemon." }, { narr: "Breakfast of champions." }],
      "0,3": [{ narr: "ACTUARIAL TABLES, VOL. III. You've read it twice. You're not sure why." }],
      "0,4": [{ narr: "A dusty book with no title. Inside, pictures of tall creatures with bare faces, walking dogs on leashes." }, { narr: "Dogs. On leashes. You close it quickly." }],
      "6,4": (g) => [{ narr: `Your armchair. It has a ${g.species}-shaped dent in it.` }],
      "7,4": (g) =>
        g.has("heardRadio")
          ? [{ narr: "The radio is playing a commercial for Crisp Flies. You turn it off." }]
          : [
              { narr: "You click on the radio." },
              { s: "RADIO", t: "...and in local news, police are asking residents to remain calm after reports of an unidentified creature near the old trolley yard." },
              { s: "RADIO", t: "Witnesses describe it as tall, walking upright, with no fur, no feathers and no scales." },
              { s: "RADIO", t: "Authorities insist there is nothing to worry about. And now, a word from Crisp Flies, the breakfast that-" },
              { narr: "You turn the radio off." },
              { set: "heardRadio" },
            ],
    },
  });

  // --- Moe's Diner ---

  // The stranger's coin, left on the back booth's table. Yours to take.
  const backBooth = (g) => {
    if (!g.has("sawStranger")) return [{ narr: "The back booth." }];
    if (g.has("tookCoin")) return [{ narr: "The back booth. Empty. Somebody's wiped the table like nothing happened." }];
    return [
      { narr: "The back booth. Empty. A single coin on the table. It isn't any coin you recognize." },
      {
        choice: "Take it?",
        options: [
          { label: "Pocket it", then: [{ give: "coin" }, { set: "tookCoin" }, { narr: "Finders keepers. Moe doesn't see. Or pretends not to." }] },
          { label: "Leave it", then: [{ narr: "Not your coin. Not your business." }] },
        ],
      },
    ];
  };

  rooms.diner = buildRoom({
    id: "diner",
    name: "Moe's Diner",
    map: [
      "wVwwMwwMwwVw",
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
        id: "moe",
        name: "Moe",
        x: 4,
        y: 1,
        dir: "down",
        turns: true,
        look: look("bear", "bear", "cream", "cap", { hatShade: "cream", pants: "slate" }),
        talk: (g) =>
          g.has("sawStranger")
            ? ["Who were you talking to back there, pal? That booth's been empty since I opened."]
            : ["Eggs are fresh. Well. Fresh-ish.", "Coffee's on the house if you stop looking at me like that."],
      },
      {
        id: "doris",
        name: "Doris",
        x: 2,
        y: 4,
        dir: "down",
        turns: true,
        look: look("cat", "ginger", "mint", "cloche", { hatShade: "cream", pants: "mintDk" }),
        talk: (g) =>
          g.has("sawStranger")
            ? ["Hon, you're white as a sheet. Sit down a minute.", "You keep staring at that back booth. There's nobody there. There's never anybody there."]
            : [`Morning, sugar. The usual? You look like you need three of them.`, "Pie's still warm. Don't tell Moe I said so."],
      },
      {
        id: "hamm",
        name: "Mr. Hamm",
        x: 7,
        y: 3,
        dir: "up",
        look: look("pig", "pig", "cocoa", "fedora", { hatShade: "walnut", pants: "cocoaDk" }),
        talk: (g) =>
          g.has("boughtPaper")
            ? ["Ha! Same paper as me. 'IS IT ONE OF THEM.' Bah.", "Humans. Next they'll say the moon's made of cheese. Which it ISN'T, before you ask."]
            : ["Says here they spotted one. A human. Ha!", "And I'm the Queen of Sheba. Pass the ketchup."],
      },
      {
        id: "stranger",
        name: "???",
        x: 9,
        y: 5,
        dir: "left",
        look: look("human", "skin", "trench", "fedora", { hatShade: "charcoal", pants: "charcoal" }),
        when: (g) => !g.has("sawStranger"),
        talk: (g) => [
          { narr: "A tall figure sits alone, newspaper raised. A long coat. A hat pulled low." },
          { narr: "It lowers the paper. Its face is bare. Smooth, pinkish skin. No snout. No whiskers. Small, flat ears." },
          "...You can see me?",
          "Sorry. I didn't mean to stare. I don't- I'm not sure how I got here.",
          {
            choice: "What year is it?",
            options: [
              { label: "1936", then: ["...Right. Of course it is.", "That's impossible. That's- right."] },
              { label: "Who are you?", then: ["I'm not supposed to be here. None of us are.", "Not anymore."] },
            ],
          },
          { narr: "Something outside catches its eye. It drops a coin on the table and slips out the back." },
          { narr: "It left something behind on the seat: a small rectangle of black glass. It's warm." },
          { narr: "You take it. You're not sure why." },
          { set: "sawStranger" },
          { set: "hasDevice" },
          { give: "device" },
        ],
      },
    ],
    objects: {
      "4,0": [{ narr: "MENU: EGGS 10c. TOAST 5c. FLY PIE 15c. COFFEE 5c (BOTTOMLESS, LIKE MOE'S SORROW)." }],
      "7,0": [{ narr: "TODAY'S SPECIAL: WHATEVER MOE SAYS IT IS." }],
      "0,7": [{ narr: "A jukebox. It only plays one song: 'Tadpole Blues.' It is playing it now." }],
      "3,2": [{ narr: "A cherry pie under a glass dome. It looks at you. You look at it." }],
      "8,2": [{ narr: "Another pie. This one is labeled DO NOT. You respect that." }],
      "1,0": [{ narr: "Outside, Elm Street is waking up. A taxi is parked at the curb. Its driver is very asleep." }],
      "10,0": [{ narr: "A crack in the window has been taped over in the shape of an X." }],
      "0,5": [{ narr: "A booth. The seat squeaks when nobody is sitting in it." }],
      "0,6": [{ narr: "A booth. Someone left half a crossword. 7 down: 'Gone, but not forgotten' (6 letters)." }],
      "10,5": (g) => backBooth(g),
      "11,5": (g) => backBooth(g),
      "11,6": [{ narr: "A booth by the back door. The door is propped open. Cold air drifts in." }],
      "11,7": [{ narr: "A booth by the back door. The door is propped open. Cold air drifts in." }],
    },
  });

  // --- Brindle & Sons Insurance (lobby) ---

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
          g.has("sawStranger")
            ? [`${g.name}. You look like you've seen a ghost.`, "Mr. Brindle doesn't pay you to see ghosts. He barely pays you to see numbers.", "Take the stairs. Seven flights. It'll clear your head."]
            : ["You're early. For once. Mr. Brindle isn't in yet.", "Elevator's busted again. Take the stairs.", "And straighten your tie."],
      },
      {
        id: "whiskers",
        name: "Mr. Whiskers",
        x: 7,
        y: 1,
        dir: "up",
        turns: true,
        look: look("mouse", "mouse", "slate", "fedora", { hatShade: "cocoa", pants: "slateDk" }),
        talk: ["Elevator's out. Again.", "I've been waiting for it since Tuesday. I'm not sure which Tuesday."],
      },
    ],
    objects: {
      "0,0": [{ narr: "The stairs. Seven flights up to the Claims department." }, { narr: "Maybe later. (Your desk opens in a later chapter.)" }],
      "8,0": [{ narr: "The elevator. A sign: OUT OF ORDER. Below it, an older sign: OUT OF ORDER. Below that, an even older one." }],
      "5,0": [{ narr: "8:55 AM. Five minutes until you are officially late." }],
      "2,0": [{ narr: "From up here you can see the whole of Elm Street. Pip is still shouting about the creature." }],
      "4,3": (g) =>
        g.carrying("device")
          ? [
              { narr: "The phone on the desk rings once." },
              { narr: "At the exact same moment, the black glass thing in your backpack buzzes." },
              { narr: "Then both go quiet." },
              { set: "deviceBuzzed" },
            ]
          : [{ narr: "A black telephone. It's polished so well you can see your own tired face in it." }],
      "1,1": [{ narr: "A potted fern. It is doing better than you." }],
      "9,1": [{ narr: "A potted fern. Someone has been watering it with coffee." }],
      "0,5": [{ narr: "A potted fern. There is a tiny 'Employee of the Month' ribbon tied to it." }],
      "9,5": [{ narr: "A potted fern. It's plastic. You've worked here four years and only just noticed." }],
    },
  });

  // --- Start of the game ---

  window.VivariumWorld = {
    rooms,
    start: { room: "apartment", x: 1, y: 2, dir: "down" },
    dayLabel: "MONDAY  7:02 AM",
    intro: [
      { narr: "The alarm clock has been ringing for a while." },
      { narr: "Somewhere in the walls, a radiator clanks like it has something to say." },
      { narr: "Another Monday in the city. Work at nine. Bus at 7:15. Coffee, if you're lucky." },
      { narr: "Nobody remembers where the humans went. Nobody really thinks about it anymore." },
      { narr: "Until today." },
    ],
    // Everything the player can carry. The backpack holds 4 items, the
    // trunk at home holds 20 (limits live in vivarium-game.js).
    items: {
      newspaper: { name: "Daily Croak", about: "This morning's paper. IS IT ONE OF THEM? The photo is blurry enough to be anything. Or anyone." },
      device: { name: "Black Glass", about: "A small rectangle of black glass the stranger left behind. Warm, like something alive. Your face looks back at you from it, tired." },
      coin: { name: "Strange Coin", about: "Heavier than it looks. A face on one side - bare, no snout, no whiskers. The date has been worn smooth." },
      umbrella: { name: "Umbrella", about: "Black, one bent spoke. It has survived three winters and one very bad date." },
      flask: { name: "Hip Flask", about: "Dented silver, half full of something that burns. For emergencies. Mondays count." },
      matchbook: { name: "Matchbook", about: "From the Blue Lantern Club. Six matches left. Someone wrote a phone number inside and you don't remember who." },
    },
    // What's already in the trunk on day one.
    homeStart: ["umbrella", "flask", "matchbook"],
    // Who the player can be. Each is a fixed character - name, species,
    // pronouns and a signature accessory are theirs; the hat and coat are
    // still the player's pick. More characters are still to come.
    characters: {
      charlie: { name: "Charlie Cokee", species: "frog", pronouns: "he/him", accessory: "bowtie", accessoryLabel: "oxblood bow tie" },
      remmy: { name: "Remmy", species: "raccoon", pronouns: "she/her", accessory: "pearls", accessoryLabel: "string of pearls" },
      earl: { name: "Earl Davis", species: "cricket", pronouns: "he/him", accessory: "spectacles", accessoryLabel: "wire spectacles" },
      lucy: { name: "Lucy Lane", species: "pangolin", pronouns: "she/her", accessory: "scarf", accessoryLabel: "brick-red scarf" },
      phineas: { name: "Phineas Mallard", species: "duck", pronouns: "he/him", accessory: "monocle", accessoryLabel: "brass monocle" },
    },
    // Species -> the word the story uses, and the fur/feather colour. The
    // bear/cat/dog/penguin entries are only here so saves made before the
    // named characters still draw the same; they can't be picked any more.
    // Saves from before species existed are frogs.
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
    // The player's own character. New saves store { character, hat, coat };
    // older ones { species, hat, coat } with no accessory. (Early saves
    // stored coat "dark" / "light"; still works.)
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
