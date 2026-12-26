// Ports nobody uses, so that a test never opens some other project's page.
import { createServer } from "node:net";
export const freePorts = async n => {
  const held = await Promise.all(Array.from({length:n}, () => new Promise((r, no) => { const s = createServer().once("error", no); s.listen(0, "127.0.0.1", () => r(s)); })));
  const ports = held.map(s => s.address().port); await Promise.all(held.map(s => new Promise(r => s.close(r)))); return ports;
};
