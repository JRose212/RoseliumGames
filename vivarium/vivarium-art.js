// Vivarium art - every tile and character is painted in code onto a 16x16
// pixel grid, then baked into small canvases once at load. No image files
// to manage: a new tile is a new painter function, a new character is a
// new entry in vivarium-world.js with a species/hat/coat.
//
// Colour: a muted 1930s palette (faded, like a hand-tinted photograph or
// an art deco poster - nothing bright or saturated). A pixel is either
//   - a named colour from COLORS ("brick", "bottle", "mint"...), or
//   - a shade number 0-3 (light -> dark), which means "this tile's ramp":
//     each tile can have its own 4-colour ramp in TILE_RAMPS, so one
//     painter shape can be re-coloured without redrawing it.
//   -1 = transparent.
(function () {
  const COLORS = {
    // Neutrals
    ink: "#2b2420",
    cream: "#efe5cc",
    sand: "#d6c29a",
    umber: "#8a6c4e",
    tan: "#b9966f",
    tanDk: "#8f714f",
    walnut: "#5c4232",
    cocoa: "#735443",
    cocoaDk: "#4f3a2e",
    stone: "#bdb5a3",
    stoneDk: "#918a7a",
    ash: "#857f75",
    ashDk: "#625d56",
    charcoal: "#4a4641",
    charcoalDk: "#35322e",
    asphalt: "#5f5b55",
    asphaltDk: "#4b4843",
    // Greens
    sage: "#a3ad83",
    olive: "#717b4f",
    oliveDk: "#4d5536",
    bottle: "#3f5c4a",
    bottleDk: "#2e4337",
    mint: "#b4c7b1",
    mintDk: "#8aa18c",
    frog: "#8ea76b",
    frogDk: "#62764a",
    // Blues
    powder: "#a9bac0",
    slate: "#6b7d8b",
    slateDk: "#4c5a66",
    navy: "#434e63",
    navyDk: "#303848",
    teal: "#618b84",
    tealDk: "#466661",
    // Reds, pinks
    brick: "#a35d45",
    brickDk: "#76402f",
    rose: "#c99486",
    roseDk: "#a87366",
    oxblood: "#7b3d3b",
    oxbloodDk: "#582b2a",
    // Yellows
    butter: "#e5d49d",
    mustard: "#c6a24f",
    mustardDk: "#977a37",
    // Fur, feathers, skin
    skin: "#e0c2a5",
    skinDk: "#bf9c80",
    ginger: "#c48c5a",
    gingerDk: "#9a6a40",
    rabbit: "#ddd3c1",
    rabbitDk: "#b3a893",
    owl: "#9c8166",
    owlDk: "#735d48",
    bear: "#7d5c44",
    bearDk: "#5a412f",
    mouse: "#a69e92",
    mouseDk: "#7e776c",
    dog: "#b38b63",
    dogDk: "#8a6746",
    bird: "#a97c5a",
    birdDk: "#7e5a40",
    pig: "#d8a898",
    pigDk: "#b38274",
    trench: "#9d8c6a",
    trenchDk: "#76694f",
    raccoon: "#8b867c",
    raccoonDk: "#64605a",
    duck: "#e8e1cd",
    duckDk: "#c2b9a3",
    penguin: "#48494f",
    penguinDk: "#34353a",
    tabby: "#a39079",
    tabbyDk: "#7b6b58",
    cricket: "#8a8550",
    cricketDk: "#5f5b36",
    pangolin: "#a8916c",
    pangolinDk: "#76644a",
    rat: "#857767",
    ratDk: "#62574a",
    hyena: "#b8a073",
    hyenaDk: "#8a7550",
  };

  // Used by the game for its dialogue boxes and name tags.
  const PALETTE = [COLORS.cream, COLORS.sand, COLORS.umber, COLORS.ink];
  const DEFAULT_RAMP = ["cream", "sand", "umber", "ink"];
  const TILE = 16;

  // A colour's darker partner ("brick" -> "brickDk"), for shading details.
  const dark = (c) => (typeof c === "string" && COLORS[`${c}Dk`] ? `${c}Dk` : 2);

  // --- Pixel grid helpers ---

  const makeGrid = () => Array.from({ length: TILE }, () => new Array(TILE).fill(-1));

  const painter = (grid) => {
    const px = (x, y, s) => {
      if (x >= 0 && x < TILE && y >= 0 && y < TILE) grid[y][x] = s;
    };
    const rect = (x, y, w, h, s) => {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) px(i, j, s);
    };
    const fill = (s) => rect(0, 0, TILE, TILE, s);
    const hline = (x, y, w, s) => rect(x, y, w, 1, s);
    const vline = (x, y, h, s) => rect(x, y, 1, h, s);
    // Scatter a few pixels in a fixed, repeatable pattern (no Math.random,
    // so every tile of a kind looks the same and the map doesn't shimmer).
    const speckle = (points, s) => points.forEach(([x, y]) => px(x, y, s));
    return { px, rect, fill, hline, vline, speckle, grid };
  };

  // Dark outline around everything that isn't already dark - the classic
  // handheld look for characters.
  const outline = (grid) => {
    const out = grid.map((row) => row.slice());
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        if (grid[y][x] !== -1) continue;
        const neighbours = [
          [x - 1, y],
          [x + 1, y],
          [x, y - 1],
          [x, y + 1],
        ];
        if (neighbours.some(([i, j]) => i >= 0 && i < TILE && j >= 0 && j < TILE && grid[j][i] !== -1 && grid[j][i] !== 3)) {
          out[y][x] = 3;
        }
      }
    }
    return out;
  };

  const mirror = (grid) => grid.map((row) => row.slice().reverse());

  const RGB = Object.fromEntries(Object.entries(COLORS).map(([name, hex]) => [name, [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))]));

  const toCanvas = (grid, ramp = DEFAULT_RAMP) => {
    const canvas = document.createElement("canvas");
    canvas.width = TILE;
    canvas.height = TILE;
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(TILE, TILE);
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const s = grid[y][x];
        const o = (y * TILE + x) * 4;
        if (s === -1) continue;
        const rgb = RGB[typeof s === "number" ? ramp[s] : s];
        if (!rgb) throw new Error(`Unknown colour: ${s}`);
        image.data[o] = rgb[0];
        image.data[o + 1] = rgb[1];
        image.data[o + 2] = rgb[2];
        image.data[o + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  };

  // --- Tiles ---
  // Each painter gets the pixel helpers and draws one 16x16 tile.
  // Ground tiles use named colours, because other tiles are painted on top
  // of them (a lamp on the sidewalk) and must not re-colour them.

  const ground = {
    road: (p) => {
      p.fill("asphalt");
      p.speckle([[2, 3], [11, 1], [6, 9], [14, 12], [3, 13], [9, 6]], "asphaltDk");
      p.speckle([[7, 2], [13, 8], [1, 10]], "ash");
    },
    roadLine: (p) => {
      ground.road(p);
      p.rect(2, 7, 5, 2, "butter");
      p.rect(10, 7, 5, 2, "butter");
    },
    sidewalk: (p) => {
      p.fill("stone");
      p.hline(0, 15, 16, "stoneDk");
      p.vline(15, 0, 16, "stoneDk");
      p.hline(0, 7, 16, "stoneDk");
      p.speckle([[4, 3], [11, 11], [3, 12]], "stoneDk");
    },
    grass: (p) => {
      p.fill("sage");
      p.speckle([[2, 3], [3, 2], [10, 5], [11, 4], [6, 11], [7, 10], [13, 13], [14, 12]], "olive");
    },
    path: (p) => {
      p.fill("sand");
      p.speckle([[3, 4], [12, 2], [7, 9], [2, 13], [13, 12]], "tan");
    },
    floorWood: (p) => {
      // Long boards: a seam every 8 rows, the odd board end, some grain.
      p.fill("tan");
      p.hline(0, 7, 16, "tanDk");
      p.hline(0, 15, 16, "tanDk");
      p.vline(11, 0, 7, "tanDk");
      p.vline(4, 8, 7, "tanDk");
      p.speckle([[2, 3], [3, 3], [7, 4], [8, 4], [13, 2], [9, 11], [10, 11], [14, 12], [1, 12]], "sand");
    },
    floorTile: (p) => {
      p.fill("cream");
      p.rect(0, 0, 8, 8, "mint");
      p.rect(8, 8, 8, 8, "mint");
    },
    floorCarpet: (p) => {
      p.fill("oxblood");
      p.speckle([[1, 1], [5, 5], [9, 1], [13, 5], [1, 9], [5, 13], [9, 9], [13, 13]], "roseDk");
    },
    void: (p) => p.fill("ink"),
  };

  const tiles = {
    ...ground,

    // --- Outdoors: buildings ---
    roof: (p) => {
      p.fill(3);
      for (let y = 1; y < 16; y += 4) p.hline(0, y, 16, 2);
      p.speckle([[4, 3], [12, 7], [7, 11], [1, 15]], 2);
    },
    cornice: (p) => {
      p.fill(0);
      p.hline(0, 0, 16, 3);
      p.hline(0, 13, 16, 2);
      p.hline(0, 15, 16, 3);
      for (let x = 1; x < 16; x += 4) p.rect(x, 3, 2, 8, 1);
    },
    brick: (p) => {
      p.fill(2);
      for (let y = 3; y < 16; y += 4) p.hline(0, y, 16, 3);
      for (let y = 0; y < 16; y += 4) {
        const off = (y / 4) % 2 === 0 ? 0 : 4;
        for (let x = off; x < 16; x += 8) p.vline(x, y, 3, 3);
      }
    },
    brickWindow: (p) => {
      tiles.brick(p);
      p.rect(3, 2, 10, 12, 0);
      p.rect(4, 3, 8, 10, "navy");
      p.vline(7, 3, 10, 0);
      p.hline(4, 7, 8, 0);
      p.speckle([[5, 4], [9, 9], [5, 5]], "powder");
      p.hline(2, 14, 12, 1);
    },
    stone: (p) => {
      p.fill(1);
      p.hline(0, 7, 16, 2);
      p.hline(0, 15, 16, 2);
      p.vline(5, 0, 7, 2);
      p.vline(11, 8, 7, 2);
    },
    stoneWindow: (p) => {
      tiles.stone(p);
      p.rect(3, 2, 10, 12, 3);
      p.rect(4, 3, 3, 10, "slate");
      p.rect(9, 3, 3, 10, "slate");
      p.speckle([[4, 4], [9, 4], [4, 5]], "powder");
    },
    signBoard: (p) => {
      p.fill(3);
      p.rect(0, 2, 16, 12, 0);
      p.hline(0, 2, 16, 3);
      p.hline(0, 13, 16, 3);
    },
    door: (p) => {
      tiles.brick(p);
      p.rect(3, 1, 10, 15, 0);
      p.rect(4, 2, 8, 14, "bottle");
      p.rect(5, 3, 6, 5, "bottleDk");
      p.px(10, 10, "mustard");
    },
    doorGlass: (p) => {
      tiles.brick(p);
      p.rect(2, 1, 12, 15, 0);
      p.rect(3, 2, 10, 14, "tealDk");
      p.rect(4, 3, 3, 8, "powder");
      p.rect(9, 3, 3, 8, "powder");
      p.px(7, 11, "mustard");
      p.px(8, 11, "mustard");
    },
    stoneDoor: (p) => {
      tiles.stone(p);
      p.rect(2, 1, 12, 15, "walnut");
      p.rect(3, 2, 4, 14, "cocoa");
      p.rect(9, 2, 4, 14, "cocoa");
      p.px(7, 9, "mustard");
      p.px(8, 9, "mustard");
    },
    alley: (p) => {
      p.fill(3);
      p.speckle([[4, 6], [11, 12]], 2);
    },
    fence: (p) => {
      p.fill(3);
      for (let x = 1; x < 16; x += 4) p.rect(x, 2, 2, 14, 2);
      p.hline(0, 5, 16, 1);
      p.hline(0, 11, 16, 1);
    },
    edgeWall: (p) => {
      p.fill(3);
      p.speckle([[3, 3], [11, 9]], 2);
    },

    // --- Outdoors: street furniture ---
    lamp: (p) => {
      ground.sidewalk(p);
      p.rect(7, 4, 2, 12, 3);
      p.rect(5, 0, 6, 5, 3);
      p.rect(6, 1, 4, 3, 0);
      p.rect(6, 14, 4, 2, 3);
    },
    busStop: (p) => {
      ground.sidewalk(p);
      p.rect(7, 6, 2, 10, 3);
      p.rect(3, 0, 10, 7, 3);
      p.rect(4, 1, 8, 5, 0);
      p.rect(5, 2, 6, 3, 2);
    },
    hydrant: (p) => {
      ground.sidewalk(p);
      p.rect(5, 4, 6, 11, 3);
      p.rect(6, 5, 4, 9, 2);
      p.rect(3, 7, 10, 3, 3);
      p.rect(6, 2, 4, 3, 3);
      p.px(7, 6, 1);
    },
    bench: (p) => {
      ground.sidewalk(p);
      p.rect(1, 4, 14, 3, 3);
      p.rect(1, 8, 14, 3, 3);
      p.hline(2, 5, 12, 1);
      p.hline(2, 9, 12, 1);
      p.rect(2, 11, 2, 4, 3);
      p.rect(12, 11, 2, 4, 3);
    },
    parkBench: (p) => {
      ground.grass(p);
      p.rect(1, 4, 14, 3, 3);
      p.rect(1, 8, 14, 3, 3);
      p.hline(2, 5, 12, 2);
      p.hline(2, 9, 12, 2);
      p.rect(2, 11, 2, 4, 3);
      p.rect(12, 11, 2, 4, 3);
    },
    kiosk: (p) => {
      ground.sidewalk(p);
      p.rect(1, 1, 14, 14, 3);
      p.rect(2, 2, 12, 4, 0);
      p.rect(2, 7, 12, 7, 2);
      for (let x = 3; x < 13; x += 3) p.rect(x, 8, 2, 5, 0);
    },
    barricade: (p) => {
      ground.road(p);
      p.rect(0, 4, 16, 5, 3);
      p.rect(1, 5, 14, 3, 0);
      for (let x = 2; x < 15; x += 4) p.rect(x, 5, 2, 3, 3);
      p.rect(2, 9, 2, 6, 3);
      p.rect(12, 9, 2, 6, 3);
    },
    taxiLeft: (p) => {
      ground.road(p);
      p.rect(1, 3, 15, 11, 3);
      p.rect(2, 4, 14, 9, 0);
      p.rect(5, 5, 11, 4, 3);
      p.rect(6, 6, 4, 2, 1);
      p.rect(11, 6, 4, 2, 1);
      p.rect(2, 12, 5, 3, 3);
      p.rect(3, 13, 3, 1, 2);
      p.px(1, 6, 1);
      p.px(1, 10, 1);
      for (let x = 3; x < 16; x += 2) p.px(x, 10, 3);
    },
    taxiRight: (p) => {
      ground.road(p);
      p.rect(0, 3, 15, 11, 3);
      p.rect(0, 4, 14, 9, 0);
      p.rect(0, 5, 9, 4, 3);
      p.rect(1, 6, 4, 2, 1);
      p.rect(6, 6, 2, 2, 1);
      p.rect(6, 1, 5, 3, 3);
      p.rect(7, 2, 3, 1, 1);
      p.rect(9, 12, 5, 3, 3);
      p.rect(10, 13, 3, 1, 2);
      for (let x = 0; x < 13; x += 2) p.px(x, 10, 3);
    },

    // --- Outdoors: park ---
    tree: (p) => {
      ground.grass(p);
      p.rect(6, 11, 4, 5, "walnut");
      p.rect(2, 1, 12, 11, 3);
      p.rect(3, 2, 10, 9, 2);
      p.rect(1, 4, 14, 5, 3);
      p.rect(2, 4, 12, 5, 2);
      p.speckle([[5, 3], [6, 3], [4, 5], [9, 4], [10, 4], [11, 6], [6, 7], [7, 8]], 1);
    },
    hedge: (p) => {
      p.fill(3);
      p.rect(0, 2, 16, 12, 2);
      p.speckle([[2, 4], [6, 6], [10, 4], [13, 8], [4, 10], [9, 11]], 1);
    },
    flowers: (p) => {
      ground.grass(p);
      p.speckle([[3, 3], [10, 2], [6, 7], [13, 9], [2, 11], [9, 13]], 0);
      p.speckle([[3, 4], [10, 3], [6, 8], [13, 10], [2, 12], [9, 14]], 3);
    },
    fountain: (p) => {
      ground.path(p);
      p.rect(0, 4, 16, 12, 3);
      p.rect(1, 5, 14, 10, 1);
      p.rect(2, 6, 12, 8, "teal");
      p.rect(6, 0, 4, 12, 3);
      p.rect(7, 1, 2, 10, 0);
      p.speckle([[4, 8], [11, 10], [5, 12]], "powder");
    },

    // --- Indoors ---
    wall: (p) => {
      p.fill(0);
      for (let x = 2; x < 16; x += 4) p.vline(x, 0, 11, 1);
      p.rect(0, 11, 16, 5, 2);
      p.hline(0, 11, 16, 3);
      p.hline(0, 15, 16, 3);
    },
    wallWindow: (p) => {
      tiles.wall(p);
      p.rect(2, 1, 12, 9, 3);
      p.rect(3, 2, 10, 7, "powder");
      p.vline(7, 2, 7, 3);
      p.hline(3, 5, 10, 3);
      p.speckle([[4, 3], [9, 3]], "cream");
    },
    wallClock: (p) => {
      tiles.wall(p);
      p.rect(4, 1, 8, 8, 3);
      p.rect(5, 2, 6, 6, 0);
      p.vline(7, 3, 3, 3);
      p.hline(7, 5, 3, 3);
    },
    wallFrame: (p) => {
      tiles.wall(p);
      p.rect(3, 2, 10, 7, 3);
      p.rect(4, 3, 8, 5, 1);
      p.speckle([[6, 5], [7, 4], [8, 5], [9, 6]], 2);
    },
    wallMenu: (p) => {
      tiles.dinerWall(p);
      p.rect(1, 1, 14, 9, "walnut");
      p.rect(2, 2, 12, 7, "charcoal");
      for (let y = 3; y < 9; y += 2) p.hline(3, y, 7, "cream");
      p.px(12, 3, "mustard");
    },
    bedTop: (p) => {
      ground.floorWood(p);
      p.rect(1, 1, 14, 15, 3);
      p.rect(2, 2, 12, 5, 0);
      p.rect(2, 8, 12, 8, 1);
      p.hline(2, 8, 12, 2);
    },
    bedBottom: (p) => {
      ground.floorWood(p);
      p.rect(1, 0, 14, 14, 3);
      p.rect(2, 0, 12, 12, 1);
      p.speckle([[4, 3], [9, 5], [6, 9]], 2);
      p.rect(1, 13, 2, 3, 3);
      p.rect(13, 13, 2, 3, 3);
    },
    stove: (p) => {
      ground.floorWood(p);
      p.rect(1, 2, 14, 14, 3);
      p.rect(2, 3, 12, 12, 0);
      p.rect(3, 4, 4, 3, 3);
      p.rect(9, 4, 4, 3, 3);
      p.rect(3, 9, 10, 5, 2);
    },
    counter: (p) => {
      ground.floorWood(p);
      p.rect(0, 2, 16, 14, 3);
      p.rect(0, 3, 16, 4, 0);
      p.rect(0, 8, 16, 7, 2);
    },
    coffeePot: (p) => {
      tiles.counter(p);
      p.rect(5, 0, 6, 6, 3);
      p.rect(6, 1, 4, 4, 2);
      p.px(11, 2, 3);
      p.px(12, 3, 3);
    },
    icebox: (p) => {
      ground.floorWood(p);
      p.rect(2, 0, 12, 16, 3);
      p.rect(3, 1, 10, 14, 0);
      p.hline(3, 6, 10, 3);
      p.rect(11, 3, 1, 2, 2);
      p.rect(11, 9, 1, 3, 2);
    },
    bookshelf: (p) => {
      ground.floorWood(p);
      p.rect(1, 0, 14, 16, 3);
      for (let y = 1; y < 15; y += 5) {
        p.rect(2, y, 12, 4, 2);
        for (let x = 3; x < 13; x += 3) p.rect(x, y, 2, 4, (x + y) % 2 ? 0 : 1);
      }
    },
    armchair: (p) => {
      ground.floorWood(p);
      p.rect(2, 2, 12, 13, 3);
      p.rect(3, 3, 10, 5, 2);
      p.rect(3, 9, 10, 4, 1);
      p.rect(2, 7, 2, 6, 2);
      p.rect(12, 7, 2, 6, 2);
    },
    trunk: (p) => {
      // A steamer trunk - home storage.
      ground.floorWood(p);
      p.rect(1, 4, 14, 11, 3);
      p.rect(2, 5, 12, 9, 2);
      p.hline(2, 5, 12, 1);
      p.hline(2, 8, 12, 3);
      p.vline(5, 5, 9, 1);
      p.vline(10, 5, 9, 1);
      p.rect(7, 8, 2, 2, "mustard");
      p.px(7, 9, "mustardDk");
    },
    radioTable: (p) => {
      ground.floorWood(p);
      p.rect(2, 7, 12, 3, 3);
      p.rect(3, 10, 2, 6, 3);
      p.rect(11, 10, 2, 6, 3);
      p.rect(4, 1, 8, 7, 3);
      p.rect(5, 2, 6, 3, 1);
      p.hline(5, 3, 6, 2);
      p.px(6, 6, 0);
      p.px(9, 6, 0);
    },
    rug: (p) => {
      p.fill(2);
      p.rect(1, 1, 14, 14, 1);
      p.rect(3, 3, 10, 10, 2);
      p.rect(5, 5, 6, 6, 0);
    },
    mirror: (p) => {
      tiles.wall(p);
      p.rect(4, 0, 8, 10, 3);
      p.rect(5, 1, 6, 8, 1);
      p.speckle([[6, 2], [7, 3]], 0);
    },
    doormat: (p) => {
      ground.floorWood(p);
      p.rect(2, 4, 12, 10, 3);
      p.rect(3, 5, 10, 8, 2);
      for (let y = 6; y < 12; y += 2) p.hline(4, y, 8, 1);
    },
    stool: (p) => {
      ground.floorTile(p);
      p.rect(4, 3, 8, 6, 3);
      p.rect(5, 4, 6, 3, 1);
      p.rect(7, 9, 2, 6, 3);
      p.rect(5, 14, 6, 2, 3);
    },
    dinerCounter: (p) => {
      ground.floorTile(p);
      p.rect(0, 1, 16, 15, 3);
      p.rect(0, 2, 16, 4, 0);
      p.rect(0, 7, 16, 8, 2);
      for (let x = 2; x < 16; x += 4) p.vline(x, 8, 6, 1);
    },
    dinerCounterPie: (p) => {
      tiles.dinerCounter(p);
      p.rect(4, 0, 8, 5, 3);
      p.rect(5, 1, 6, 3, 1);
      p.speckle([[6, 2], [9, 2]], 0);
    },
    booth: (p) => {
      ground.floorTile(p);
      p.rect(1, 1, 14, 14, 3);
      p.rect(2, 2, 12, 4, 2);
      p.rect(2, 7, 12, 3, 0);
      p.rect(2, 11, 12, 4, 2);
    },
    jukebox: (p) => {
      ground.floorTile(p);
      p.rect(2, 1, 12, 15, 3);
      p.rect(3, 2, 10, 5, 1);
      p.rect(4, 3, 8, 3, 0);
      p.rect(3, 8, 10, 7, 2);
      for (let x = 4; x < 12; x += 2) p.vline(x, 9, 5, 1);
    },
    dinerWall: (p) => {
      p.fill(1);
      p.rect(0, 0, 16, 3, 0);
      p.rect(0, 10, 16, 6, 3);
      for (let x = 0; x < 16; x += 4) p.rect(x, 11, 2, 4, 2);
    },
    dinerWindow: (p) => {
      tiles.dinerWall(p);
      p.rect(1, 1, 14, 9, 3);
      p.rect(2, 2, 12, 7, "powder");
      p.speckle([[3, 3], [4, 4], [10, 3]], "cream");
    },
    dinerDoormat: (p) => {
      ground.floorTile(p);
      p.rect(2, 4, 12, 10, 3);
      p.rect(3, 5, 10, 8, 2);
    },
    plant: (p) => {
      ground.floorCarpet(p);
      p.rect(5, 10, 6, 6, "brickDk");
      p.rect(6, 11, 4, 4, "brick");
      p.rect(2, 1, 12, 10, 3);
      p.rect(3, 2, 10, 8, 2);
      p.speckle([[5, 3], [9, 4], [7, 6], [4, 7], [11, 7]], 1);
    },
    desk: (p) => {
      ground.floorCarpet(p);
      p.rect(0, 4, 16, 12, 3);
      p.rect(0, 5, 16, 4, 1);
      p.rect(1, 10, 14, 5, 2);
      p.rect(9, 1, 5, 4, 3);
      p.rect(10, 2, 3, 2, 0);
    },
    deskPhone: (p) => {
      tiles.desk(p);
      p.rect(2, 1, 5, 4, 3);
      p.rect(3, 0, 3, 2, 3);
    },
    elevator: (p) => {
      p.fill(1);
      p.rect(1, 0, 14, 16, 3);
      p.rect(2, 1, 5, 15, 2);
      p.rect(9, 1, 5, 15, 2);
      p.vline(7, 1, 15, 3);
      p.vline(8, 1, 15, 3);
      p.speckle([[4, 4], [11, 4]], 1);
    },
    stairs: (p) => {
      p.fill(2);
      for (let y = 0; y < 16; y += 4) {
        p.hline(0, y, 16, 3);
        p.hline(0, y + 1, 16, 1);
      }
    },
    officeWall: (p) => {
      p.fill(1);
      p.rect(0, 9, 16, 7, 2);
      p.hline(0, 9, 16, 3);
      p.hline(0, 15, 16, 3);
      for (let x = 0; x < 16; x += 8) p.vline(x, 0, 9, 2);
    },
    officeWindow: (p) => {
      tiles.officeWall(p);
      p.rect(2, 1, 12, 7, 3);
      p.rect(3, 2, 10, 5, "powder");
      p.vline(8, 2, 5, 3);
    },
    officeClock: (p) => {
      tiles.officeWall(p);
      p.rect(4, 0, 8, 8, 3);
      p.rect(5, 1, 6, 6, 0);
      p.vline(7, 2, 3, 3);
      p.hline(7, 4, 3, 3);
    },
    officeMat: (p) => {
      ground.floorCarpet(p);
      p.rect(2, 4, 12, 10, 3);
      p.rect(3, 5, 10, 8, 1);
    },
  };

  // --- Tile colour ramps ---
  // What shades 0-3 mean for each tile (light -> dark). Tiles not listed use
  // DEFAULT_RAMP (cream, sand, umber, ink). Groups share a ramp so a window
  // tile matches the wall it's painted on.
  const ramp = (names, colours) => names.forEach((n) => (TILE_RAMPS[n] = colours));
  const TILE_RAMPS = {};
  ramp(["roof"], ["powder", "slate", "slate", "slateDk"]);
  ramp(["brick", "brickWindow", "door", "doorGlass"], ["cream", "rose", "brick", "brickDk"]);
  ramp(["stone", "stoneWindow", "stoneDoor", "cornice"], ["cream", "stone", "stoneDk", "charcoal"]);
  ramp(["signBoard"], ["butter", "sand", "umber", "walnut"]);
  ramp(["alley", "edgeWall"], ["cream", "sand", "charcoal", "charcoalDk"]);
  ramp(["fence"], ["cream", "tan", "walnut", "charcoalDk"]);
  ramp(["lamp"], ["butter", "sand", "umber", "charcoal"]);
  ramp(["busStop"], ["cream", "sand", "oxblood", "charcoal"]);
  ramp(["hydrant"], ["cream", "rose", "oxblood", "oxbloodDk"]);
  ramp(["bench", "parkBench"], ["cream", "tan", "walnut", "cocoaDk"]);
  ramp(["kiosk"], ["cream", "sand", "bottle", "bottleDk"]);
  ramp(["barricade"], ["cream", "sand", "umber", "oxblood"]);
  ramp(["taxiLeft", "taxiRight"], ["mustard", "powder", "umber", "ink"]);
  ramp(["tree", "hedge"], ["butter", "sage", "olive", "oliveDk"]);
  ramp(["flowers"], ["rose", "sage", "olive", "mustard"]);
  ramp(["fountain"], ["stone", "stone", "teal", "stoneDk"]);
  ramp(["wall", "wallWindow", "wallClock", "wallFrame", "mirror"], ["cream", "sage", "walnut", "cocoaDk"]);
  ramp(["bedTop", "bedBottom"], ["cream", "slate", "slateDk", "walnut"]);
  ramp(["stove"], ["cream", "sand", "charcoal", "ink"]);
  ramp(["counter", "coffeePot"], ["cream", "sand", "tanDk", "walnut"]);
  ramp(["icebox"], ["cream", "mint", "stoneDk", "charcoal"]);
  ramp(["bookshelf"], ["cream", "mustard", "oxblood", "walnut"]);
  ramp(["armchair"], ["cream", "rose", "oxblood", "oxbloodDk"]);
  ramp(["radioTable"], ["butter", "tan", "cocoa", "walnut"]);
  ramp(["trunk"], ["butter", "tan", "walnut", "cocoaDk"]);
  ramp(["rug"], ["butter", "mustard", "oxblood", "oxbloodDk"]);
  ramp(["doormat", "officeMat", "dinerDoormat"], ["cream", "sand", "umber", "walnut"]);
  ramp(["stool"], ["cream", "oxblood", "charcoal", "ink"]);
  ramp(["dinerCounter", "dinerCounterPie"], ["cream", "mint", "teal", "tealDk"]);
  ramp(["booth"], ["cream", "rose", "oxblood", "oxbloodDk"]);
  ramp(["jukebox"], ["butter", "mustard", "oxblood", "walnut"]);
  ramp(["dinerWall", "dinerWindow", "wallMenu"], ["cream", "mint", "teal", "tealDk"]);
  ramp(["plant"], ["butter", "sage", "olive", "oliveDk"]);
  ramp(["desk", "deskPhone"], ["cream", "tan", "walnut", "cocoaDk"]);
  ramp(["elevator"], ["butter", "mustard", "mustardDk", "walnut"]);
  ramp(["stairs"], ["cream", "tan", "walnut", "cocoaDk"]);
  ramp(["officeWall", "officeWindow", "officeClock"], ["cream", "powder", "slate", "slateDk"]);

  // --- Characters ---
  // spec: { species, fur, coat, hat, pants, accessory }
  //   species: frog | raccoon | duck | penguin | cat | dog | rabbit | bird |
  //            bear | mouse | owl | pig | cricket | pangolin | rat | hyena |
  //            human
  //   fur / coat / pants: palette shades (0-2)
  //   hat: none | fedora | cap | cloche | police
  //   accessory: none | bowtie | pearls | spectacles | scarf | monocle |
  //              pocketsquare | lipstick
  // Directions: "down", "up", "left" (and "right" = mirrored left).

  const paintCharacter = (spec, dir, frame) => {
    const grid = makeGrid();
    const p = painter(grid);
    const fur = spec.fur ?? 1;
    const coat = spec.coat ?? 2;
    const pants = spec.pants ?? 2;
    const species = spec.species;
    const side = dir === "left";
    const longCoat = species === "human";

    // Legs + shoes (rows 13-15). frame 1 = mid-step.
    if (side) {
      const front = frame ? 4 : 6;
      const back = frame ? 8 : 7;
      p.rect(back, 13, 2, 2, pants);
      p.rect(front, 13, 2, 2, pants);
      p.rect(back, 15, 2, 1, 3);
      p.rect(front - (frame ? 1 : 0), 15, 2 + (frame ? 1 : 0), 1, 3);
    } else {
      const lift = frame ? 1 : 0;
      p.rect(5, 13, 2, 2 - lift, pants);
      p.rect(9, 13, 2, 2, pants);
      p.rect(5, 15 - lift, 2, 1, 3);
      p.rect(9, 15, 2, 1, 3);
    }

    // Body / coat (rows 8-12; a human's long coat runs to row 13).
    const bodyBottom = longCoat ? 6 : 5;
    if (side) {
      p.rect(5, 8, 6, bodyBottom, coat);
      p.rect(6, 9, 2, 3, dark(coat)); // arm
      p.px(6, 12, fur);
    } else {
      p.rect(4, 8, 8, bodyBottom, coat);
      p.rect(3, 9, 1, 3, coat);
      p.rect(12, 9, 1, 3, coat);
      p.px(3, 12, fur);
      p.px(12, 12, fur);
      if (dir === "down") {
        p.px(7, 8, 0);
        p.px(8, 8, 0);
        p.rect(7, 9, 2, 2, 3); // tie
        p.vline(6, 8, 3, dark(coat)); // lapels
        p.vline(9, 8, 3, dark(coat));
      }
    }

    // Head (rows ~2-7).
    const headTop = species === "rabbit" ? 3 : 2;
    if (species === "frog") {
      if (side) p.rect(2, 3, 9, 5, fur);
      else p.rect(2, 3, 12, 5, fur);
    } else if (species === "human") {
      if (side) p.rect(5, 2, 5, 6, fur);
      else p.rect(5, 2, 6, 6, fur);
    } else if (side) {
      p.rect(4, headTop + 1, 7, 7 - headTop - 1 + 1, fur);
      p.hline(5, headTop, 5, fur);
    } else {
      p.hline(5, headTop, 6, fur);
      p.rect(4, headTop + 1, 8, 7 - headTop, fur);
      p.hline(5, 7, 6, fur);
    }

    // Species features.
    const eyes = () => {
      if (dir === "down") {
        p.px(6, 5, 3);
        p.px(9, 5, 3);
      } else if (side) {
        p.px(5, 5, 3);
      }
    };

    switch (species) {
      case "frog":
        // Big pale eyes on top of a wide head, lids half shut - tired.
        if (side) {
          p.rect(2, 1, 4, 3, 0);
          p.hline(2, 1, 4, fur);
          p.px(2, 3, 3);
          p.hline(2, 6, 5, dark(fur)); // long mouth
        } else if (dir === "down") {
          p.rect(2, 1, 3, 3, 0);
          p.rect(11, 1, 3, 3, 0);
          p.hline(2, 1, 3, fur);
          p.hline(11, 1, 3, fur);
          p.px(3, 3, 3);
          p.px(12, 3, 3);
          p.hline(4, 6, 8, dark(fur));
          p.px(4, 5, dark(fur));
          p.px(11, 5, dark(fur));
        } else {
          p.rect(2, 1, 3, 3, fur);
          p.rect(11, 1, 3, 3, fur);
        }
        break;
      case "cat":
        if (!side) {
          p.speckle([[4, 0], [4, 1], [5, 1], [11, 0], [11, 1], [10, 1]], fur);
        } else {
          p.speckle([[8, 0], [8, 1], [9, 1]], fur);
        }
        eyes();
        if (dir === "down") p.hline(7, 6, 2, 2);
        if (side) p.px(4, 6, 2);
        break;
      case "dog":
        eyes();
        if (dir === "down") {
          p.rect(6, 6, 4, 2, 0);
          p.hline(7, 6, 2, 3);
        } else if (side) {
          p.rect(2, 5, 3, 3, fur);
          p.px(2, 5, 3);
        }
        if (!side) {
          p.rect(3, 3, 1, 4, dark(fur));
          p.rect(12, 3, 1, 4, dark(fur));
        } else {
          p.rect(9, 3, 2, 4, dark(fur));
        }
        break;
      case "rabbit":
        if (!side) {
          p.rect(5, 0, 2, 3, fur);
          p.rect(9, 0, 2, 3, fur);
          if (dir === "down") {
            p.vline(5, 0, 2, 0);
            p.vline(10, 0, 2, 0);
          }
        } else {
          p.rect(7, 0, 2, 3, fur);
        }
        eyes();
        if (dir === "down") p.px(7, 6, 0);
        break;
      case "bird":
        eyes();
        if (dir === "down") {
          p.rect(7, 5, 2, 2, 0);
        } else if (side) {
          p.rect(2, 5, 2, 1, 0);
        }
        p.speckle([[7, 1], [8, 0]], fur);
        break;
      case "bear":
        if (!side) {
          p.rect(3, 1, 3, 3, fur);
          p.rect(10, 1, 3, 3, fur);
        } else {
          p.rect(7, 1, 3, 3, fur);
        }
        eyes();
        if (dir === "down") {
          p.rect(6, 6, 4, 2, 0);
          p.px(7, 6, 3);
          p.px(8, 6, 3);
        }
        break;
      case "mouse":
        if (!side) {
          p.rect(2, 0, 4, 4, fur);
          p.rect(10, 0, 4, 4, fur);
          if (dir === "down") {
            p.rect(3, 1, 2, 2, 0);
            p.rect(11, 1, 2, 2, 0);
          }
        } else {
          p.rect(6, 0, 4, 4, fur);
        }
        eyes();
        if (dir === "down") p.px(7, 6, 3);
        if (side) p.px(3, 6, 3);
        break;
      case "owl":
        if (!side) {
          p.speckle([[4, 1], [11, 1]], fur);
        }
        if (dir === "down") {
          p.rect(5, 3, 3, 3, 0);
          p.rect(8, 3, 3, 3, 0);
          p.px(6, 4, 3);
          p.px(9, 4, 3);
          p.px(7, 6, 2);
          p.px(8, 6, 2);
        } else if (side) {
          p.rect(4, 3, 3, 3, 0);
          p.px(4, 4, 3);
          p.px(3, 6, 2);
        }
        break;
      case "pig":
        eyes();
        if (dir === "down") {
          p.rect(6, 5, 4, 3, 0);
          p.px(7, 6, 3);
          p.px(8, 6, 3);
        } else if (side) {
          p.rect(2, 5, 2, 2, 0);
        }
        if (!side) p.speckle([[4, 1], [11, 1], [4, 2], [11, 2]], fur);
        break;
      case "raccoon":
        // Small round ears, a dark bandit mask, a pale muzzle.
        if (!side) {
          p.rect(3, 1, 2, 2, fur);
          p.rect(11, 1, 2, 2, fur);
          p.px(3, 1, dark(fur));
          p.px(12, 1, dark(fur));
        } else {
          p.rect(8, 1, 2, 2, fur);
        }
        if (dir === "down") {
          p.rect(4, 4, 8, 2, "charcoal");
          p.px(6, 4, "cream");
          p.px(9, 4, "cream");
          p.rect(6, 6, 4, 2, 0);
          p.px(7, 6, 3);
          p.px(8, 6, 3);
        } else if (side) {
          p.rect(3, 4, 5, 2, "charcoal");
          p.px(4, 4, "cream");
          p.rect(2, 6, 3, 2, 0);
          p.px(2, 6, 3);
        } else {
          p.hline(5, 4, 6, dark(fur)); // stripe on the back of the head
        }
        break;
      case "duck":
        // A flat mustard bill and a little tuft on top.
        if (dir === "down") {
          p.px(6, 4, 3);
          p.px(9, 4, 3);
          p.rect(6, 5, 4, 2, "mustard");
          p.hline(6, 6, 4, "mustardDk");
        } else if (side) {
          p.px(5, 4, 3);
          p.rect(1, 5, 4, 2, "mustard");
          p.hline(1, 6, 4, "mustardDk");
        }
        p.speckle([[8, 1], [9, 1], [8, 0]], fur);
        break;
      case "penguin":
        // Dark head, a cream face, a small beak.
        if (dir === "down") {
          p.rect(5, 4, 6, 3, "cream");
          p.px(6, 4, 3);
          p.px(9, 4, 3);
          p.rect(7, 6, 2, 1, "mustard");
        } else if (side) {
          p.rect(3, 4, 4, 3, "cream");
          p.px(4, 4, 3);
          p.rect(2, 5, 2, 1, "mustard");
        }
        break;
      case "cricket":
        // Big dark compound eyes on the sides of the head, a small mouth.
        // (The antennae go on after the hat, so a hat can't hide them.)
        if (dir === "down") {
          p.rect(5, 4, 2, 2, 3);
          p.rect(9, 4, 2, 2, 3);
          p.px(5, 4, "ash");
          p.px(9, 4, "ash");
          p.hline(7, 6, 2, dark(fur));
        } else if (side) {
          p.rect(4, 4, 2, 2, 3);
          p.px(4, 4, "ash");
          p.px(4, 6, dark(fur));
        }
        break;
      case "pangolin":
        // Overlapping scales across the head, small eyes, a long snout.
        if (dir === "down") {
          p.speckle([[5, 3], [7, 3], [9, 3], [6, 4], [8, 4], [10, 4]], dark(fur));
          p.px(6, 5, 3);
          p.px(9, 5, 3);
          p.rect(7, 6, 2, 2, dark(fur));
        } else if (side) {
          p.speckle([[7, 3], [9, 3], [8, 4], [10, 4], [9, 5]], dark(fur));
          p.px(5, 5, 3);
          p.rect(1, 5, 3, 2, fur);
          p.px(1, 5, 3);
        } else {
          p.speckle([[5, 3], [7, 3], [9, 3], [6, 4], [8, 4], [10, 4], [5, 5], [7, 5], [9, 5], [6, 6], [8, 6], [10, 6]], dark(fur));
        }
        break;
      case "rat":
        // Small round pink-lined ears, a pointed snout, a pink nose.
        if (!side) {
          p.rect(3, 1, 3, 3, fur);
          p.rect(10, 1, 3, 3, fur);
          if (dir === "down") {
            p.px(4, 2, "rose");
            p.px(11, 2, "rose");
          }
        } else {
          p.rect(7, 1, 3, 3, fur);
          p.px(8, 2, "rose");
        }
        eyes();
        if (dir === "down") {
          p.px(7, 6, "rose");
          p.px(8, 6, "rose");
        } else if (side) {
          p.rect(2, 5, 2, 2, fur);
          p.px(1, 6, "rose");
        }
        break;
      case "hyena":
        // Big round ears, a dark muzzle, spots, and a mane down the back.
        if (!side) {
          p.rect(3, 0, 3, 3, fur);
          p.rect(10, 0, 3, 3, fur);
          p.px(4, 1, dark(fur));
          p.px(11, 1, dark(fur));
        } else {
          p.rect(8, 0, 3, 3, fur);
          p.px(9, 1, dark(fur));
        }
        eyes();
        if (dir === "down") {
          p.rect(6, 6, 4, 2, "charcoal");
          p.px(7, 6, 3);
          p.px(8, 6, 3);
          p.speckle([[5, 3], [10, 3], [4, 6], [11, 6]], dark(fur));
        } else if (side) {
          p.rect(2, 5, 3, 3, "charcoal");
          p.px(2, 5, 3);
          p.speckle([[8, 4], [9, 6]], dark(fur));
        } else {
          p.vline(7, 2, 6, dark(fur));
          p.vline(8, 2, 6, dark(fur));
        }
        break;
      case "human":
        if (dir === "down") {
          p.px(6, 5, 3);
          p.px(9, 5, 3);
          p.hline(7, 7, 2, 1);
        } else if (side) {
          p.px(5, 5, 3);
          p.px(4, 5, fur); // just a nose - no snout, no whiskers
        }
        break;
      default:
        eyes();
    }

    // Hats.
    const hat = spec.hat || "none";
    const hatShade = spec.hatShade ?? 3;
    if (species === "frog" && hat !== "none") {
      // A frog's hat perches between its eyes, so it's small.
      const x0 = side ? 7 : 6;
      if (hat === "fedora") {
        p.hline(x0 - 1, 2, 6, hatShade);
        p.rect(x0, 0, 4, 2, hatShade);
        p.hline(x0, 1, 4, 2);
      } else if (hat === "cap") {
        p.rect(x0, 1, 4, 2, hatShade);
        p.hline(side ? x0 - 2 : x0, 2, side ? 3 : 4, hatShade);
      } else if (hat === "cloche") {
        p.rect(x0, 0, 4, 3, hatShade);
        p.hline(x0, 2, 4, 0);
      }
    } else if (hat === "fedora") {
      if (side) {
        p.hline(3, 2, 9, hatShade);
        p.rect(5, 0, 5, 2, hatShade);
        p.hline(5, 1, 5, 2);
      } else {
        p.hline(3, 2, 10, hatShade);
        p.rect(5, 0, 6, 2, hatShade);
        p.hline(5, 1, 6, 2);
      }
    } else if (hat === "cap" || hat === "police") {
      const shade = hat === "police" ? spec.hatShade ?? "navyDk" : hatShade;
      if (side) {
        p.rect(4, 1, 6, 2, shade);
        p.hline(2, 3, 3, shade);
      } else {
        p.rect(4, 1, 8, 2, shade);
        if (dir === "down") p.hline(4, 3, 8, shade);
        if (hat === "police" && dir === "down") p.px(7, 1, 0);
      }
    } else if (hat === "cloche") {
      if (side) {
        p.rect(4, 0, 7, 3, hatShade);
        p.hline(4, 2, 7, 0);
      } else {
        p.rect(4, 0, 8, 3, hatShade);
        p.hline(4, 2, 8, 0);
      }
    }

    // Cricket antennae - drawn after the hat so they always poke out.
    if (species === "cricket") {
      const feelers = side
        ? [[10, 1], [11, 0], [12, 0]]
        : [[4, 1], [3, 0], [2, 0], [11, 1], [12, 0], [13, 0]];
      p.speckle(feelers, dark(fur));
    }

    // Fixed accessories (each named character has their own).
    switch (spec.accessory) {
      case "bowtie":
        // Swaps the necktie for a little oxblood bow tie.
        if (dir === "down") {
          p.rect(7, 9, 2, 2, 0);
          p.speckle([[6, 9], [9, 9], [6, 10], [9, 10]], "oxblood");
          p.speckle([[7, 9], [8, 9]], "oxbloodDk");
        } else if (side) {
          p.speckle([[5, 8], [5, 9]], "oxblood");
        }
        break;
      case "pearls":
        // A string of pearls draped over the collar, with a rose pendant.
        if (dir === "down") {
          p.speckle([[5, 8], [6, 9], [7, 9], [8, 9], [9, 9], [10, 8]], "cream");
          p.px(7, 10, "rose");
          p.px(8, 10, "rose");
        } else if (side) {
          p.speckle([[5, 8], [5, 9], [6, 9]], "cream");
        } else {
          p.hline(4, 8, 8, "cream");
        }
        break;
      case "spectacles":
        // Wire-rimmed glasses bridging those big eyes.
        if (dir === "down") {
          p.hline(7, 4, 2, "mustard");
          p.speckle([[4, 4], [11, 4]], "mustard");
          p.speckle([[5, 6], [6, 6], [9, 6], [10, 6]], "mustardDk");
        } else if (side) {
          p.hline(6, 4, 3, "mustardDk");
        }
        break;
      case "scarf":
        // A brick-red scarf, one end trailing behind.
        if (side) {
          p.hline(5, 8, 6, "brick");
          p.rect(11, 8, 1, 3, "brick");
          p.px(11, 10, "brickDk");
        } else {
          p.hline(4, 8, 8, "brick");
          if (dir === "down") {
            p.rect(9, 9, 1, 2, "brick");
            p.px(9, 10, "brickDk");
          } else {
            p.rect(6, 9, 1, 2, "brick");
            p.px(6, 10, "brickDk");
          }
        }
        break;
      case "monocle":
        // A brass monocle on a chain.
        if (dir === "down") {
          p.hline(8, 3, 3, "mustard");
          p.speckle([[8, 4], [10, 4], [10, 5]], "mustard");
          p.speckle([[11, 6], [11, 7]], "mustardDk");
        } else if (side) {
          p.hline(4, 3, 3, "mustard");
          p.speckle([[4, 4], [6, 4]], "mustard");
          p.speckle([[6, 5], [7, 6]], "mustardDk");
        }
        break;
      case "pocketsquare":
        // A neat cream pocket square - a little old-fashioned.
        if (dir === "down") {
          p.speckle([[10, 9], [11, 9]], "cream");
        } else if (side) {
          p.px(9, 9, "cream");
        }
        break;
      case "lipstick":
        // Red lipstick.
        if (dir === "down") {
          p.speckle([[7, 7], [8, 7]], "oxblood");
        } else if (side) {
          p.px(3, 6, "oxblood");
        }
        break;
      default:
        break;
    }

    let out = outline(grid);
    return out;
  };

  // --- Baking ---

  const tileCache = {};
  const tileCanvas = (name) => {
    if (!tileCache[name]) {
      const grid = makeGrid();
      const draw = tiles[name];
      if (!draw) throw new Error(`Unknown tile: ${name}`);
      draw(painter(grid));
      tileCache[name] = toCanvas(grid, TILE_RAMPS[name]);
    }
    return tileCache[name];
  };

  const charCache = new Map();
  // Returns { down: [f0, f1], up: [...], left: [...], right: [...] }.
  const characterSprites = (spec) => {
    const key = JSON.stringify(spec);
    if (!charCache.has(key)) {
      const set = {};
      ["down", "up", "left"].forEach((dir) => {
        set[dir] = [0, 1].map((frame) => paintCharacter(spec, dir, frame));
      });
      set.right = set.left.map(mirror);
      Object.keys(set).forEach((dir) => (set[dir] = set[dir].map((grid) => toCanvas(grid))));
      charCache.set(key, set);
    }
    return charCache.get(key);
  };

  window.VivariumArt = { PALETTE, TILE, tileCanvas, characterSprites, tileNames: Object.keys(tiles) };
})();
