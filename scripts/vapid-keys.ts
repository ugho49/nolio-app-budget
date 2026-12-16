// Génère la paire de clés VAPID des notifications push et l'enregistre comme secrets du Worker.
// À lancer UNE fois (`bun run vapid`) : changer de clés invalide les abonnements existants
// (il faudrait réactiver les notifications dans le Profil sur chaque appareil).
import { generateVapidKeys } from "../worker/webpush";

const keys = await generateVapidKeys();
const secrets = { VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey };

if (process.argv.includes("--print")) {
  for (const [name, value] of Object.entries(secrets)) console.log(`${name}=${value}`);
  process.exit(0);
}

for (const [name, value] of Object.entries(secrets)) {
  const proc = Bun.spawn(["bunx", "wrangler", "secret", "put", name], { stdin: "pipe", stdout: "inherit", stderr: "inherit" });
  proc.stdin.write(value);
  await proc.stdin.end();
  if ((await proc.exited) !== 0) {
    console.error(`\nÉchec de « wrangler secret put ${name} ». Connecte-toi (bunx wrangler login) puis relance, ou définis à la main :`);
    for (const [n, v] of Object.entries(secrets)) console.error(`  ${n}=${v}`);
    process.exit(1);
  }
}
console.log("\nClés VAPID enregistrées. Active les notifications dans Profil, depuis l'app installée sur ton téléphone.");
