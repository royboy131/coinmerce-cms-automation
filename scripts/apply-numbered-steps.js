#!/usr/bin/env node
/**
 * Applies coin-specific "Buying [coin] is easy" numbered steps to all coin
 * records in DatoCMS (nl / en / de).
 *
 * Usage: node --env-file=.env scripts/apply-numbered-steps.js
 */
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { buildClient, buildBlockRecord } from '@datocms/cma-client-node';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const DESCRIPTION_CARD = 'b0J7ynqkRKeHL_-4aSLRAw';

function loadEnv() {
  const path = resolve(ROOT, '.env');
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf-8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq <= 0) continue;
    const k = t.slice(0, eq).trim();
    const v = t.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (k && process.env[k] == null) process.env[k] = v;
  }
}
loadEnv();

/**
 * Builds localized numbered-steps title + 3 cards for one coin.
 * Uses the coin display name (not ticker) in dynamic copy.
 *
 * @param {string} name - Coin display name (e.g. "Xai").
 * @returns {Record<'nl'|'en'|'de', { title: string, steps: { title: string, description: string }[] }>}
 */
export function buildCopy(name) {
  return {
    nl: {
      title: `${name} kopen is makkelijk`,
      steps: [
        {
          title: 'Maak een account',
          description: `Maak gratis een account aan om ${name} te kopen. Het gaat sneller dan je denkt. Voor je veiligheid vragen we je om je identiteit te verifiëren, maar we hebben het zo eenvoudig mogelijk gemaakt.`,
        },
        {
          title: "Stort euro's",
          description: `Stort euro's via de betaalmethode van jouw keuze. Het geld staat direct op je account, klaar voor je eerste ${name}-aankoop!`,
        },
        {
          title: `Koop ${name}`,
          description: `Selecteer ${name} en koop al vanaf €1. Zo eenvoudig is het: je bezit nu je eerste ${name}.`,
        },
      ],
    },
    en: {
      title: `Buying ${name} is easy`,
      steps: [
        {
          title: 'Create an account',
          description: `Create your account for free to start buying ${name}. It's faster than you think. For your security we ask you to verify your identity, but we've made it as simple as possible.`,
        },
        {
          title: 'Deposit euros',
          description: `Deposit euros via the payment method of your choice. The money is available in your account immediately, ready for your first ${name} purchase!`,
        },
        {
          title: `Buy ${name}`,
          description: `Select ${name} and buy from just €1. It's that simple: you now own your first ${name}.`,
        },
      ],
    },
    de: {
      title: `${name} kaufen ist einfach`,
      steps: [
        {
          title: 'Konto erstellen',
          description: `Erstelle kostenlos dein Konto, um ${name} zu kaufen. Es geht schneller, als du denkst. Zur Sicherheit bitten wir dich, deine Identität zu verifizieren – wir haben es so einfach wie möglich gemacht.`,
        },
        {
          title: 'Euro einzahlen',
          description: `Zahle Euro über die Zahlungsmethode deiner Wahl ein. Das Geld ist sofort auf deinem Konto verfügbar – bereit für deinen ersten ${name}-Kauf!`,
        },
        {
          title: `${name} kaufen`,
          description: `Wähle ${name} und kaufe schon ab 1 €. So einfach ist es: Du besitzt jetzt deine erste ${name}.`,
        },
      ],
    },
  };
}

/**
 * Builds a nested CMA block record for modular content updates.
 *
 * @param {string} itemTypeId
 * @param {object} attributes
 * @param {string} [existingId]
 * @returns {object}
 */
function block(itemTypeId, attributes, existingId) {
  const payload = { item_type: { type: 'item_type', id: itemTypeId }, ...attributes };
  if (existingId) payload.id = existingId;
  return buildBlockRecord(payload);
}

/**
 * Updates numbered-steps title + cards on one coin and publishes when already live.
 *
 * @param {import('@datocms/cma-client-node').Client} client
 * @param {object} item - Nested coin item from DatoCMS.
 * @returns {Promise<'published'|'updated_draft'>}
 */
async function updateCoin(client, item) {
  const name = item.name || item.symbol || 'crypto';
  const copy = buildCopy(name);
  const numbered_steps_title = { ...(item.numbered_steps_title || {}) };
  const numbered_steps_cards = { ...(item.numbered_steps_cards || {}) };

  for (const loc of ['nl', 'en', 'de']) {
    const c = copy[loc];
    numbered_steps_title[loc] = c.title;
    const existing = Array.isArray(item.numbered_steps_cards?.[loc])
      ? item.numbered_steps_cards[loc]
      : [];
    numbered_steps_cards[loc] = c.steps.map((step, idx) =>
      block(
        DESCRIPTION_CARD,
        {
          title: step.title,
          description: step.description,
        },
        existing[idx]?.id
      )
    );
  }

  await client.items.update(item.id, { numbered_steps_title, numbered_steps_cards });
  if (item.meta?.status === 'published' || item.meta?.status === 'updated') {
    await client.items.publish(item.id);
    return 'published';
  }
  return 'updated_draft';
}

async function main() {
  if (!process.env.DATOCMS_API_TOKEN) {
    console.error('Missing DATOCMS_API_TOKEN');
    process.exit(1);
  }

  mkdirSync(resolve(ROOT, 'output'), { recursive: true });
  const client = buildClient({ apiToken: process.env.DATOCMS_API_TOKEN });
  const coinType = (await client.itemTypes.list()).find((t) => t.api_key === 'coin');
  if (!coinType) throw new Error('coin model not found');

  const log = { startedAt: new Date().toISOString(), ok: [], errors: [] };
  let i = 0;

  for await (const item of client.items.listPagedIterator({
    filter: { type: coinType.id },
    nested: true,
    version: 'current',
    order_by: 'name_ASC',
  })) {
    i += 1;
    const label = `${item.name} (${item.symbol})`;
    process.stdout.write(`[${i}] ${label}... `);
    try {
      const status = await updateCoin(client, item);
      console.log(status);
      log.ok.push({
        id: item.id,
        name: item.name,
        symbol: item.symbol,
        coin_id: item.coin_id,
        status,
      });
    } catch (err) {
      console.log(`ERROR ${err.message.slice(0, 140)}`);
      log.errors.push({
        id: item.id,
        name: item.name,
        symbol: item.symbol,
        error: err.message.slice(0, 400),
      });
    }
  }

  log.finishedAt = new Date().toISOString();
  log.summary = { ok: log.ok.length, errors: log.errors.length };
  const outPath = resolve(ROOT, 'output', 'apply-numbered-steps.json');
  writeFileSync(outPath, JSON.stringify(log, null, 2));
  console.log(`\nDone. ok=${log.summary.ok} errors=${log.summary.errors}`);
  console.log(`Report: ${outPath}`);
  if (log.errors.length) {
    for (const e of log.errors.slice(0, 20)) console.log(`  - ${e.name}: ${e.error}`);
  }
}

const isDirectRun =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
