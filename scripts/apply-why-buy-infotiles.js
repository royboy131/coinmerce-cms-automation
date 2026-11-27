#!/usr/bin/env node
/**
 * Applies the approved "Why buy [coin] at Coinmerce?" info tiles to all coin
 * records in DatoCMS (nl / en / de), using shared images and coin-name copy.
 *
 * Usage: node --env-file=.env scripts/apply-why-buy-infotiles.js
 */
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { buildClient, buildBlockRecord } from '@datocms/cma-client-node';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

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

const LOGO_CARD = 'YQarySx2QOyVA4ALfOyT3Q';
const UPLOADS = {
  afm: 'bFB7xkbtT0qeOgynrt5o_A',
  instant: 'bsskoU-FRAWAHOGBdukpeA',
  support: 'W7hpvJQkRv-QdVN-Y9LUKg',
};

/**
 * Builds localized why-buy section title + 3 tiles for one coin.
 * Uses the coin display name (not ticker) in dynamic copy.
 *
 * @param {string} name - Coin display name (e.g. "Zilliqa").
 * @returns {Record<'nl'|'en'|'de', { sectionTitle: string, tiles: { title: string, description: string, image: string }[] }>}
 */
function buildCopy(name) {
  return {
    nl: {
      sectionTitle: `Waarom ${name} kopen bij Coinmerce?`,
      tiles: [
        {
          title: 'MiCAR-gelicentieerd',
          description:
            'Coinmerce is een onder MiCAR gereguleerde cryptodienstverlener, onder toezicht van de AFM.',
          image: UPLOADS.afm,
        },
        {
          title: 'Direct met iDEAL kopen',
          description: `Binnen 5 minuten je eerste ${name} in je wallet.`,
          image: UPLOADS.instant,
        },
        {
          title: '24/7 support',
          description: 'Nederlandse klantenservice via chat en mail.',
          image: UPLOADS.support,
        },
      ],
    },
    en: {
      sectionTitle: `Why buy ${name} at Coinmerce?`,
      tiles: [
        {
          title: 'MiCAR Licensed',
          description:
            'As a provider of crypto-asset services, Coinmerce is regulated under MiCAR and is supervised by the AFM.',
          image: UPLOADS.afm,
        },
        {
          title: 'Instant Buy',
          description: `Get your first ${name} in your wallet within 5 minutes.`,
          image: UPLOADS.instant,
        },
        {
          title: '24/7 support',
          description: 'Customer support via chat and email in your preferred language.',
          image: UPLOADS.support,
        },
      ],
    },
    de: {
      sectionTitle: `Warum ${name} bei Coinmerce kaufen?`,
      tiles: [
        {
          title: 'MiCAR-lizenziert',
          description:
            'Als Anbieter von Krypto-Asset-Dienstleistungen wird Coinmerce nach MiCAR reguliert und von der AFM beaufsichtigt.',
          image: UPLOADS.afm,
        },
        {
          title: 'Sofort kaufen',
          description: `Innerhalb von 5 Minuten deine erste ${name} in deiner Wallet.`,
          image: UPLOADS.instant,
        },
        {
          title: '24/7 Support',
          description: 'Kundenservice per Chat und E-Mail in deiner bevorzugten Sprache.',
          image: UPLOADS.support,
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
 * Updates why-buy title + infotiles on one coin and publishes when already live.
 *
 * @param {import('@datocms/cma-client-node').Client} client
 * @param {object} item - Nested coin item from DatoCMS.
 * @returns {Promise<'published'|'updated_draft'>}
 */
async function updateCoin(client, item) {
  const name = item.name || item.symbol || 'crypto';
  const copy = buildCopy(name);
  const info_tile_title = { ...(item.info_tile_title || {}) };
  const infotiles = { ...(item.infotiles || {}) };

  for (const loc of ['nl', 'en', 'de']) {
    const c = copy[loc];
    info_tile_title[loc] = c.sectionTitle;
    const existing = item.infotiles?.[loc] || [];
    infotiles[loc] = c.tiles.map((tile, idx) =>
      block(
        LOGO_CARD,
        {
          title: tile.title,
          description: tile.description,
          image: { upload_id: tile.image },
        },
        existing[idx]?.id
      )
    );
  }

  await client.items.update(item.id, { info_tile_title, infotiles });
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
  const outPath = resolve(ROOT, 'output', 'apply-why-buy-infotiles.json');
  writeFileSync(outPath, JSON.stringify(log, null, 2));
  console.log(`\nDone. ok=${log.summary.ok} errors=${log.summary.errors}`);
  console.log(`Report: ${outPath}`);
  if (log.errors.length) {
    for (const e of log.errors.slice(0, 20)) console.log(`  - ${e.name}: ${e.error}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
