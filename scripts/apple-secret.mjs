// Génère AUTH_APPLE_SECRET (jeton JWT signé avec la clé privée .p8 d'Apple, valable 180 jours au plus).
// Usage : node scripts/apple-secret.mjs <TEAM_ID> <KEY_ID> <SERVICES_ID> <chemin/vers/AuthKey_XXXX.p8>
// Puis copiez le résultat dans AUTH_APPLE_SECRET (Netlify et .env.local) ; AUTH_APPLE_ID = SERVICES_ID.
import { readFileSync } from "node:fs";
import { importPKCS8, SignJWT } from "jose";

const [teamId, keyId, clientId, keyPath] = process.argv.slice(2);
if (!teamId || !keyId || !clientId || !keyPath) {
  console.error("Usage : node scripts/apple-secret.mjs <TEAM_ID> <KEY_ID> <SERVICES_ID> <AuthKey.p8>");
  process.exit(1);
}
const key = await importPKCS8(readFileSync(keyPath, "utf8"), "ES256");
const now = Math.floor(Date.now() / 1000);
const jwt = await new SignJWT({})
  .setProtectedHeader({ alg: "ES256", kid: keyId })
  .setIssuer(teamId)
  .setIssuedAt(now)
  .setExpirationTime(now + 180 * 24 * 3600)
  .setAudience("https://appleid.apple.com")
  .setSubject(clientId)
  .sign(key);
console.log(jwt);
console.error(`\nValable jusqu'au ${new Date((now + 180 * 24 * 3600) * 1000).toLocaleDateString("fr-FR")} : pensez à le régénérer avant.`);
