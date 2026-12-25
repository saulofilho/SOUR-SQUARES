// The two pictures: the lemon (16 x 13 pixels) and the wave inside the sounding square (10 x 10).
const WIDTHS = [4, 8, 10, 12, 14, 16, 16, 16, 14, 12, 10, 8, 4];
const CALM = [[5,4],[5,5],[10,4],[10,5],[5,8],[6,8],[7,8],[8,8],[9,8],[10,8]];
const SOUR = [[4,3],[5,4],[4,5],[11,3],[10,4],[11,5],[5,9],[6,8],[7,9],[8,8],[9,9],[10,8]];
export function drawLemon(el, sour){
  const body = WIDTHS.map((w, y) => `<rect x="${8 - w/2}" y="${y}" width="${w}" height="1" fill="#E6FF2A"/>`);
  const face = (sour ? SOUR : CALM).map(([x, y]) => `<rect x="${x}" y="${y}" width="1" height="1"/>`);
  el.innerHTML = `<svg viewBox="0 0 16 13" aria-hidden="true">${body.join("")}${face.join("")}</svg>`;
}
// The real sound of the line, about one period of the note. square: the button it sits on, or null.
export function drawWave(canvas, square, step, scope, rate, semis){
  const show = !!(square?.offsetWidth && scope); if (canvas.hidden === show) canvas.hidden = !show;
  if (!show) return;
  canvas.style.left = square.offsetLeft + "px"; canvas.style.top = square.offsetTop + "px";
  const g = canvas.getContext("2d"); g.clearRect(0, 0, 10, 10);
  g.fillStyle = step.a && step.s ? "#E8321E" : step.a ? "#000" : step.s ? "#E6FF2A" : "#fff";
  let from = 0; for (let i = 1; i < 512; i++) if (scope[i-1] < 0 && scope[i] >= 0){ from = i; break; }  // hold it still
  const span = Math.min(rate/(55*Math.pow(2, semis/12)), 1023 - from);
  for (let x = 0, last = null; x < 8; x++){
    const y = Math.max(1, Math.min(8, Math.round(4.5 - scope[from + Math.floor(x/8*span)]*14)));
    const top = last === null ? y : Math.min(y, last), end = last === null ? y : Math.max(y, last);
    g.fillRect(x + 1, top, 1, end - top + 1); last = y;
  }
}
