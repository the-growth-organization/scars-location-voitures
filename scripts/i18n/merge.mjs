// Ajoute des traductions aux 9 langues. Usage : node scripts/i18n/merge.mjs fichier.json
// Fichier : { "Namespace": { "cle": { "fr": "...", "en": "...", ... } } } (clés imbriquées possibles avec ".")
import { readFileSync, writeFileSync } from "node:fs";
const langs = ["fr", "en", "es", "de", "ar", "ary", "ja", "zh", "ko"];
const add = JSON.parse(readFileSync(process.argv[2], "utf8"));
const isLeaf = (v) => v && typeof v === "object" && "fr" in v && typeof v.fr === "string";
for (const l of langs) {
  const p = `src/messages/${l}.json`;
  const m = JSON.parse(readFileSync(p, "utf8"));
  const walk = (src, dst, path) => {
    for (const [k, v] of Object.entries(src)) {
      if (isLeaf(v)) {
        if (!(l in v)) throw new Error(`${path}${k} : ${l} manquant`);
        dst[k] = v[l];
      } else {
        dst[k] ??= {};
        walk(v, dst[k], `${path}${k}.`);
      }
    }
  };
  walk(add, m, "");
  writeFileSync(p, JSON.stringify(m, null, 2) + "\n");
}
console.log("ok");
