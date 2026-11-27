/**
 * Create Trust Your Coin partner campaign landing page in DatoCMS (draft).
 *
 * Usage: node --env-file=.env scripts/publish-trust-your-coin-campaign.js
 */

import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { writeFileSync, existsSync } from 'fs';
import { buildClient, buildBlockRecord } from '@datocms/cma-client-node';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const LOGO_PATH =
  process.env.TYC_LOGO_PATH ||
  '/Users/roydejong/.cursor/projects/Users-roydejong-Documents-GitHub-coin-ai-generation/assets/trust_your_logo-ad5ae6e3-be27-48c3-80ef-cb8bd88a3e8e.png';

const REF_URL = 'https://platform.coinmerce.io/r/POgSedBZ3N/';
const REVIEW_URL = 'https://www.trustyourcoin.com/nl/exchanges/coinmerce';
const TYC_SITE = 'https://www.trustyourcoin.com/nl';

// Item type IDs (Coinmerce Website project)
const T = {
  campaign_page: 'WjmaJdIlTNq-cid7Agb0gg',
  campaign_hero: 'RTSjx_10R96-QE0bJFOCoQ',
  campaign_partnership: 'TY7aDik3Sk-xx86I1j6bUg',
  campaign_why_section: 'GZ9Y_WGtSEuLXeA8QhAKbw',
  campaign_how_work: 'ZstHh6mEREGZU5GFNsi8fQ',
  campaign_popular_coin: 'QJFYiu9MSYSPeHxmxE6Z6Q',
  campaign_rectangle_section: 'NKgnG9hbRTKcwA1Z-X5mzw',
  campaign_accordion: 'MEkq_t87QH21MMKy3I-jAw',
  campaign_navbar: 'dldXaMgeQBemsh-e4jUKuQ',
  campaign_footer: 'O5ZxacXoTjy2q3X85cmvYA',
  link_button: 'UVoEzvhCRx-39uo0OJ5Ddw',
  featureblock: 'A7QMGHSFTFKDcoIeobnUvQ',
  clicable_image: 'AXkCUnkCSPSx7J_YxZLTvg',
  trust_bar_block: 'KtD96x73SjGAEF2K97WgQg',
  accordion: 'eq-3ykKrTAWhlFCMgraKkQ',
  faq_item: 'PA6iv6lLQ4SVjiusreUBEw',
};

// Reuse known Coinmerce logo upload from Ajax campaign
const COINMERCE_LOGO_UPLOAD_ID = 'dsOW-so2SUuyONof9ukBbQ';
// Reuse icons from Ajax why/how sections when available
const ICON = {
  regulated: 'c0h00jxHRqumoipqm8THkA',
  coins: 'fEYp2aNtSWKvqiFT2OqSXw',
  start: 'G7z8rBWAQoOwY_mIglahuQ',
  account: 'dZTrzsljQzSAxvY4gbu30A',
  verify: 'acW63DxYTXGoaIVJncayvw',
  buy: 'KoZ6GOb6T9-BTYpMiNun4w',
};

function btn(label, link = REF_URL) {
  return buildBlockRecord({
    item_type: { type: 'item_type', id: T.link_button },
    label,
    link,
    test_id: '',
  });
}

function feature({ title, subtitle = '', img = null, imgAlt = '', cta = null }) {
  return buildBlockRecord({
    item_type: { type: 'item_type', id: T.featureblock },
    feature_title: title,
    feature_subtitle: subtitle,
    feature_img: img ? fileRef(img, imgAlt || title) : null,
    feature_cta: cta,
  });
}

function faq(question, answer, isOpen = false) {
  return buildBlockRecord({
    item_type: { type: 'item_type', id: T.faq_item },
    question,
    answer,
    is_open: isOpen,
  });
}

function fileRef(uploadId, alt) {
  return {
    upload_id: uploadId,
    alt: alt || '',
    title: null,
    custom_data: {},
    focal_point: null,
  };
}

function clickableImage(uploadId, link, alt) {
  return buildBlockRecord({
    item_type: { type: 'item_type', id: T.clicable_image },
    image: fileRef(uploadId, alt),
    image_link: link,
  });
}

const COPY = {
  nl: {
    slug: 'trust-your-coin',
    meta_title: 'Trust Your Coin × Coinmerce | Veilig starten met Custody',
    meta_description:
      'Start via Trust Your Coin bij Coinmerce met een Custody-account. AFM/MiCA-vergunning, Nederlandstalige support en 1:1 bewaring via een stichting.',
    nav_cta: 'Start via Trust Your Coin',
    hero_badge: 'Aanbevolen door Trust Your Coin',
    hero_title: 'Crypto kopen met toezicht, lage kosten en duidelijke keuzes',
    hero_description:
      'Trust Your Coin-lezers kiezen Coinmerce voor veiligheid en transparantie. Start met een Custody-account: AFM/MiCA-vergunning, Nederlandstalige (telefonische) support en 1:1 bewaring via een aparte stichting — gescheiden van Coinmerce B.V.',
    hero_cta: 'Open Custody-account',
    hero_info_1_title: 'TYC scores',
    hero_info_1_sub: 'Klantenservice A · Gebruiksgemak A · Veiligheid 7/10',
    hero_info_2_title: 'Custody voorop',
    hero_info_2_sub: 'Duidelijke keuze: veilig bewaren, Yield als optie',
    partner_title: 'Trust Your Coin × Coinmerce',
    partner_subtitle:
      'Onafhankelijke review meets Nederlands gereguleerd platform. Wij lossen de Custody vs Yield-keuze voor je op: Custody staat voorop.',
    partner_cta: 'Bekijk de TYC-review',
    why_title: 'Waarom Trust Your Coin Coinmerce aanbeveelt',
    why_subtitle: 'Gebouwd rond toezicht, kosten en veiligheid — precies waar voorzichtige beleggers op letten.',
    why_cards: [
      {
        title: 'AFM-vergunning onder MiCA',
        subtitle:
          'Coinmerce is een crypto-dienstverlener met MiCAR-vergunning, onder toezicht van de AFM. Geen schimmig offshore-platform.',
        img: ICON.regulated,
      },
      {
        title: 'Nederlandstalige support, ook telefonisch',
        subtitle:
          'Hulp in het Nederlands wanneer je die nodig hebt — inclusief telefonische klantenservice.',
        img: ICON.start,
      },
      {
        title: '1:1 bewaring via een stichting',
        subtitle:
          'Jouw crypto wordt 1:1 bewaard via een aparte stichting, gescheiden van Coinmerce B.V. — zodat bedrijfs- en klanttegoeden gescheiden blijven.',
        img: ICON.coins,
      },
    ],
    why_cta: 'Start veilig via Trust Your Coin',
    how_badge: 'Zo werkt het',
    how_title: 'Van review naar Custody-account in 3 stappen',
    how_subtitle: 'Wij maken de keuze makkelijk: begin met Custody. Yield blijft beschikbaar als je later meer wilt.',
    how_cards: [
      {
        title: '1. Start via Trust Your Coin',
        subtitle: 'Gebruik de partnerlink zodat je via de aanbevolen route binnenkomt.',
        img: ICON.account,
      },
      {
        title: '2. Kies Custody (aanbevolen)',
        subtitle:
          'Custody is het account waarop de TYC-scores en review gebaseerd zijn. Yield zie je als duidelijk alternatief.',
        img: ICON.verify,
      },
      {
        title: '3. Stort en bewaar veilig',
        subtitle: 'Stort via iDEAL en bewaar je crypto onder toezicht, met gescheiden bewaring.',
        img: ICON.buy,
      },
    ],
    popular_title: 'Koop en bewaar populaire crypto',
    popular_subtitle: 'Bitcoin, Ethereum en 300+ munten — met Custody als veilige basis.',
    popular_desc: 'En 300+ meer cryptocurrencies',
    popular_cta: 'Begin met Custody',
    cta_title: 'Klaar om veilig te starten?',
    cta_subtitle:
      'Open je Coinmerce Custody-account via Trust Your Coin. Toezicht, Nederlandse support en gescheiden bewaring — zonder de Yield/Custody-twijfel.',
    cta_button: 'Start via Trust Your Coin',
    faq_title: 'Veelgestelde vragen',
    faqs: [
      {
        q: 'Waarom Custody in plaats van Yield?',
        a: 'Voor nieuwe klanten is dat vaak de grootste drempel. Trust Your Coin reviewt en scoort het Custody-account. Daarom starten we je daar: duidelijk, veilig bewaren, met Yield zichtbaar als later alternatief.',
      },
      {
        q: 'Heeft Coinmerce een MiCA-vergunning?',
        a: 'Ja. Coinmerce is een crypto-dienstverlener met AFM-toezicht onder MiCA (MiCAR).',
      },
      {
        q: 'Hoe worden mijn crypto’s bewaard?',
        a: 'Bewaring gebeurt 1:1 via een aparte stichting, gescheiden van Coinmerce B.V.',
      },
      {
        q: 'Is er Nederlandstalige support?',
        a: 'Ja, inclusief telefonische klantenservice in het Nederlands.',
      },
      {
        q: 'Waar vind ik de Trust Your Coin-beoordeling?',
        a: `Klantenservice A, gebruiksgemak A, veiligheid 7/10. Lees de volledige review op Trust Your Coin: ${REVIEW_URL}`,
      },
    ],
    footer:
      'Investeren brengt risico’s met zich mee. Cryptovaluta zijn volatiel; investeer alleen wat je bereid bent te verliezen. Deze pagina is tot stand gekomen i.s.m. Trust Your Coin en vormt geen beleggingsadvies.',
  },
  en: {
    slug: 'trust-your-coin',
    meta_title: 'Trust Your Coin × Coinmerce | Start safely with Custody',
    meta_description:
      'Start with Coinmerce via Trust Your Coin on a Custody account. AFM/MiCA licence, Dutch support and 1:1 segregated custody via a foundation.',
    nav_cta: 'Start via Trust Your Coin',
    hero_badge: 'Recommended by Trust Your Coin',
    hero_title: 'Buy crypto with supervision, clear costs and a safer default',
    hero_description:
      'Trust Your Coin readers choose Coinmerce for safety and transparency. Start with Custody: AFM/MiCA licence, Dutch-language support (including phone) and 1:1 custody via a separate foundation — segregated from Coinmerce B.V.',
    hero_cta: 'Open Custody account',
    hero_info_1_title: 'TYC scores',
    hero_info_1_sub: 'Support A · Usability A · Safety 7/10',
    hero_info_2_title: 'Custody first',
    hero_info_2_sub: 'Clear default: safe storage, Yield as an option',
    partner_title: 'Trust Your Coin × Coinmerce',
    partner_subtitle:
      'Independent review meets a Dutch regulated platform. We remove the Custody vs Yield confusion: Custody comes first.',
    partner_cta: 'Read the TYC review',
    why_title: 'Why Trust Your Coin recommends Coinmerce',
    why_subtitle: 'Built around supervision, costs and safety — what cautious investors look for.',
    why_cards: [
      {
        title: 'AFM licence under MiCA',
        subtitle:
          'Coinmerce is a crypto-asset service provider licensed under MiCAR and supervised by the AFM.',
        img: ICON.regulated,
      },
      {
        title: 'Dutch-language support, including phone',
        subtitle: 'Get help in Dutch when you need it — including telephone customer service.',
        img: ICON.start,
      },
      {
        title: '1:1 custody via a foundation',
        subtitle:
          'Your crypto is held 1:1 via a separate foundation, segregated from Coinmerce B.V.',
        img: ICON.coins,
      },
    ],
    why_cta: 'Start safely via Trust Your Coin',
    how_badge: 'How it works',
    how_title: 'From review to Custody account in 3 steps',
    how_subtitle: 'We make the choice easy: start with Custody. Yield stays available later.',
    how_cards: [
      {
        title: '1. Start via Trust Your Coin',
        subtitle: 'Use the partner link so you enter through the recommended route.',
        img: ICON.account,
      },
      {
        title: '2. Choose Custody (recommended)',
        subtitle:
          'Custody is the account TYC scores and reviews. Yield remains visible as an alternative.',
        img: ICON.verify,
      },
      {
        title: '3. Deposit and store safely',
        subtitle: 'Deposit via iDEAL and keep your crypto under supervision with segregated custody.',
        img: ICON.buy,
      },
    ],
    popular_title: 'Buy and hold popular crypto',
    popular_subtitle: 'Bitcoin, Ethereum and 300+ coins — with Custody as your safe base.',
    popular_desc: 'And 300+ more cryptocurrencies',
    popular_cta: 'Start with Custody',
    cta_title: 'Ready to start safely?',
    cta_subtitle:
      'Open your Coinmerce Custody account via Trust Your Coin. Supervision, Dutch support and segregated custody — without Custody/Yield confusion.',
    cta_button: 'Start via Trust Your Coin',
    faq_title: 'Frequently asked questions',
    faqs: [
      {
        q: 'Why Custody instead of Yield?',
        a: 'For new customers that is often the biggest hurdle. Trust Your Coin reviews and scores the Custody account. So we start you there: clear, safe storage, with Yield visible as a later alternative.',
      },
      {
        q: 'Does Coinmerce have a MiCA licence?',
        a: 'Yes. Coinmerce is a crypto-asset service provider supervised by the AFM under MiCA (MiCAR).',
      },
      {
        q: 'How is my crypto stored?',
        a: 'Assets are held 1:1 via a separate foundation, segregated from Coinmerce B.V.',
      },
      {
        q: 'Is Dutch-language support available?',
        a: 'Yes, including telephone customer service in Dutch.',
      },
      {
        q: 'Where can I find the Trust Your Coin review?',
        a: `Support A, usability A, safety 7/10. Read the full review on Trust Your Coin: ${REVIEW_URL}`,
      },
    ],
    footer:
      'Investing involves risks. Cryptocurrencies are volatile; only invest what you are willing to lose. This page was created with Trust Your Coin and is not investment advice.',
  },
  de: {
    slug: 'trust-your-coin',
    meta_title: 'Trust Your Coin × Coinmerce | Sicher starten mit Custody',
    meta_description:
      'Starte über Trust Your Coin bei Coinmerce mit einem Custody-Konto. AFM/MiCA-Lizenz, niederländischer Support und 1:1 verwahrte Assets über eine Stiftung.',
    nav_cta: 'Start über Trust Your Coin',
    hero_badge: 'Empfohlen von Trust Your Coin',
    hero_title: 'Krypto kaufen mit Aufsicht, klaren Kosten und sicherer Standardwahl',
    hero_description:
      'Trust Your Coin-Leser wählen Coinmerce für Sicherheit und Transparenz. Starte mit Custody: AFM/MiCA-Lizenz, niederländischsprachiger Support (auch telefonisch) und 1:1-Verwahrung über eine separate Stiftung — getrennt von Coinmerce B.V.',
    hero_cta: 'Custody-Konto öffnen',
    hero_info_1_title: 'TYC-Scores',
    hero_info_1_sub: 'Kundenservice A · Bedienung A · Sicherheit 7/10',
    hero_info_2_title: 'Custody zuerst',
    hero_info_2_sub: 'Klare Wahl: sicher verwahren, Yield als Option',
    partner_title: 'Trust Your Coin × Coinmerce',
    partner_subtitle:
      'Unabhängiges Review trifft auf eine regulierte niederländische Plattform. Wir lösen Custody vs Yield für dich: Custody steht vorn.',
    partner_cta: 'TYC-Review lesen',
    why_title: 'Warum Trust Your Coin Coinmerce empfiehlt',
    why_subtitle: 'Aufsicht, Kosten und Sicherheit — genau das, worauf vorsichtige Anleger achten.',
    why_cards: [
      {
        title: 'AFM-Lizenz unter MiCA',
        subtitle:
          'Coinmerce ist ein Krypto-Dienstleister mit MiCAR-Lizenz unter Aufsicht der AFM.',
        img: ICON.regulated,
      },
      {
        title: 'Niederländischsprachiger Support, auch telefonisch',
        subtitle: 'Hilfe auf Niederländisch — inklusive telefonischem Kundenservice.',
        img: ICON.start,
      },
      {
        title: '1:1-Verwahrung über eine Stiftung',
        subtitle:
          'Deine Krypto wird 1:1 über eine separate Stiftung verwahrt, getrennt von Coinmerce B.V.',
        img: ICON.coins,
      },
    ],
    why_cta: 'Sicher starten über Trust Your Coin',
    how_badge: 'So funktioniert’s',
    how_title: 'Vom Review zum Custody-Konto in 3 Schritten',
    how_subtitle: 'Wir machen die Wahl einfach: starte mit Custody. Yield bleibt später verfügbar.',
    how_cards: [
      {
        title: '1. Start über Trust Your Coin',
        subtitle: 'Nutze den Partnerlink für den empfohlenen Einstieg.',
        img: ICON.account,
      },
      {
        title: '2. Custody wählen (empfohlen)',
        subtitle:
          'Custody ist das Konto, das TYC bewertet. Yield bleibt als Alternative sichtbar.',
        img: ICON.verify,
      },
      {
        title: '3. Einzahlen und sicher verwahren',
        subtitle: 'Zahle per iDEAL ein und verwahre Krypto unter Aufsicht mit getrennter Verwahrung.',
        img: ICON.buy,
      },
    ],
    popular_title: 'Beliebte Krypto kaufen und halten',
    popular_subtitle: 'Bitcoin, Ethereum und 300+ Coins — mit Custody als sicherer Basis.',
    popular_desc: 'Und 300+ weitere Kryptowährungen',
    popular_cta: 'Mit Custody starten',
    cta_title: 'Bereit, sicher zu starten?',
    cta_subtitle:
      'Öffne dein Coinmerce Custody-Konto über Trust Your Coin. Aufsicht, Support und getrennte Verwahrung — ohne Custody/Yield-Verwirrung.',
    cta_button: 'Start über Trust Your Coin',
    faq_title: 'Häufige Fragen',
    faqs: [
      {
        q: 'Warum Custody statt Yield?',
        a: 'Für neue Kunden ist das oft die größte Hürde. Trust Your Coin bewertet das Custody-Konto. Deshalb starten wir dich dort: klar, sichere Verwahrung, Yield als spätere Option.',
      },
      {
        q: 'Hat Coinmerce eine MiCA-Lizenz?',
        a: 'Ja. Coinmerce ist ein Krypto-Dienstleister unter AFM-Aufsicht nach MiCA (MiCAR).',
      },
      {
        q: 'Wie werden meine Krypto verwahrt?',
        a: 'Die Verwahrung erfolgt 1:1 über eine separate Stiftung, getrennt von Coinmerce B.V.',
      },
      {
        q: 'Gibt es niederländischsprachigen Support?',
        a: 'Ja, inklusive telefonischem Kundenservice auf Niederländisch.',
      },
      {
        q: 'Wo finde ich das Trust Your Coin-Review?',
        a: `Kundenservice A, Bedienung A, Sicherheit 7/10. Zum vollständigen Review: ${REVIEW_URL}`,
      },
    ],
    footer:
      'Investieren birgt Risiken. Kryptowährungen sind volatil; investiere nur, was du bereit bist zu verlieren. Diese Seite entstand mit Trust Your Coin und ist keine Anlageberatung.',
  },
};

function buildContent(locale, tycLogoUploadId) {
  const c = COPY[locale];

  const hero = buildBlockRecord({
    item_type: { type: 'item_type', id: T.campaign_hero },
    hero_image_bg: 'bg-white-100',
    hero_image: null,
    hero_badge: feature({
      title: c.hero_badge,
      subtitle: '',
      img: tycLogoUploadId,
      imgAlt: 'Trust Your Coin',
    }),
    hero_title: c.hero_title,
    hero_description: c.hero_description,
    hero_description_link: null,
    hero_buttons: [btn(c.hero_cta)],
    hero_trustpilot_reviews: null,
    hero_info_blocks: [
      feature({ title: c.hero_info_1_title, subtitle: c.hero_info_1_sub }),
      feature({ title: c.hero_info_2_title, subtitle: c.hero_info_2_sub }),
    ],
  });

  const partnership = buildBlockRecord({
    item_type: { type: 'item_type', id: T.campaign_partnership },
    partners_logo: [
      clickableImage(tycLogoUploadId, TYC_SITE, 'Trust Your Coin'),
      clickableImage(COINMERCE_LOGO_UPLOAD_ID, 'https://coinmerce.io', 'Coinmerce'),
    ],
    partners_info: buildBlockRecord({
      item_type: { type: 'item_type', id: T.trust_bar_block },
      trust_bar_title: c.partner_title,
      trust_bar_subtitle: c.partner_subtitle,
      trust_bar_logos: [],
      trust_bar_link: btn(c.partner_cta, REVIEW_URL),
    }),
  });

  const why = buildBlockRecord({
    item_type: { type: 'item_type', id: T.campaign_why_section },
    title: c.why_title,
    subtitle: c.why_subtitle,
    cards: c.why_cards.map((card) =>
      feature({ title: card.title, subtitle: card.subtitle, img: card.img })
    ),
    why_cm_button: btn(c.why_cta),
  });

  const how = buildBlockRecord({
    item_type: { type: 'item_type', id: T.campaign_how_work },
    how_work_badge: feature({ title: c.how_badge }),
    how_work_title: c.how_title,
    how_work_subtitle: c.how_subtitle,
    how_work_cards: c.how_cards.map((card) =>
      feature({ title: card.title, subtitle: card.subtitle, img: card.img })
    ),
    blue_block: null,
  });

  const popular = buildBlockRecord({
    item_type: { type: 'item_type', id: T.campaign_popular_coin },
    title: c.popular_title,
    subtitle: c.popular_subtitle,
    shown_amount_of_coins: 5,
    description: c.popular_desc,
    popular_coin_button: btn(c.popular_cta),
  });

  const rectangle = buildBlockRecord({
    item_type: { type: 'item_type', id: T.campaign_rectangle_section },
    bg_color: 'bg-gray-5',
    title: c.cta_title,
    subtitle: c.cta_subtitle,
    button: [btn(c.cta_button)],
  });

  const accordion = buildBlockRecord({
    item_type: { type: 'item_type', id: T.campaign_accordion },
    subtitle: '',
    accordion: buildBlockRecord({
      item_type: { type: 'item_type', id: T.accordion },
      variant: '',
      title: c.faq_title,
      items: c.faqs.map((f) => faq(f.q, f.a)),
    }),
  });

  return [hero, partnership, why, how, popular, rectangle, accordion];
}

function buildNavbar(locale) {
  const c = COPY[locale];
  return buildBlockRecord({
    item_type: { type: 'item_type', id: T.campaign_navbar },
    is_language_switcher_shown: true,
    is_download_btn_shown: false,
    buttons: [btn(c.nav_cta)],
    logo: null,
    download_app_title: c.nav_cta,
    download_app_subtitle: '',
    qr_code_app_store: null,
  });
}

function buildFooter(locale) {
  return buildBlockRecord({
    item_type: { type: 'item_type', id: T.campaign_footer },
    disclaimer: COPY[locale].footer,
    first_line_links: [],
    second_line_items: [],
  });
}

async function main() {
  const token = process.env.DATOCMS_API_TOKEN;
  if (!token) {
    console.error('Missing DATOCMS_API_TOKEN');
    process.exit(1);
  }
  if (!existsSync(LOGO_PATH)) {
    console.error('Logo not found:', LOGO_PATH);
    process.exit(1);
  }

  const client = buildClient({ apiToken: token });

  // Reuse previous upload if present (from failed create attempt)
  let tycLogoId = process.env.TYC_LOGO_UPLOAD_ID || 'HqQyYXe0SCKnCwO48dlHWQ';
  try {
    await client.uploads.find(tycLogoId);
    console.log('Reusing Trust Your Coin logo upload:', tycLogoId);
  } catch {
    console.log('Uploading Trust Your Coin logo…');
    const upload = await client.uploads.createFromLocalFile({
      localPath: LOGO_PATH,
      filename: 'trust-your-coin-logo.png',
      skipCreationIfAlreadyExists: false,
    });
    tycLogoId = upload.id;
    console.log('  upload_id:', tycLogoId);
  }
  const locales = ['nl', 'en', 'de'];
  const payload = {
    item_type: { type: 'item_type', id: T.campaign_page },
    slug: {},
    meta_title: {},
    meta_description: {},
    content: {},
    navbar: {},
    footer: {},
  };

  for (const loc of locales) {
    payload.slug[loc] = COPY[loc].slug;
    payload.meta_title[loc] = COPY[loc].meta_title;
    payload.meta_description[loc] = COPY[loc].meta_description;
    payload.content[loc] = buildContent(loc, tycLogoId);
    payload.navbar[loc] = buildNavbar(loc);
    payload.footer[loc] = buildFooter(loc);
  }

  console.log('Creating campaign_page draft…');
  const item = await client.items.create(payload);
  console.log('Created:', item.id, 'status=', item.meta?.status);

  const report = {
    id: item.id,
    status: item.meta?.status,
    slug: item.slug,
    referral: REF_URL,
    review: REVIEW_URL,
    urls: {
      nl: `https://coinmerce.io/nl/campagn/${COPY.nl.slug}/`,
      en: `https://coinmerce.io/en/campaign/${COPY.en.slug}/`,
      de: `https://coinmerce.io/de/kampagne/${COPY.de.slug}/ (routing may need check)`,
    },
    notes: [
      'Draft only — not published.',
      'Custody recommended as default; Yield mentioned as alternative.',
      'No exclusive discount invented — CTA uses partner referral link.',
      'Rens asked about DE/IT: DE content included; IT not a site locale.',
    ],
  };

  const out = resolve(ROOT, 'output/publish-trust-your-coin-campaign.json');
  writeFileSync(out, JSON.stringify(report, null, 2), 'utf-8');
  console.log('Report:', out);
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
