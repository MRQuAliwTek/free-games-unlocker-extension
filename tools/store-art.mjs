// Drawings and page layouts of the store pictures (see make-screenshots.mjs).
const YELLOW = '#ffd23f';
const PINK = '#ff6f91';
const BLUE = '#4fbfff';
const VIOLET = '#b794ff';
const GREEN = '#56d68c';
const ORANGE = '#ff9f52';
const ORCHID = '#f08fe0';
const INK = '#15161d';

const LOCKPAD = `<path d="M43 46v-5a21 21 0 0 1 42 0v29" fill="none" stroke="${INK}" stroke-width="11.5" stroke-linecap="round"/><rect x="19" y="57" width="90" height="50" rx="22" fill="${INK}"/><path fill="#fff" d="M42.9 69.5h4.2a2.4 2.4 0 0 1 2.4 2.4v5.6h5.6a2.4 2.4 0 0 1 2.4 2.4v4.2a2.4 2.4 0 0 1-2.4 2.4h-5.6v5.6a2.4 2.4 0 0 1-2.4 2.4h-4.2a2.4 2.4 0 0 1-2.4-2.4v-5.6h-5.6a2.4 2.4 0 0 1-2.4-2.4v-4.2a2.4 2.4 0 0 1 2.4-2.4h5.6v-5.6a2.4 2.4 0 0 1 2.4-2.4z"/><circle cx="91" cy="76" r="6" fill="${PINK}"/><circle cx="76.5" cy="88" r="6" fill="${BLUE}"/>`;
const lockpad = (css) => `<svg class="art" viewBox="12 10 104 104" style="${css}">${LOCKPAD}</svg>`;

// The parts of the game pad, huge and nearly the colour of the ground.
const CIRCLES = '<circle cx="590" cy="70" r="118"/><circle cx="1240" cy="470" r="150"/>';
const PLUS = '<path d="M214 392h104a30 30 0 0 1 30 30v104h104a30 30 0 0 1 30 30v104a30 30 0 0 1-30 30H348v104a30 30 0 0 1-30 30H214a30 30 0 0 1-30-30V690H80a30 30 0 0 1-30-30V556a30 30 0 0 1 30-30h104V422a30 30 0 0 1 30-30z"/>';
const pattern = (shapes) => `<svg class="ground" viewBox="0 0 1280 800" preserveAspectRatio="xMidYMid slice"><g fill="${INK}" fill-opacity=".055">${shapes}</g></svg>`;

const coverCard = (name, css, chip = '') => `<div class="cover" style="${css}"><img src="/cover/${name}.svg" alt="" />${chip}</div>`;
const chip = (letter, color) => `<b style="background:${color}">${letter}</b>`;

const receipt = (total, good, css) => `<svg class="art" viewBox="0 0 230 280" style="${css}">
  <path fill="#fff" d="M0 12A12 12 0 0 1 12 0h206a12 12 0 0 1 12 12v262l-19-16-19 16-19-16-19 16-19-16-20 16-19-16-19 16-19-16-19 16-19-16-19 16z"/>
  <g fill="#dcdce2"><rect x="26" y="30" width="98" height="13" rx="6.5"/><rect x="26" y="60" width="126" height="10" rx="5"/><rect x="26" y="82" width="106" height="10" rx="5"/><rect x="178" y="60" width="26" height="10" rx="5"/><rect x="178" y="82" width="26" height="10" rx="5"/></g>
  <path stroke="#c6c7d0" stroke-width="3" stroke-dasharray="7 7" d="M26 114h178"/>
  <text x="26" y="178" font-size="56" font-weight="700" letter-spacing="-2" fill="${INK}">${total}</text>
  ${good ? '' : `<path stroke="${PINK}" stroke-width="9" stroke-linecap="round" d="M20 168 142 150"/>`}
  <circle cx="184" cy="216" r="27" fill="${good ? INK : PINK}"/>
  <path fill="none" stroke="${good ? '#fff' : INK}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" d="${good ? 'm172 217 9 9 16-18' : 'm175 207 18 18m0-18-18 18'}"/>
</svg>`;

const tile = (drawing, ground, css) => `<svg class="art" viewBox="0 0 160 160" style="${css}"><rect width="160" height="160" rx="42" fill="${ground}"/>${drawing}</svg>`;
const WINDOW = `<rect x="30" y="40" width="100" height="80" rx="14" fill="#fff"/><path fill="${PINK}" d="M30 62h100v-8a14 14 0 0 0-14-14H44a14 14 0 0 0-14 14z"/><circle cx="43" cy="51" r="4" fill="${INK}"/><circle cx="56" cy="51" r="4" fill="${INK}"/><path fill="${INK}" d="M69 78v26c0 3 3 4 5 3l21-13c2-1 2-5 0-6L74 75c-2-1-5 0-5 3z"/>`;
const CLOCK = `<circle cx="80" cy="80" r="46" fill="${INK}"/><path fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" d="M80 52v28l19 13"/>`;
const GIFT = `<rect x="38" y="74" width="84" height="50" rx="9" fill="#fff"/><path fill="#d9dbe6" d="M80 74h33a9 9 0 0 1 9 9v32a9 9 0 0 1-9 9H80z"/><rect x="30" y="56" width="100" height="24" rx="8" fill="${YELLOW}"/><path fill="${PINK}" d="M71 56h18v68H71z"/><path fill="none" stroke="${PINK}" stroke-width="9" stroke-linejoin="round" d="M80 55c-6-22-34-24-32-9 1 8 18 10 32 9zM80 55c6-22 34-24 32-9-1 8-18 10-32 9z"/>`;
const BELL = `<path fill="${INK}" d="M80 22c-27 0-42 20-42 45v23c0 7-3 12-9 19-6 8-2 17 8 17h86c10 0 14-9 8-17-6-7-9-12-9-19V67c0-25-15-45-42-45z"/><path fill="${INK}" d="M62 132a18 18 0 0 0 36 0z"/><path fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="7" stroke-linecap="round" d="M56 88V68c0-12 5-20 13-24"/><circle cx="117" cy="38" r="27" fill="${PINK}"/><path fill="none" stroke="${INK}" stroke-width="8.5" stroke-linecap="round" d="M117 25v15M117 51v.1"/>`;

// What stands under the text of each picture.
export const SCENE_ART = [
  {
    ground: YELLOW,
    props:
      coverCard('orbit', 'left:18px;top:660px;width:188px;transform:rotate(-6deg)', chip('G', VIOLET)) +
      coverCard('glasshollow', 'left:180px;top:672px;width:188px;transform:rotate(2deg)', chip('I', GREEN)) +
      coverCard('sandsail', 'left:338px;top:664px;width:188px;transform:rotate(-2deg)', chip('P', ORANGE)) +
      coverCard('kettle', 'left:498px;top:660px;width:188px;transform:rotate(5deg)', chip('i', ORCHID)) +
      coverCard('tidewick', 'left:28px;top:496px;width:236px;transform:rotate(-6deg)', chip('E', YELLOW)) +
      coverCard('quillbrook', 'left:236px;top:508px;width:236px;transform:rotate(-1deg)', chip('F', PINK)) +
      coverCard('paperlight', 'left:440px;top:494px;width:236px;transform:rotate(5deg)', chip('S', BLUE)),
  },
  {
    ground: BLUE,
    props:
      tile(WINDOW, INK, 'left:64px;top:540px;width:176px;transform:rotate(-7deg)') +
      tile(CLOCK, YELLOW, 'left:226px;top:572px;width:176px;transform:rotate(4deg)') +
      tile(GIFT, INK, 'left:392px;top:534px;width:176px;transform:rotate(-3deg)'),
  },
  { ground: INK, props: '' },
  {
    ground: PINK,
    props: receipt('9.99', false, 'left:336px;top:524px;width:266px;transform:rotate(8deg)') + receipt('0.00', true, 'left:50px;top:500px;width:272px;transform:rotate(-6deg)'),
  },
  {
    ground: YELLOW,
    props: `<svg class="art" viewBox="0 0 170 160" style="left:120px;top:484px;width:350px;transform:rotate(-10deg)">${BELL}</svg>`,
  },
];

const FONT = `font-family: "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif;`;
const BASE = `
  * { box-sizing: border-box; margin: 0; }
  body { overflow: hidden; position: relative; color: ${INK}; ${FONT} }
  h1 { font-weight: 700; letter-spacing: -.03em; line-height: 1.02; }
  :lang(ja) h1, :lang(ko) h1, :lang(zh) h1 { letter-spacing: 0; line-height: 1.14; }
  :lang(ko) { word-break: keep-all; }
  :lang(ja) { word-break: auto-phrase; }
  .ground { position: absolute; inset: 0; width: 100%; height: 100%; }
  .art { position: absolute; display: block; height: auto; filter: drop-shadow(0 14px 22px rgb(21 22 29 / .2)); }
  .art text { ${FONT} }
  .cover { position: absolute; }
  .cover img { display: block; width: 100%; border-radius: 9% / 16%; box-shadow: 0 18px 40px rgb(21 22 29 / .32); }
  .cover b { position: absolute; left: 14px; top: 14px; width: 46px; height: 46px; border-radius: 15px; display: grid; place-items: center; font-size: 25px; box-shadow: 0 4px 12px rgb(21 22 29 / .3); }`;

const page = (locale, width, height, css, body) => `<!doctype html>
<html lang="${locale}"><head><meta charset="utf-8" /><style>${BASE}
  body { width: ${width}px; height: ${height}px; }${css}
</style></head><body>${body}</body></html>`;

// A picture of the popup or the settings page in a browser window, with the
// headline and the sentence next to it.
export function scenePage({ locale, n, kind, scale, title, text, src }) {
  const { ground, props } = SCENE_ART[n];
  const dark = ground === INK;
  return page(
    locale,
    1280,
    800,
    `
  body { background: ${ground}; color: ${dark ? '#fff' : INK}; --scale: ${scale}; }
  h1 { white-space: pre-line; text-wrap: balance; }
  p { font-size: 27px; line-height: 1.36; text-wrap: pretty; }
  .window { position: absolute; padding: 0 12px; border-radius: 34px 34px 0 0; background: ${dark ? '#343847' : INK}; box-shadow: 0 30px 80px rgb(21 22 29 / .38); }
  .window header { height: 46px; display: flex; align-items: center; gap: 10px; padding: 0 14px; }
  .window i { width: 14px; height: 14px; border-radius: 50%; }
  .view { overflow: hidden; background: #fff; border-radius: 22px 22px 0 0; }
  iframe { display: block; border: 0; transform-origin: 0 0; }
  .popup .text { position: absolute; left: 60px; top: 62px; width: calc(1280px - 60px - 28px - 380px * var(--scale) - 24px - 52px); display: grid; grid-template-columns: minmax(0, 1fr); gap: 24px; }
  .popup h1 { font-size: 94px; margin-left: -4px; }
  .popup .window { right: 52px; top: 46px; width: calc(380px * var(--scale) + 24px); }
  .popup .view { height: 708px; }
  .popup iframe { width: 380px; height: calc(708px / var(--scale)); transform: scale(var(--scale)); }
  .options .text { position: absolute; left: 64px; right: 64px; top: 44px; display: grid; gap: 10px; }
  .options h1 { font-size: 66px; }
  .options p { color: rgb(255 255 255 / .8); }
  .options .window { left: 64px; top: 206px; width: 1152px; }
  .options .view { height: 548px; }
  .options iframe { width: calc(1128px / var(--scale)); height: calc(548px / var(--scale)); transform: scale(var(--scale)); }`,
    `${dark ? '' : pattern(PLUS + CIRCLES)}<main class="${kind}">
  ${props}
  <div class="text"><h1>${title}</h1><p>${text}</p></div>
  <div class="window"><header><i style="background:${PINK}"></i><i style="background:${YELLOW}"></i><i style="background:${BLUE}"></i></header><div class="view"><iframe src="${src}"></iframe></div></div>
</main>`,
  );
}

// Pictures without a page in them: the two promo tiles of both stores. The
// large one is also the banner of the README.
export const PROMOS = {
  'promo-small-440x280': {
    width: 440,
    height: 280,
    html: () =>
      page(
        'en',
        440,
        280,
        `
  body { background: ${YELLOW}; }
  h1 { position: absolute; left: 24px; bottom: 24px; font-size: 45px; line-height: .96; }`,
        coverCard('lampmoth', 'left:262px;top:-24px;width:182px;transform:rotate(-8deg)') +
          coverCard('tidewick', 'left:308px;top:78px;width:182px;transform:rotate(7deg)') +
          coverCard('orbit', 'left:276px;top:186px;width:182px;transform:rotate(-5deg)') +
          lockpad('left:14px;top:10px;width:128px;transform:rotate(-8deg);filter:none') +
          '<h1>Free Games<br />Unlocker</h1>',
      ),
  },
  'promo-large-1400x560': {
    width: 1400,
    height: 560,
    html: () =>
      page(
        'en',
        1400,
        560,
        `
  body { background: ${YELLOW}; }
  h1 { position: absolute; left: 66px; top: 200px; font-size: 108px; line-height: .93; }
  p { position: absolute; left: 72px; top: 422px; font-size: 27px; line-height: 1.32; }`,
        pattern(CIRCLES) +
          coverCard('lampmoth', 'left:1108px;top:-58px;width:330px;transform:rotate(7deg)') +
          coverCard('tidewick', 'left:764px;top:-34px;width:350px;transform:rotate(-7deg)') +
          coverCard('paperlight', 'left:716px;top:366px;width:340px;transform:rotate(5deg)') +
          coverCard('rainmantle', 'left:1120px;top:330px;width:330px;transform:rotate(-8deg)') +
          coverCard('quillbrook', 'left:850px;top:158px;width:360px;transform:rotate(-2deg)') +
          lockpad('left:52px;top:18px;width:174px;transform:rotate(-8deg);filter:none') +
          '<h1>Free Games<br />Unlocker</h1><p>Adds the free games of Epic, Fab, Steam,<br />GOG, IndieGala, Prime Gaming and itch.io<br />to your library.</p>',
      ),
  },
};
