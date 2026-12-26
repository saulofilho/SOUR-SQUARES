// Makes the WAV away from the page, so nothing stutters while it works.
import { render, wav } from "./render.js";
const get = async (u, how) => { const r = await fetch(new URL(u, import.meta.url)); if (!r.ok) throw new Error(`${u} ${r.status}`); return r[how](); };
onmessage = async ({data}) => {
  try {
    const [bytes, ids] = await Promise.all([get("../wasm/acid-engineer.wasm", "arrayBuffer"), get("param-ids.json", "json")]);
    const file = wav(await render(data, {bytes, ids})); postMessage({file}, [file]);
  } catch (e){ postMessage({error: e.message}); }
};
