// Shared constants. Imported by the service worker and by the extension pages.
//
// LOGIN_PAGE: where the user signs in. RENEW: the page that gives a store a new
// session, without asking anything, while the user is still signed in to the
// account behind it.

export const EPIC = {
  STORE: 'https://store.epicgames.com',
  FREE_GAMES_PAGE: 'https://store.epicgames.com/free-games?lang=en-US',
  LOGIN_PAGE: 'https://store.epicgames.com/login?lang=en-US&state=%2Ffree-games%3Flang%3Den-US', // ends at the free games
  PROMO_FEED: 'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions',
  LOCALE: 'en-US',
};

export const FAB = {
  ORIGIN: 'https://www.fab.com',
  HOME: 'https://www.fab.com/',
  LOGIN_PAGE: 'https://www.fab.com/social/login/epic/?next=/',
  LIMITED_FREE_PAGE: 'https://www.fab.com/limited-time-free',
  LIBRARY_PAGE: 'https://www.fab.com/library',
  CSRF_COOKIE: 'fab_csrftoken',
  // Listings discounted to 0 (the limited-time free ones) cannot be added
  // with "Add to My Library"; fab.com sells them for 0 through Epic's checkout,
  // served under this path. Values from the site's own config (2026-12-18);
  // the namespace is re-read from the page when possible.
  CHECKOUT_URL: 'https://www.fab.com/payment/web/purchase',
  OFFER_NAMESPACE: '89efe5924d3d467c839449ab6ab52e7f',
  MERCHANT_GROUP: 'UE_MKT',
  MAX_CHECKOUTS_PER_RUN: 10,
  // Going through every free listing takes days, as nearly all of them are 3D
  // models and materials. The other types are few, so they come first.
  SMALL_TYPES: ['tool-and-plugin', 'game-template', 'game-system', 'tutorials-examples', 'animation', 'vfx', 'ui', 'audio', 'sprites-and-flipbooks', 'brush', 'hdri'],
};

export const STEAM = {
  STORE: 'https://store.steampowered.com',
  HOME: 'https://store.steampowered.com/',
  SMALL_PAGE: 'https://store.steampowered.com/about/', // says who is signed in, like every page
  LOGIN_PAGE: 'https://store.steampowered.com/login/',
  RENEW: 'https://login.steampowered.com/jwt/refresh?redir=https%3A%2F%2Fstore.steampowered.com%2F',
  // Steam lets an account add about 30 free licenses per 1.5 hours; the
  // extension keeps below that so manual activations still work.
  ACTIVATION_LIMIT: 25,
  ACTIVATION_WINDOW_MS: 90 * 60e3,
  RATE_COOLDOWN_MS: 60 * 60e3, // "You got rate limited, try again in an hour."
  MAX_DETAILS_PER_RUN: 80, // /api/appdetails allows ~200 requests per 5 minutes
  SEARCH_PAGE_SIZE: 100,
};

export const GOG = {
  ORIGIN: 'https://www.gog.com',
  HOME: 'https://www.gog.com/en/',
  LOGIN_PAGE: 'https://www.gog.com/en/#openlogin',
  RENEW: 'https://login.gog.com/auth?client_id=46755278331571209&response_type=code&redirect_uri=https%3A%2F%2Fwww.gog.com%2Fon_login_success%3FreturnTo%3D%2Fen%2F',
  CATALOG: 'https://catalog.gog.com/v1/catalog',
  TOKEN: 'https://api.gog.com/user/accessToken.json',
  CHECKOUT: 'https://api.gog.com/v1/checkout',
  ORDER_SIZE: 10, // GOG confirms every order by mail, so free games are ordered together
  PAGE_SIZE: 100,
  MAX_PAGES: 20,
  CATALOG_CACHE_MS: 24 * 3600e3,
};

export const INDIEGALA = {
  ORIGIN: 'https://freebies.indiegala.com',
  HOME: 'https://freebies.indiegala.com/',
  LOGIN_PAGE: 'https://www.indiegala.com/login',
  CSRF_COOKIE: 'csrftoken',
};

export const PRIME = {
  HOME: 'https://luna.amazon.com/claims/home',
  CLAIMS: '/claims/home',
  // Amazon sends some countries to a Luna address of their own.
  HOSTS: ['com', 'ca', 'co.uk', 'com.be', 'com.br', 'de', 'es', 'fr', 'it', 'nl', 'pl', 'se'].map((end) => `luna.amazon.${end}`),
};

export const ITCH = {
  HOME: 'https://itch.io/games/on-sale',
  LOGIN_PAGE: 'https://itch.io/login',
  // The lists of sales: games, and with a setting everything else.
  GAMES: ['games'],
  OTHERS: ['game-assets', 'tools', 'comics', 'books', 'soundtracks', 'physical-games', 'game-mods', 'misc'],
  PAGES_PER_RUN: 40, // of 36 items
  RESCAN_MS: 20 * 3600e3,
};

export const HUMBLE = {
  HOME: 'https://www.humblebundle.com/store',
  LOOK_EVERY_MS: 20 * 3600e3,
};

// Where the extension's tabs are.
export const STORE_HOSTS = ['epicgames.com', 'fab.com', 'steampowered.com', 'gog.com', 'indiegala.com', ...PRIME.HOSTS, 'itch.io', 'humblebundle.com'];

export const PLATFORMS = ['epic', 'fab', 'steam', 'gog', 'indiegala', 'prime', 'itch', 'humble'];
export const PLATFORM_NAMES = {
  epic: 'Epic Games',
  fab: 'Fab',
  steam: 'Steam',
  gog: 'GOG',
  indiegala: 'IndieGala',
  prime: 'Prime Gaming',
  itch: 'itch.io',
  humble: 'Humble Bundle',
};

// The stores that a consent given before version 1.6 is about.
export const FIRST_PLATFORMS = ['epic', 'fab', 'steam'];

// Where the popup's cover pictures may come from: the domain (or the one host)
// each store keeps its own pictures on. The manifest's content security policy
// allows no other.
export const PICTURE_DOMAINS = {
  epic: 'epicgames.com',
  fab: 'fab.com',
  steam: 'steamstatic.com',
  gog: 'gog-statics.com',
  indiegala: 'indiegalacdn.com',
  prime: 'media-amazon.com',
  itch: 'itch.zone',
  humble: 'hb-prd.imgix.net',
};

// What to claim: only what is free through a time-limited 100% discount
// (giveaways), or every free item (giveaways included).
export const CLAIM_MODES = ['discounted', 'all'];

// The tabs that the extension works in: all of them in one tab group, or each on
// its own.
export const TAB_MODES = ['group', 'single'];

// Outcome of a single claim attempt.
export const ST = {
  CLAIMED: 'claimed',          // added to the library by this extension
  OWNED: 'owned',              // already in the library
  UNAVAILABLE: 'unavailable',  // region locked / not purchasable right now
  REQUIRES_BASE: 'requires_base',
  NOT_FREE: 'not_free',        // checkout total was not zero -> never ordered
  FAILED: 'failed',
  NEEDS_USER: 'needs_user',    // captcha / EULA / PIN was not completed in time
};

// How long to wait before trying an item again, per status (ms). null = never.
export const RETRY_AFTER = {
  [ST.CLAIMED]: null,
  [ST.OWNED]: null,
  [ST.UNAVAILABLE]: 14 * 24 * 3600e3,
  [ST.REQUIRES_BASE]: 7 * 24 * 3600e3,
  [ST.NOT_FREE]: 3 * 24 * 3600e3,
  [ST.FAILED]: 6 * 3600e3,
  [ST.NEEDS_USER]: 0,
};

export const FAILED_BACKOFF_AFTER = 4;                 // attempts before the long back-off
export const FAILED_LONG_BACKOFF = 7 * 24 * 3600e3;

export const DEFAULT_SETTINGS = {
  enabled: true,
  intervalHours: 4,
  background: false,        // no tabs where a store can do without, and none in front
  tabs: 'group',            // see TAB_MODES
  showWorkerTabs: false,
  notifyOnClaim: true,
  notifyOnAttention: true,
  runOnStartup: true,       // start all platforms when the browser (or its first window) opens
  language: 'auto',         // 'auto' = browser language, else a code from i18n.js LANGUAGES
  claimMode: 'all',         // 'discounted' = only giveaways, 'all' = every free item
  epic: {
    enabled: true,
    freeAddons: true,       // 'all' mode: free DLC / add-ons too
    demos: false,           // 'all' mode: demos too
    maxClaimsPerRun: 15,    // cap for the catalog items (giveaways are never capped)
    minDelaySec: 8,
    maxDelaySec: 20,
    autoAcceptAgreements: false,
    country: '',            // '' = detect from the browser language
    catalogCacheHours: 24,
  },
  fab: {
    enabled: true,
    channel: '',            // '' = every channel, otherwise e.g. 'unreal-engine'
    preferProfessional: true,
    maxClaimsPerRun: 1000,
    maxPagesPerRun: 150,
    delayMs: 1500,
    rescanDays: 14,
  },
  steam: {
    enabled: true,
    maxClaimsPerRun: 20,    // free licenses per run (Steam allows ~30 per 1.5 h)
    maxPagesPerRun: 10,     // 'all' mode: search pages (100 games each) per run
    rescanDays: 14,
  },
  gog: {
    enabled: true,
    giveaways: true,        // taking one means agreeing to GOG's marketing mails
    demos: false,           // 'all' mode: demos too
    maxClaimsPerRun: 20,    // 'all' mode: free games per run
  },
  indiegala: {
    enabled: true,
  },
  prime: {
    enabled: true,
  },
  itch: {
    enabled: true,
    others: false,          // assets, tools, comics, books ... too
    maxClaimsPerRun: 20,
  },
  humble: {
    enabled: false,         // the site does not allow automatic tools
  },
};

// Settings that the claim mode replaced (removed when settings are saved).
export const LEGACY_SETTING_KEYS = { epic: ['weekly', 'freeGames'], fab: ['limitedTime', 'allFree'] };

export const FAB_CHANNELS = [
  { value: '', labelKey: 'opt.fabChannelAll' },
  { value: 'unreal-engine', label: 'Unreal Engine' },
  { value: 'uefn', label: 'UEFN (Fortnite)' },
  { value: 'unity', label: 'Unity' },
  { value: 'blender', label: 'Blender' },
];

export const ALARMS = {
  PERIODIC: 'periodic',
  KICKOFF: 'kickoff',
  PROMO: 'promo',
};

export const RUN_STALE_MS = 15 * 60e3;
export const LOG_LIMIT = 300;
