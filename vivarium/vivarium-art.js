// Vivarium art - every tile and character is painted in code onto a 16x16
// pixel grid using the 4-shade palette below (Game Boy style, but sepia,
// like an old photograph), then baked into small canvases once at load.
// No image files to manage: a new tile is a new painter function, a new
// character is a new entry in vivarium-world.js with a species/hat/coat.
//
// Shades: 0 = lightest ... 3 = darkest. -1 = transparent.
(function () {
  const PALETTE = ["#f2e3bc", "#c8a26b", "#80593a", "#2a1b10"];
  const TILE = 16;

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

  const toCanvas = (grid) => {
    const canvas = document.createElement("canvas");
    canvas.width = TILE;
    canvas.height = TILE;
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(TILE, TILE);
    const rgb = PALETTE.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const s = grid[y][x];
        const o = (y * TILE + x) * 4;
        if (s === -1) continue;
        image.data[o] = rgb[s][0];
        image.data[o + 1] = rgb[s][1];
        image.data[o + 2] = rgb[s][2];
        image.data[o + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  };

  // --- Tiles ---
  // Each painter gets the pixel helpers and draws one 16x16 tile.

  const ground = {
    road: (p) => {
      p.fill(2);
      p.speckle([[2, 3], [11, 1], [6, 9], [14, 12], [3, 13], [9, 6]], 3);
      p.speckle([[7, 2], [13, 8], [1, 10]], 1);
    },
    roadLine: (p) => {
      ground.road(p);
      p.rect(2, 7, 5, 2, 0);
      p.rect(10, 7, 5, 2, 0);
    },
    sidewalk: (p) => {
      p.fill(1);
      p.hline(0, 15, 16, 2);
      p.vline(15, 0, 16, 2);
      p.hline(0, 7, 16, 2);
      p.speckle([[4, 3], [11, 11], [3, 12]], 2);
    },
    grass: (p) => {
      p.fill(1);
      p.speckle([[2, 3], [3, 2], [10, 5], [11, 4], [6, 11], [7, 10], [13, 13], [14, 12]], 2);
    },
    path: (p) => {
      p.fill(0);
      p.speckle([[3, 4], [12, 2], [7, 9], [2, 13], [13, 12]], 1);
    },
    floorWood: (p) => {
      // Long boards: a seam every 8 rows, the odd board end, some grain.
      p.fill(1);
      p.hline(0, 7, 16, 2);
      p.hline(0, 15, 16, 2);
      p.vline(11, 0, 7, 2);
      p.vline(4, 8, 7, 2);
      p.speckle([[2, 3], [3, 3], [7, 4], [8, 4], [13, 2], [9, 11], [10, 11], [14, 12], [1, 12]], 0);
    },
    floorTile: (p) => {
      p.fill(0);
      p.rect(0, 0, 8, 8, 1);
      p.rect(8, 8, 8, 8, 1);
    },
    floorCarpet: (p) => {
      p.fill(2);
      p.speckle([[1, 1], [5, 5], [9, 1], [13, 5], [1, 9], [5, 13], [9, 9], [13, 13]], 1);
    },
    void: (p) => p.fill(3),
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
      p.rect(4, 3, 8, 10, 3);
      p.vline(7, 3, 10, 0);
      p.hline(4, 7, 8, 0);
      p.speckle([[5, 4], [9, 9]], 2);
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
      p.rect(4, 3, 3, 10, 2);
      p.rect(9, 3, 3, 10, 2);
      p.speckle([[4, 4], [9, 4]], 0);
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
      p.rect(4, 2, 8, 14, 3);
      p.rect(5, 3, 6, 5, 2);
      p.px(10, 10, 1);
    },
    doorGlass: (p) => {
      tiles.brick(p);
      p.rect(2, 1, 12, 15, 0);
      p.rect(3, 2, 10, 14, 3);
      p.rect(4, 3, 3, 8, 1);
      p.rect(9, 3, 3, 8, 1);
      p.px(7, 11, 0);
      p.px(8, 11, 0);
    },
    stoneDoor: (p) => {
      tiles.stone(p);
      p.rect(2, 1, 12, 15, 3);
      p.rect(3, 2, 4, 14, 2);
      p.rect(9, 2, 4, 14, 2);
      p.px(7, 9, 0);
      p.px(8, 9, 0);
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
      p.rect(6, 11, 4, 5, 3);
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
      p.rect(2, 6, 12, 8, 2);
      p.rect(6, 0, 4, 12, 3);
      p.rect(7, 1, 2, 10, 0);
      p.speckle([[4, 8], [11, 10], [5, 12]], 0);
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
      p.rect(3, 2, 10, 7, 1);
      p.vline(7, 2, 7, 3);
      p.hline(3, 5, 10, 3);
      p.speckle([[4, 3], [9, 3]], 0);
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
      tiles.wall(p);
      p.rect(1, 1, 14, 9, 3);
      p.rect(2, 2, 12, 7, 2);
      for (let y = 3; y < 9; y += 2) p.hline(3, y, 7, 0);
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
      p.rect(2, 2, 12, 7, 1);
      p.speckle([[3, 3], [4, 4], [10, 3]], 0);
    },
    dinerDoormat: (p) => {
      ground.floorTile(p);
      p.rect(2, 4, 12, 10, 3);
      p.rect(3, 5, 10, 8, 2);
    },
    plant: (p) => {
      ground.floorCarpet(p);
      p.rect(5, 10, 6, 6, 3);
      p.rect(6, 11, 4, 4, 2);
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
      p.rect(3, 2, 10, 5, 0);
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

  // --- Characters ---
  // spec: { species, fur, coat, hat, pants }
  //   species: frog | cat | dog | rabbit | bird | bear | mouse | owl | pig | human
  //   fur / coat / pants: palette shades (0-2)
  //   hat: none | fedora | cap | cloche | police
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
      p.rect(6, 9, 2, 3, coat === 2 ? 1 : 2); // arm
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
        p.vline(6, 8, 3, coat === 2 ? 1 : 2); // lapels
        p.vline(9, 8, 3, coat === 2 ? 1 : 2);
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
          p.hline(2, 6, 5, 2); // long mouth
        } else if (dir === "down") {
          p.rect(2, 1, 3, 3, 0);
          p.rect(11, 1, 3, 3, 0);
          p.hline(2, 1, 3, fur);
          p.hline(11, 1, 3, fur);
          p.px(3, 3, 3);
          p.px(12, 3, 3);
          p.hline(4, 6, 8, 2);
          p.px(4, 5, 2);
          p.px(11, 5, 2);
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
          p.rect(3, 3, 1, 4, 2);
          p.rect(12, 3, 1, 4, 2);
        } else {
          p.rect(9, 3, 2, 4, 2);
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
      const shade = hat === "police" ? 3 : hatShade;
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
      tileCache[name] = toCanvas(grid);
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
      Object.keys(set).forEach((dir) => (set[dir] = set[dir].map(toCanvas)));
      charCache.set(key, set);
    }
    return charCache.get(key);
  };

  window.VivariumArt = { PALETTE, TILE, tileCanvas, characterSprites, tileNames: Object.keys(tiles) };
})();
