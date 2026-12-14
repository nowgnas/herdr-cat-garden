// 일본풍 고양이 정원 배경(후지산·벚꽃·도리이·석등·돌길·붉은 다리) — 픽셀 데이터가 원본이고,
// garden.svg는 `node scripts/build-cat-sheet.mjs`가 여기서 만든 결과물입니다(손으로 고치지 마세요).
// 모든 그림은 이 저장소에서 직접 그렸습니다(외부 에셋 없음, ASSETS.md 참고).
//
// 그림마다 크기가 달라서 시트 위에 줄 단위로 차곡차곡 놓고(packShelves), 각 그림의 자리 {x, y, w, h}를
// PROPS로 내보냅니다. 화면에서는 그 크기 상자에 overflow_hidden을 걸고 시트를 음수 오프셋으로 밀어
// 한 그림만 보이게 합니다(garden-view.js의 prop()).
import { addRuns, packShelves, sheetSvg, checkArt } from "./pixel-sheet.js";

export const GARDEN_SHEET_PATH = "mods/board/garden.svg";
export const PROP_SCALE = 2; // 기본 표시 배율
export const SHEET_W = 96;

// 장면 팔레트(채도 높은 색 + 진한 외곽선)
export const SCENE = {
  o: "#2b2340", // 외곽선
  G: "#52755b", g: "#88a981", L: "#b5caa0", // 풀
  h: "#a4b9b2", H: "#839c97", // 먼 언덕
  t: "#9a6236", T: "#64401f", // 나무줄기·나무
  y: "#ffd23f", Y: "#f6a423", // 해·노랑
  w: "#ffffff", c: "#d4ecfb", // 구름
  r: "#d65c49", R: "#99483e", // 빨강
  k: "#e59fb8", K: "#b86e8b", // 분홍
  u: "#4d9be6", U: "#2f6db5", // 파랑(연못·우체통 깃발 등)
  d: "#cec4b1", D: "#b3aa99", // 흙길
  s: "#cfc9bd", S: "#968f82", // 돌
  f: "#d8bf8b", F: "#ad905e", // 흰 울타리
  m: "#9aa2b4", M: "#5d6476", // 쇠붙이
  p: "#df7a4b", P: "#a9532c", // 화분
  v: "#9b6bd6", // 보라 꽃
  x: "#1c1a24", // 바퀴
  e: "#ffe7ee", E: "#f4c1d1", // 벚꽃
  q: "#f5e9d3", Q: "#d7c5a8", // 建物の漆喰壁
  b: "#95b8c0", B: "#526e7e", // 窓・暖簾
  a: "#8da9bb", A: "#6d8ba2", // 후지산
  n: "#f5f1e8", N: "#d1e0e5", // 만년설
};
export const SCENE_KEYS = Object.keys(SCENE).join("");

const SUN = [
  "......YY......",
  ".Y....yy....Y.",
  "..Y........Y..",
  ".....yyyy.....",
  "....yywwyy....",
  "...yywwyyyY...",
  "YY.yyyyyyyY.YY",
  "yy.yyyyyyyY.yy",
  "...yyyyyyYY...",
  "....yyyYYY....",
  ".....YYYY.....",
  "..Y........Y..",
  ".Y....yy....Y.",
  "......YY......",
];
const CLOUD = [
  "........wwww..........",
  "...www.wwwwww.........",
  "..wwwwwwwwwwwww..ww...",
  ".wwwwwwwwwwwwwwwwwwww.",
  "wwwwwwwwwwwwwwwwwwwwww",
  "cwwwwwwwwwwwwwwwwwwwwc",
  ".cccccccccccccccccccc.",
];
const CLOUD_S = [
  "....www.......",
  "..wwwwwww.ww..",
  ".wwwwwwwwwwww.",
  "wwwwwwwwwwwwww",
  ".cccccccccccc.",
];
// 먼 언덕(가로로 이어 붙이는 타일): 왼쪽 끝과 오른쪽 끝 높이가 같게
const HILLS = [
  "..........HHHH..................",
  "......HHHHhhhhHHH...............",
  "....HHhhhhhhhhhhhHH.........HH..",
  "..HHhhhhhhhhhhhhhhhhHH...HHHhhHH",
  "HHhhhhhhhhhhhhhhhhhhhhHHHhhhhhhh",
  "hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh",
  "hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh",
];
const TREE = [
  "....oooooo....",
  "..ooeeEEEkoo..",
  ".oeeEEEEEEkko.",
  "oeeEEEEEEEEEko",
  "oeEEEEwEEEEkko",
  "oEEEEEEEEwEkko",
  "oEEwEEEEEEEkko",
  ".okEEEEEEEkko.",
  "..ookkkkkkoo..",
  "....ooTtoo....",
  ".....oTto.....",
  ".....oTto.....",
  "....ooTtoo....",
];
const BUSH = [
  "...oooo..ooo....",
  ".ooLLggooLgGoo..",
  "oLLggggggggggGo.",
  "oLgggkgggggkgGGo",
  "oggggggggggggGGo",
  ".oGGGGGGGGGGGGo.",
  "..oooooooooooo..",
];
// 대나무색 울타리(가로 타일 — 말뚝 4개를 이어 한 장으로)
const FENCE = [
  ".o....",
  "ofo...",
  "ofoooo",
  "offfff",
  "oFFFFF",
  "ofoooo",
  "ofo...",
  "ooo...",
];
const FENCE_TILE = FENCE.map(r => r.repeat(4));
// 땅(가로 타일): 위는 풀 가장자리, 아래는 흙길과 디딤돌
const GROUND = [
  "gLggggLggggggLgggggLgggggggLgggg",
  "gggGgggggGgggggGggGgggggGgggggGg",
  "GdGddGddGdddGddGdGddGdddGddGdddG",
  "dddddddddddddddddddddddddddddddd",
  "ddDdddddddddddDddddddddDdddddddd",
  "dddddddooooddddddddddddooooddddd",
  "ddDdddosssSodDddddddddosssSodddd",
  "ddddddossSSoddddddddddossSSodddd",
  "ddddddooooooddddddddddoooooodddd",
  "ddddddddddddddddddddddddDddddddd",
  "dDdddddddddddDdddddddddddddddddd",
  "ddddddddddddddddddDddddddddddddD",
  "ddddddddDddddddddddddddddddddddd",
  "dddddddddddddddddddddddddddddddd",
];
const BICYCLE = [
  ".............oo.......",
  "...ooo........o.......",
  "....o.......ooo.......",
  "....orrrrrrrro........",
  "...o.r.....r.o........",
  "..oxxxo..o.r.oxxxo....",
  ".ox.r.xo.ooo.x...xo...",
  "ox...r.xo.r.ox..r.xo..",
  "ox....oxooooox...xox..",
  "ox.....xo...ox.....xo.",
  ".ox...xo.....ox...xo..",
  "..oxxxo.......oxxxo...",
];
const WATERING_CAN = [
  "....ooooo.....",
  "...o.....o....",
  "...o.oooooo...",
  "oo..ouuuuuuo..",
  "ouo.ouwuuuuoo.",
  ".ouoouuuuuuouo",
  "..ouuuuuuuuo.o",
  "...oUuuuuuUo..",
  "...oUUUUUUUo..",
  "....ooooooo...",
];
const POT_PLANT = [
  "...o..o...",
  "..oLooLo..",
  ".oLgogLgo.",
  "oLggoggGo.",
  ".oGggggo..",
  "..ogGgGo..",
  "oooooooooo",
  "oppppppPPo",
  ".oooooooo.",
  ".opppppPo.",
  ".oppppPPo.",
  "..opppPo..",
  "..oooooo..",
];
const MAILBOX = [
  "..oooooo..r",
  ".ouuuuuuo.r",
  "ouwuuuuuUorr",
  "ouuuuuuuUor.",
  "ouooooooUo..",
  "ouuuuuuuUo..",
  "oooooooooo..",
  "....otTo....",
  "....otTo....",
  "....otTo....",
  "....otTo....",
  "...ottTTo...",
  "...oooooo...",
].map(r => r.padEnd(12, "."));
const POND = [
  "......oooooooooooo......",
  "...oooUUuuuuuuuuUUooo...",
  ".ooUuuuwwuuuuuuuuuuUUoo.",
  "oUuuuuuuuuuuuuwwuuuuuuUo",
  ".ooUUuuuuuuuuuuuuuuUUoo.",
  "...oooUUUUUUUUUUUUooo...",
  "......oooooooooooo......",
];
// 꽃: q 꽃잎은 색만 바꿔 여러 가지로
const FLOWER = [
  "..q..",
  ".qyq.",
  "..q..",
  "..G.q",
  "G.Gqy",
  ".GG.G",
  "..G..",
];
const flower = petal => FLOWER.map(r => r.replaceAll("q", petal));
// 자는 고양이 방석
const CUSHION = [
  "..oooooooooooooooo..",
  ".okkkkkkkkkkkkkkkko.",
  "okkwkkkkkkkkkkkkkkKo",
  "oKkkkkkkkkkkkkkkkKKo",
  ".oKKKKKKKKKKKKKKKKo.",
  "..oooooooooooooooo..",
];
// 완료 깃발(초록 바탕에 흰 체크)
const FLAG = [
  "oooooooo.",
  "oGGGGGwGo",
  "oGGGGwGGo",
  "oGwGwGGGo",
  "oGGwGGGGo",
  "oooooooo.",
  "o........",
  "o........",
  "o........",
  "oo.......",
];
// 빈 정원 표지판
const SIGN = [
  "oooooooooooo",
  "offfffffffFo",
  "ofFFfFFfFFFo",
  "offfffffffFo",
  "oooooooooooo",
  ".....oTo....",
  ".....oTo....",
  "....ooToo...",
];

// 雪をかぶった富士山。稜線だけを広げ、左右で青の陰影を変えます。
const FUJI = Array.from({ length: 18 }, (_, y) => Array.from({ length: 48 }, (_, x) => {
  const half = Math.floor(2 + y * 1.25), distance = Math.abs(x - 24);
  if (distance > half) return ".";
  const snow = y <= 3 || (y <= 6 && ((x + 2) % 7 < 3 || distance < 3));
  return snow ? (x < 24 ? "n" : "N") : (x < 24 ? "a" : "A");
}).join(""));
const TORII = [
  "oo................oo",
  ".oooooooooooooooooo.",
  ".orrrrrrrrrrrrrrrro.",
  "..oooooooooooooooo..",
  "...orRo......orRo...",
  "...orRooooooooRRo...",
  "...orrrrrrrrrrRRo...",
  "...orRooooooooRRo...",
  "...orRo......orRo...",
  "...orRo......orRo...",
  "...orRo......orRo...",
  "...orRo......orRo...",
  "..ossSSo....ossSSo..",
  "..oooooo....oooooo..",
];
const LANTERN = [
  ".....ooo.....",
  "....ossSo....",
  "..oossssSoo..",
  ".osssssssSSo.",
  "ooooooooooooo",
  "...ofyyfSo...",
  "...ofyyfSo...",
  "..oossssSoo..",
  "..ooooooooo..",
  ".....osSo....",
  ".....osSo....",
  "....ossSSo...",
  "..oossssSSoo.",
  "..oooooooooo.",
];
const BRIDGE = [
  "........oooooooo........",
  ".....ooorrrrrrrrooo.....",
  "...oorrrRRRRRRRRrrroo...",
  "..orrRoo........ooRrro..",
  ".orRoo.r........r.ooRro.",
  "orrrooorooooooooRooorrro",
  "orrrrrrrrrrrrrrrrrrrrRRo",
  "ooRRRRRRRRRRRRRRRRRRRRoo",
  "..orRo..orRo..orRo......",
  "..orRo..orRo..orRo......",
  "..oooo..oooo..oooo......",
  "........................",
];
const BAMBOO = [
  "..G.....G.....",
  ".GLG...GLG....",
  "..GG.G.GG.....",
  "...oGoGo......",
  ".GGogGoGG.....",
  "GLLooGooLLG...",
  "...oLooLGo....",
  ".GGoooLoGG....",
  "GLLooGoLLLG...",
  "...oGooGGo....",
  "...oLooLGo....",
  "...oGooGGo....",
  "..osssssSSo...",
  "..ooooooooo...",
];

// 街並みは矩形と段付きの瓦屋根で描く。画像ファイルは他の小物と同じ生成シートにまとめる。
function architecture(width, height, draw) {
  const pixels = Array.from({ length: height }, () => Array(width).fill("."));
  const rect = (x, y, w, h, color) => {
    for (let row = Math.max(0, y); row < Math.min(height, y + h); row++)
      for (let col = Math.max(0, x); col < Math.min(width, x + w); col++) pixels[row][col] = color;
  };
  const roof = (x, y, w, h) => {
    for (let row = 0; row < h; row++) {
      const inset = Math.max(0, Math.floor((h - row - 1) * 1.4));
      rect(x + inset, y + row, w - inset * 2, 1, row % 3 === 0 ? "m" : "M");
    }
    rect(x, y + h - 1, w, 1, "o");
    rect(x, y + h - 2, 2, 1, "M"); rect(x + w - 2, y + h - 2, 2, 1, "M");
  };
  const lattice = (x, y, w, h) => {
    rect(x, y, w, h, "T"); rect(x + 1, y + 1, w - 2, h - 2, "q");
    for (let col = x + 3; col < x + w - 1; col += 3) rect(col, y + 1, 1, h - 2, "t");
    rect(x + 1, y + Math.floor(h / 2), w - 2, 1, "t");
  };
  draw(rect, roof, lattice);
  return pixels.map(row => row.join(""));
}
const MACHIYA = architecture(42, 34, (r, roof, window) => {
  r(4, 8, 34, 25, "T"); r(5, 9, 32, 21, "q");
  roof(0, 0, 42, 10);
  window(7, 12, 12, 11); window(23, 11, 11, 20);
  r(5, 25, 16, 6, "t"); r(5, 27, 16, 1, "T");
  r(2, 32, 38, 2, "S"); r(34, 12, 1, 9, "T");
  r(35, 15, 4, 7, "R"); r(35, 16, 3, 4, "r"); r(36, 15, 1, 6, "e");
});
const SHOP = architecture(46, 38, (r, roof, window) => {
  r(4, 7, 38, 29, "T"); r(5, 8, 36, 26, "q");
  roof(0, 0, 46, 8);
  window(8, 10, 12, 10); window(24, 10, 12, 10);
  roof(2, 20, 42, 4);
  r(7, 24, 32, 11, "T"); r(8, 25, 29, 9, "Q");
  r(10, 24, 26, 5, "B");
  for (const x of [16, 23, 30]) r(x, 27, 1, 2, ".");
  window(10, 30, 10, 5); window(24, 30, 11, 5);
  r(36, 9, 5, 11, "r"); r(37, 10, 3, 9, "q");
  r(2, 36, 42, 2, "S");
});
const PAGODA = architecture(32, 52, (r, roof, window) => {
  r(15, 0, 2, 9, "T"); r(14, 2, 4, 1, "y");
  r(9, 13, 14, 9, "T"); r(10, 14, 12, 7, "q"); window(13, 15, 6, 6);
  roof(5, 6, 22, 8);
  r(7, 28, 18, 9, "T"); r(8, 29, 16, 7, "q"); window(11, 30, 10, 6);
  roof(2, 21, 28, 8);
  r(5, 43, 22, 8, "T"); r(6, 44, 20, 6, "q"); window(11, 44, 10, 7);
  roof(0, 36, 32, 8);
  r(3, 51, 26, 1, "S");
});

// 일본 도심의 창문 격자 빌딩과 옥상 설비가 있는 아파트.
const OFFICE = architecture(25, 58, r => {
  r(3, 8, 20, 49, "B"); r(4, 9, 17, 47, "b");
  r(7, 3, 12, 5, "M"); r(12, 0, 1, 4, "M");
  for (let y = 12; y < 52; y += 6)
    for (let x = 6; x < 21; x += 5) r(x, y, 3, 4, (x + y) % 3 ? "c" : "q");
  r(10, 51, 7, 6, "B"); r(2, 57, 22, 1, "S");
});
const APARTMENT = architecture(32, 42, r => {
  r(2, 6, 28, 35, "Q"); r(3, 7, 26, 33, "q");
  r(5, 2, 9, 4, "S"); r(23, 0, 1, 6, "M"); r(19, 1, 9, 1, "M");
  for (let y = 10; y < 37; y += 8) {
    for (let x = 5; x < 27; x += 8) r(x, y, 5, 5, "B");
    r(2, y + 5, 28, 1, "S");
  }
  r(1, 40, 30, 2, "S");
});

const ITEMS = [
  ["office", OFFICE], ["apartment", APARTMENT], ["machiya", MACHIYA], ["shop", SHOP], ["pagoda", PAGODA],
  ["fuji", FUJI], ["torii", TORII], ["lantern", LANTERN], ["bridge", BRIDGE], ["bamboo", BAMBOO],
  ["hills", HILLS], ["sun", SUN], ["cloud", CLOUD], ["cloudS", CLOUD_S], ["tree", TREE], ["bush", BUSH],
  ["fence", FENCE_TILE], ["ground", GROUND], ["bicycle", BICYCLE], ["can", WATERING_CAN], ["pot", POT_PLANT],
  ["mailbox", MAILBOX], ["pond", POND], ["flowerR", flower("r")], ["flowerY", flower("w")], ["flowerK", flower("k")],
  ["flowerV", flower("v")], ["cushion", CUSHION], ["flag", FLAG], ["sign", SIGN],
].map(([name, rows]) => ({ name, rows }));

const packed = packShelves(ITEMS, SHEET_W);
export const PROPS = packed.rects;
export const GARDEN_SHEET_W = packed.width, GARDEN_SHEET_H = packed.height;

export const artProblems = () => ITEMS.flatMap(({ name, rows }) => checkArt(name, rows, SCENE_KEYS));

export function buildGardenSvg() {
  const byColor = new Map();
  for (const { name, rows } of ITEMS) addRuns(byColor, rows, SCENE, PROPS[name].x, PROPS[name].y);
  return sheetSvg(byColor, GARDEN_SHEET_W, GARDEN_SHEET_H, PROP_SCALE,
    "Generated by scripts/build-cat-sheet.mjs from mods/board/garden-sprites.js. Original pixel art for herdr-agent-board (see ASSETS.md). Do not edit by hand.");
}
