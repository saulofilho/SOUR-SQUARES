// Twelve loops to start from. A starter replaces the pattern you are on, never the tempo or the sound.
// Name, notes, marks, then kick, snare, clap, hat, open, tom, and lane lengths where they are not 16.
import { firstPiece, pattern } from "./state.js";
const own = firstPiece().pats, F = "X...X...X...X...", NO = "................", CLAP = "....X.......X...", OFF = "..x...x...x...x.";
export const STARTERS = [
  ["Zest", own[0]], ["Pulp", own[1]], ["Peel", own[2]], ["Rind", own[3]],
  // two notes and a lot of air
  ["Pip",     pattern("0..0..0...0..5..", "a.....s...a..s..", [F, NO, CLAP, OFF, NO, "..............x."])],
  // straight sixteenths; the accents do the talking
  ["Squash",  pattern("0000500000005003", "a..sa...s..a..sa", [F, NO, CLAP, "x.x.x.x.x.x.x.x.", "..X...X...X...X.", NO])],
  // half steps in the dark scale, crawling
  ["Bitter",  pattern("0010.0410010.031", "a.s...as..s..as.", [F, "............x..x", NO, "xxxxXxxxxxxxXxxx", "......x.......x.", NO])],
  // an arpeggio that never lands where you expect
  ["Sherbet", pattern("0235.5320.35.420", "a...s...a...s.s.", [F, NO, CLAP, "..xx..xx..xx..xx", NO, ".......x..x....."])],
  // a house bass: short, off the beat
  ["Tonic",   pattern("..0..0.3..0..52.".replace(/^\./, "0"), "a.a..s....a..ss.", [F, NO, CLAP, "x..xx..xx..xx..x", OFF, NO])],
  // broken beat
  ["Brine",   pattern("0..00.5.0..03.2.", "a...s.a...s..as.", ["X..X....X.X.....", CLAP, NO, "x.x.x.xxx.x.x.xx", "..............x.", ".......x......x."])],
  // five against sixteen: toms and hats drift, the kick does not
  ["Vinegar", pattern("0.5.0.5.3.5.0.5.", "a.s...s.a.s...s.", [F, NO, "............X...", "X.xx.xx.........", NO, "x..x............"], [16, 16, 16, 7, 16, 5])],
  // slow water; try it at 100
  ["Cordial", pattern("0.....3...0.2...", "s.....a...s.s...", ["X.........X.....", "........X.......", NO, "x.x.x.x.x.x.x.x.", "......x.........", "...x.......x...."])]];
