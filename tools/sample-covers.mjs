// Cover art for the invented games on the store pictures (see
// make-screenshots.mjs). Drawn for this project, 320 x 180 each.

const range = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
// The same "random" numbers on every run.
const random = (seed) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const stars = (seed, n, height, fill = '#fff') => {
  const r = random(seed);
  return range(n, () => `<circle cx="${(r() * 320).toFixed(1)}" cy="${(r() * height).toFixed(1)}" r="${(0.5 + r() * 1.1).toFixed(2)}" fill="${fill}" opacity="${(0.35 + r() * 0.65).toFixed(2)}"/>`);
};
const fade = (id, from, to, attrs = 'x2="0" y2="1"') => `<linearGradient id="${id}" ${attrs}><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`;
const cover = (defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><defs>${defs}</defs>${body}</svg>`;

export const COVERS = {
  // A lighthouse at dusk.
  tidewick: cover(
    fade('sky', '#ff8f6b', '#ffd59a') + fade('sea', '#1f8a93', '#0c3f55') + fade('beam', '#fff6cf', '#fff6cf00', 'x1="1" x2="0"') + fade('tower', '#fffaf0', '#e9c7b4', 'x2="1"'),
    `<rect width="320" height="180" fill="url(#sky)"/>
    <circle cx="92" cy="104" r="34" fill="#fff1c4"/>
    <path fill="#ef8a78" d="M0 96c30-14 52-6 74-16s46-12 70 2 60 4 86 14v26H0z"/>
    <path fill="#fff" opacity=".55" d="M18 42h52a8 8 0 0 0 0-14 14 14 0 0 0-26-4 11 11 0 0 0-19 6 7 7 0 0 0-7 12zM120 26h34a6 6 0 0 0 0-10 10 10 0 0 0-18-2 8 8 0 0 0-13 5 5 5 0 0 0-3 7z"/>
    <rect y="112" width="320" height="68" fill="url(#sea)"/>
    <path fill="#fff1c4" opacity=".7" d="M66 116h52v3H66zM74 124h36v3H74zM82 133h22v3H82z"/>
    <path fill="#7ec9c1" opacity=".5" d="M0 140c20-6 34 6 54 0s34 6 54 0 34 6 54 0v6c-20 6-34-6-54 0s-34-6-54 0-34-6-54 0zM30 160c18-5 30 5 48 0s30 5 48 0v5c-18 5-30-5-48 0s-30-5-48 0z"/>
    <path fill="url(#beam)" d="M232 44 40 14v52z"/>
    <path fill="#14404f" d="M176 180c2-26 14-42 34-50 24-10 70-12 110-6v56z"/>
    <path fill="#1d5a66" d="M210 130c24-10 70-12 110-6v12c-36-8-74-6-104 4z"/>
    <path fill="url(#tower)" d="M218 56h30l8 76h-46z"/>
    <path fill="#d8493f" d="M216.5 74h33l1.8 17h-36.6zM213 108h40l1.8 17h-43.6z"/>
    <path fill="#14404f" d="M213 52h40v6h-40z"/>
    <rect x="221" y="34" width="24" height="18" fill="#ffe27a"/><path fill="#14404f" d="M221 34h3v18h-3zM231.5 34h3v18h-3zM242 34h3v18h-3zM217 34c4-10 10-14 16-15 6 1 12 5 16 15z"/>
    <path fill="#fff" d="M268 118h26v-16l-13-10-13 10z"/><path fill="#d8493f" d="m264 104 17-14 17 14-3 4-14-11-14 11z"/><rect x="277" y="106" width="8" height="12" fill="#14404f"/>
    <path fill="#6b3a35" d="M128 138h34l-6 11h-22z"/><path fill="#fff6e6" d="M146 104v31h-18c10-8 16-18 18-31zM149 110c8 6 11 14 12 25h-12z"/>`,
  ),

  // A moth at a street lamp.
  lampmoth: cover(
    fade('sky', '#1b1748', '#4b2f7a') + `<radialGradient id="glow"><stop stop-color="#ffe9a3"/><stop offset=".35" stop-color="#ffc65c" stop-opacity=".55"/><stop offset="1" stop-color="#ffc65c" stop-opacity="0"/></radialGradient>` + fade('wing', '#fff4d6', '#e8b7c9'),
    `<rect width="320" height="180" fill="url(#sky)"/>${stars(7, 60, 90)}
    <circle cx="48" cy="38" r="15" fill="#f5e9ff"/><circle cx="55" cy="34" r="13" fill="#2b2160"/>
    <path fill="#2c1f5c" d="M0 180V84h26V70l16-14 16 14v26h20V62h34v30h16v88zM320 180V72h-24l-14-20-14 20v20h-22V78h-30v102z"/>
    <path fill="#1a1240" d="M0 180v-60h34v-16h30v24h30v52zM320 180v-68h-36V98h-26v34h-24v48z"/>
    <path fill="#ffcf6b" d="M36 78h8v11h-8zM88 74h7v10h-7zM100 74h7v10h-7zM12 132h9v12h-9zM42 116h9v12h-9zM274 84h8v11h-8zM298 90h8v11h-8zM268 108h8v12h-8zM298 126h9v12h-9zM224 92h7v10h-7z"/>
    <path fill="#0f0a2b" d="M0 180c60-16 110-20 160-20s104 6 160 20z"/>
    <circle cx="160" cy="66" r="96" fill="url(#glow)"/>
    <path fill="#0f0a2b" d="M157 84h6v84h-6zM150 164h20v6h-20zM144 44h32l-7 34h-18z"/><path fill="#fff0b8" d="M149 48h22l-5 26h-12z"/><path fill="#0f0a2b" d="M140 40c6-8 12-12 20-13 8 1 14 5 20 13v4h-40zM158 20h4v8h-4z"/>
    <g transform="translate(212 58) rotate(14)"><path fill="url(#wing)" d="M-3 0C-14-26-44-28-46-10c-1 12 18 18 42 14-20 4-26 16-18 22 8 5 18-8 20-22zM3 0C14-26 44-28 46-10c1 12-18 18-42 14 20 4 26 16 18 22-8 5-18-8-20-22z"/><path fill="#b0568a" d="M-34-12a5 5 0 1 0 .1 0zM34-12a5 5 0 1 0 .1 0zM-17 15a3 3 0 1 0 .1 0zM17 15a3 3 0 1 0 .1 0z"/><path fill="#3a1f55" d="M-4-6c0-6 8-6 8 0l-1.5 24c-1 4-4 4-5 0z"/><path fill="none" stroke="#3a1f55" stroke-width="1.6" stroke-linecap="round" d="M-2-10c-2-7-6-10-11-11M2-10c2-7 6-10 11-11"/></g>
    <path fill="#fff4d6" opacity=".9" d="M108 50l6 3-6 3-2 6-2-6-6-3 6-3 2-6zM128 104l4 2-4 2-1.5 4-1.5-4-4-2 4-2 1.5-4z"/>`,
  ),

  // A row of cottages at a brook.
  quillbrook: cover(
    fade('sky', '#8fd8ff', '#e6f7e4') + fade('hill', '#8ccf62', '#5fae55') + fade('water', '#6fd0ef', '#3a97cf'),
    `<rect width="320" height="180" fill="url(#sky)"/>
    <circle cx="268" cy="34" r="17" fill="#fff3b0"/>
    <path fill="#fff" opacity=".9" d="M30 46h54a9 9 0 0 0 1-17 16 16 0 0 0-30-5 12 12 0 0 0-20 7 8 8 0 0 0-5 15zM182 34h34a6 6 0 0 0 0-11 10 10 0 0 0-19-2 8 8 0 0 0-13 5 5 5 0 0 0-2 8z"/>
    <path fill="#b5e08c" d="M0 104c40-32 84-34 126-14s78-24 122-22 54 18 72 26v86H0z"/>
    <path fill="url(#hill)" d="M0 128c52-22 98-14 150-12s112-20 170-2v66H0z"/>
    ${[
      [34, 84, '#ff8a4c', '#e06a35', '#fff4dd', '#ead6b4'],
      [104, 74, '#e4567a', '#bd3d61', '#fdf0e2', '#e6cdbb'],
      [208, 78, '#5b7fe0', '#4362bd', '#fff6e4', '#e4d5bd'],
    ]
      .map(([x, y, roof, roof2, wall, wall2]) => `<g transform="translate(${x} ${y})"><path fill="${wall}" d="M4 26h30v36H4z"/><path fill="${wall2}" d="M34 26h30v36H34z"/><path fill="${wall}" d="m4 27 15-19 15 19z"/><path fill="${roof}" d="M19 2h33l18 26H37z"/><path fill="${roof2}" d="M19 2 0 27l5 3L19 11l15 19 4-3z"/><path fill="#6b4a3a" d="M13 42h12v20H13z"/><path fill="#ffe38a" d="M42 36h8v9h-8zM54 36h8v9h-8zM15 24h8v8h-8z"/><path fill="${roof2}" d="M46-6h8v14h-8z"/></g>`)
      .join('')}
    <path fill="url(#water)" d="M126 180c4-18 28-22 44-30s8-18 26-20 26 8 10 18-24 16-20 32z"/><path fill="#d6f3ff" opacity=".7" d="M150 166h22v2h-22zM170 150h16v2h-16zM184 138h12v2h-12zM146 174h16v2h-16z"/>
    <path fill="#8a5f3e" d="M150 140c10-12 34-12 46-2v7c-12-9-34-9-46 2zM154 132h3v12h-3zM172 127h3v10h-3zM190 130h3v11h-3zM150 130c12-10 32-10 46-1v3c-13-8-34-8-46 1z"/>
    <path fill="#3f8a48" d="M16 146a12 12 0 0 1 4-23 15 15 0 0 1 28 4 10 10 0 0 1-2 19zM282 140a13 13 0 0 1 3-25 16 16 0 0 1 30 5 11 11 0 0 1-2 20z"/><path fill="#57a657" d="M22 134a10 10 0 0 1 8-15 13 13 0 0 1 14 6c-10 0-16 3-22 9zM288 127a11 11 0 0 1 9-16 14 14 0 0 1 14 7c-10 0-17 3-23 9z"/>
    <path fill="#fff" d="M68 160h3v12h-3zM80 160h3v12h-3zM92 160h3v12h-3zM64 163h36v3H64zM236 156h3v12h-3zM248 156h3v12h-3zM260 156h3v12h-3zM232 159h36v3h-36z"/>`,
  ),

  // Rain on a cloak, drawn as sound.
  rainmantle: cover(
    fade('sky', '#20405e', '#5f93ac') + fade('cloak', '#ffcf4a', '#f29d2c'),
    `<rect width="320" height="180" fill="url(#sky)"/>
    <path fill="#2f5673" d="M0 118l42-40 30 24 44-52 50 56 34-30 40 34 30-22 50 40v52H0z"/><path fill="#264a66" d="M0 140l50-26 54 20 60-30 52 28 50-22 54 28v42H0z"/>
    <path fill="#183449" d="M0 158c60-10 110-10 160-6s110 4 160-4v32H0z"/>
    ${(() => {
      const r = random(23);
      return range(70, () => {
        const x = r() * 340;
        const y = r() * 165;
        const l = 9 + r() * 12;
        return `<path stroke="#d7f1ff" stroke-width="1.5" stroke-linecap="round" opacity="${(0.25 + r() * 0.5).toFixed(2)}" d="M${x.toFixed(1)} ${y.toFixed(1)}l${(-l * 0.32).toFixed(1)} ${l.toFixed(1)}"/>`;
      });
    })()}
    <path fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".92" d="M24 92v8M38 82v28M52 90v12M66 70v52M80 84v24M94 92v8M226 92v8M240 80v32M254 66v60M268 84v24M282 76v40M296 91v10"/>
    <path fill="url(#cloak)" d="M160 34c-20 2-28 18-27 34-14 22-22 56-22 92 18 8 80 8 98 0 0-36-8-70-22-92 1-16-7-32-27-34z"/>
    <path fill="#d77e1b" d="M160 34c20 2 28 18 27 34 14 22 22 56 22 92-8 4-22 6-36 6 6-40 2-76-13-100z"/>
    <path fill="#1b2b3b" d="M160 46c-12 1-17 11-16 22 2 8 8 13 16 13s14-5 16-13c1-11-4-21-16-22z"/><circle cx="154" cy="65" r="2.6" fill="#fff"/><circle cx="167" cy="65" r="2.6" fill="#fff"/>
    <path fill="#b9641a" d="M134 82c14 10 38 10 52 0l3 7c-16 11-42 11-58 0z"/>
    <path fill="#a9dcf2" opacity=".55" d="M112 166h96v2.5h-96zM132 172h56v2.5h-56z"/>`,
  ),

  // A folded paper train on a bridge.
  paperlight: cover(
    fade('sky', '#ffd9c7', '#fff3de') + fade('sun', '#ff9d7e', '#ff6f6f'),
    `<rect width="320" height="180" fill="url(#sky)"/>
    <circle cx="206" cy="74" r="42" fill="url(#sun)"/>
    <path fill="#f9b7a4" d="M0 116l58-58 36 34 40-50 52 60 40-36 40 38 54-30v106H0z"/><path fill="#fbd0bd" d="M58 58l36 34-22 24H40zM134 42l52 60-42 14-24-20z"/><path fill="#ef937f" d="M0 116l58-58-18 58zM94 92l40-50-14 54-20 20zM226 66l40 38-30 12z"/>
    <path fill="#c65b6b" d="M0 126h320v12H0z"/><path fill="#a8455a" d="M0 138h320v4H0z"/>
    <path fill="#b84f62" d="M20 142h14v38H20zM88 142h14v38H88zM156 142h14v38h-14zM224 142h14v38h-14zM292 142h14v38h-14z"/><path fill="none" stroke="#b84f62" stroke-width="6" d="M34 176c4-22 14-32 27-32s23 10 27 32M102 176c4-22 14-32 27-32s23 10 27 32M170 176c4-22 14-32 27-32s23 10 27 32M238 176c4-22 14-32 27-32s23 10 27 32"/>
    <g><path fill="#fff" d="M18 90h58v32H18zM82 90h58v32H82z"/><path fill="#e8dfe9" d="M18 108h58v14H18zM82 108h58v14H82z"/><path fill="#7b8fd6" d="M18 90l8-7h58l-8 7zM82 90l8-7h58l-8 7z"/><path fill="#4d5fae" d="M26 96h10v9H26zM42 96h10v9H42zM58 96h10v9H58zM90 96h10v9H90zM106 96h10v9h-10zM122 96h10v9h-10z"/>
    <path fill="#fff" d="M146 82h30v40h-30zM176 96h40l12 14v12h-52z"/><path fill="#e8dfe9" d="M176 108h52v14h-52zM146 108h30v14h-30z"/><path fill="#7b8fd6" d="M142 82l8-8h34l-8 8zM176 96l6-6h36l-2 6z"/><path fill="#4d5fae" d="M152 88h18v12h-18z"/><path fill="#ff6f6f" d="M194 76h14l-3 14h-8zM224 118h14l-6 8h-12z"/>
    <path fill="#3c3f66" d="M30 122a7 7 0 1 0 .1 0zM62 122a7 7 0 1 0 .1 0zM94 122a7 7 0 1 0 .1 0zM126 122a7 7 0 1 0 .1 0zM160 120a8 8 0 1 0 .1 0zM190 122a7 7 0 1 0 .1 0zM212 122a7 7 0 1 0 .1 0z" transform="translate(0 -5)"/></g>
    <path fill="#fff" opacity=".95" d="M200 66l-12-14 16 4 2-16 8 14 14-8-8 14 12 6zM166 44l-8-10 12 3 1-11 6 10 10-5-6 10 8 5zM134 26l-6-7 9 2 1-8 4 7 7-4-4 7 6 4z"/>
    <path fill="#fff" d="M264 38l22-10-8 18-5-6zM244 22l14-6-5 11-3-4z"/>`,
  ),

  // An orchard on a small planet.
  orbit: cover(
    fade('sky', '#0f1a4a', '#3b2a86') + fade('planet', '#ff9fb8', '#d6467f') + fade('ring', '#ffd98a', '#ff9f6b', 'x2="1"'),
    `<rect width="320" height="180" fill="url(#sky)"/>${stars(41, 90, 180)}
    <circle cx="266" cy="38" r="16" fill="#8fd3ff"/><path fill="#5aa7e6" d="M266 22a16 16 0 0 1 0 32c8-8 8-24 0-32z"/>
    <path fill="none" stroke="url(#ring)" stroke-width="9" stroke-linecap="round" d="M62 124c10-26 60-46 106-44s88 20 90 40"/>
    <circle cx="160" cy="112" r="56" fill="url(#planet)"/><path fill="#b93370" d="M160 56a56 56 0 0 1 0 112c30-16 36-86 0-112z" opacity=".55"/>
    <path fill="#ffc2d2" opacity=".6" d="M118 92a10 6 0 1 0 .1 0zM140 128a13 7 0 1 0 .1 0zM112 122a6 4 0 1 0 .1 0z"/>
    ${[
      [-52, 0.9],
      [-26, 1.1],
      [2, 1.3],
      [30, 1.05],
      [56, 0.85],
    ]
      .map(([a, k]) => `<g transform="rotate(${a} 160 112) translate(160 57) scale(${k})"><path fill="#7a4a35" d="M-2-14h4V2h-4z"/><path fill="#2fae74" d="M0-38a12 12 0 0 1 11 9 10 10 0 0 1-4 18H-8a10 10 0 0 1-3-18 12 12 0 0 1 11-9z"/><path fill="#5fd694" d="M-2-34a9 9 0 0 1 8 5c-8-1-13 2-16 8a8 8 0 0 1 1-8 9 9 0 0 1 7-5z"/><circle cx="4" cy="-18" r="2.8" fill="#ffd23f"/><circle cx="-5" cy="-16" r="2.5" fill="#ffd23f"/><circle cx="1" cy="-26" r="2.3" fill="#ffd23f"/></g>`)
      .join('')}
    <path fill="none" stroke="url(#ring)" stroke-width="9" stroke-linecap="round" d="M62 124c2 20 48 34 100 32s98-16 96-36"/>
    <path fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="2" d="M70 130c10 14 48 24 92 22"/>
    <g transform="translate(66 52) rotate(-24)"><path fill="#fff" d="M-7 12V-4c0-8 4-14 7-17 3 3 7 9 7 17v16z"/><path fill="#ff6f6f" d="M-7 4l-7 10h7zM7 4l7 10H7z"/><circle cy="-4" r="3.5" fill="#4fbfff"/><path fill="#ffd23f" d="M-4 13h8l-4 11z"/></g>`,
  ),

  // A sand yacht on the dunes.
  sandsail: cover(
    fade('sky', '#2b9fb4', '#d9f2cf') + fade('dune', '#f8b65c', '#d8742e') + fade('sail', '#fffaf0', '#f0c69c', 'x2="1"') + fade('mesa', '#e2936c', '#eebd8f'),
    `<rect width="320" height="180" fill="url(#sky)"/>
    <circle cx="66" cy="46" r="34" fill="#fff6cf" opacity=".35"/><circle cx="66" cy="46" r="23" fill="#fff6cf"/>
    <path fill="#fff" opacity=".8" d="M106 34h46a7 7 0 0 0 0-13 12 12 0 0 0-23-3 9 9 0 0 0-16 5 6 6 0 0 0-7 11zM268 52h36a6 6 0 0 0 0-11 10 10 0 0 0-19-2 8 8 0 0 0-13 5 5 5 0 0 0-4 8z"/>
    <path fill="url(#mesa)" d="M0 100h18l7-28h38l9 28h30l5-14h22l6 14h58l9-20h16l7 20h34l8-36h34l8 36h13v44H0z"/><path fill="#c8735a" opacity=".5" d="M54 72h9l9 28H60zM123 86h6l6 14h-7zM291 64h10l8 36h-13zM203 80h6l7 20h-8z"/>
    <path fill="#f5c67c" d="M0 122c44-26 92-24 140-8s118 10 180-14v80H0z"/><path fill="#e39a4c" opacity=".55" d="M140 114c46 15 118 10 180-14v26c-60 20-120 22-160 8-10-4-16-12-20-20z"/>
    <path fill="url(#dune)" d="M0 150c60-30 130-20 186-6s92 6 134-12v48H0z"/><path fill="#b95526" opacity=".45" d="M186 144c44 11 92 6 134-12v48H122c34-8 56-18 64-36z"/>
    <path fill="none" stroke="#fff0cf" stroke-width="2" stroke-linecap="round" opacity=".6" d="M20 158c16-6 30-8 46-8M36 168c14-4 26-6 40-6M92 158c10-1 18-1 28 1"/>
    <path fill="#ffedc9" opacity=".9" d="M262 152a9 9 0 0 1 8-12 12 12 0 0 1 21 1 9 9 0 0 1 11 11zM296 150a6 6 0 0 1 6-7 8 8 0 0 1 13 2 6 6 0 0 1 5 5z"/>
    <path fill="#6a3c2a" d="M203 22h5v106h-5z"/><path fill="url(#sail)" d="M210 30c36 16 54 46 56 86h-56z"/><path fill="#e2504a" d="M210 66h42c5 9 8 17 10 26h-52z"/><path fill="#c23b40" opacity=".5" d="M238 66h14c5 9 8 17 10 26h-14c-2-9-5-17-10-26z"/>
    <path fill="#ffe6bf" d="M201 34v82h-42c18-22 32-50 42-82z"/><path fill="#f3c48f" d="M201 34v82h-14c8-26 12-54 14-82z"/>
    <path fill="#ff5d73" d="M203 22h-24l7 6-7 6h24z"/>
    <path fill="#ffd66b" d="M226 112h20v16h-20z"/><path fill="#d98f2e" d="M234 112h4v16h-4zM226 118h20v3h-20z"/>
    <circle cx="190" cy="109" r="6.5" fill="#ffe2c4"/><path fill="#23305a" d="M183 107a7 7 0 0 1 14 0z"/><path fill="#ff8a4c" d="M181 128c0-9 4-12 9-12s9 3 9 12z"/>
    <path fill="#2b3c69" d="M152 126h116l-13 20h-82c-10 0-18-9-21-20z"/><path fill="#4a65a3" d="M152 126h116l-3 5H154z"/>
    <circle cx="180" cy="149" r="9" fill="#18203c"/><circle cx="180" cy="149" r="3.5" fill="#ffd66b"/><circle cx="246" cy="149" r="9" fill="#18203c"/><circle cx="246" cy="149" r="3.5" fill="#ffd66b"/>`,
  ),

  // A lantern in a cave of crystals.
  glasshollow: cover(
    fade('cave', '#0b2a40', '#12797a') + `<radialGradient id="glow"><stop stop-color="#a8ffe4" stop-opacity=".85"/><stop offset=".5" stop-color="#4fd8bf" stop-opacity=".35"/><stop offset="1" stop-color="#4fd8bf" stop-opacity="0"/></radialGradient><radialGradient id="lamp"><stop stop-color="#ffe7a3" stop-opacity=".95"/><stop offset="1" stop-color="#ffc65c" stop-opacity="0"/></radialGradient>` + fade('ice', '#e4fff6', '#3cc4aa') + fade('rose', '#ffd9ea', '#e0569a'),
    `<rect width="320" height="180" fill="url(#cave)"/><circle cx="168" cy="88" r="104" fill="url(#glow)"/>
    <path fill="#0d4756" d="M0 0h320v44c-16 12-24-4-38 6s-10 28-22 26-10-26-26-24-18 20-32 14-12-26-28-24-18 16-30 14-16-22-32-16-14 30-26 28-14-24-26-22-12 14-22 12-14-18-24-14-10-2-14 0z"/>
    <path fill="#082232" d="M0 0h320v22l-10 28-9-26-14 6-8 38-10-38-20-4-7 20-8-22h-38l-6 14-7-14h-52l-8 24-9-22-20 2-9 44-11-42-16-4-8 22-9-24-17 4-8 28L6 24 0 30z"/>
    <path fill="#0d4353" d="M0 148c40-20 84-12 124-16s70-12 110-6 60 0 86 8v46H0z"/>
    <path fill="url(#ice)" d="M220 160l-8-60 13-20 13 20-3 60z"/><path fill="#fff" opacity=".5" d="M225 80l13 20-3 60h-8z"/>
    <path fill="url(#ice)" d="M244 162l3-92 17-26 16 28-9 90z"/><path fill="#fff" opacity=".45" d="M264 44l16 28-9 90h-9z"/><path fill="#1f8f83" opacity=".5" d="M247 70l17-26-2 118h-18z"/>
    <path fill="url(#rose)" d="M274 164l12-54 14-12 8 18-14 48z"/><path fill="#fff" opacity=".4" d="M300 98l8 18-14 48h-6z"/>
    <path fill="url(#rose)" d="M42 164l-16-56 10-18 16 14 6 60z"/><path fill="#fff" opacity=".4" d="M36 90l16 14 6 60h-8z"/>
    <path fill="url(#ice)" d="M60 166l1-78 15-24 14 26-7 76z"/><path fill="#fff" opacity=".45" d="M76 64l14 26-7 76h-8z"/>
    <path fill="url(#ice)" d="M88 166l12-36 12-8 3 16-13 28zM12 166l-6-28 8-12 10 14-2 26z"/>
    <path fill="#061722" d="M0 164c50-12 104-6 160-8s110-10 160 0v24H0z"/>
    <circle cx="190" cy="144" r="42" fill="url(#lamp)"/>
    <path fill="#0a1f33" d="M142 162c-3-24 2-38 15-38s18 14 15 38z"/><path fill="#ff7d5c" d="M141 134c0-16 7-24 16-24s16 8 16 21c-6 9-28 11-32 3z"/><path fill="#d9533f" d="M141 134c0-16 7-24 16-24-6 6-9 14-8 26-4 1-7 0-8-2z"/><path fill="#ffe2c4" d="M158 120c6-1 11 3 11 9-4 3-9 4-13 3-2-5-1-9 2-12z"/><circle cx="164.500" cy="126" r="1.500" fill="#0a1f33"/>
    <path fill="none" stroke="#0a1f33" stroke-width="4.500" stroke-linecap="round" d="M164 143l25-11"/><path fill="none" stroke="#0a1f33" stroke-width="2.200" d="M184.500 140v-3a5.500 5.500 0 0 1 11 0v3"/><rect x="181" y="139" width="18" height="18" rx="4.500" fill="#fff6cc" stroke="#0a1f33" stroke-width="3"/><path fill="#ff9f3d" d="M190 143c3 3 4 5 4 7a4 4 0 0 1-8 0c0-2 1-4 4-7z"/>
    <path fill="#eafff8" d="M126 74l5 2-5 2-2 5-2-5-5-2 5-2 2-5zM200 62l4 2-4 2-1.500 4-1.500-4-4-2 4-2 1.500-4zM104 104l3 1-3 1-1 3-1-3-3-1 3-1 1-3zM206 112l3 1-3 1-1 3-1-3-3-1 3-1 1-3z"/>`,
  ),

  // A teapot that flies through the night.
  kettle: cover(
    fade('sky', '#141247', '#7a3f9e') + fade('tail', '#fff3c9', '#ff9fd000', 'x1="1" x2="0"') + fade('pot', '#ffb36b', '#e2456f') + fade('cup', '#ffffff', '#cfd6f5'),
    `<rect width="320" height="180" fill="url(#sky)"/>${stars(53, 85, 170)}
    <circle cx="293" cy="29" r="16" fill="#ffe9b8"/><path fill="#f0c98a" d="M286 20a3.500 3.500 0 1 0 .1 0zM298 28a4.500 4.500 0 1 0 .1 0zM288 35a2.500 2.500 0 1 0 .1 0z"/>
    <path fill="#2b1f66" d="M0 180v-26c40-18 86-22 130-12s120 14 190-10v48z"/><path fill="#1c1450" d="M0 180v-10c60-16 110-12 160-6s110 2 160-10v26z"/>
    <path fill="url(#tail)" opacity=".9" d="M188 56C136 30 70 26 0 2v66c60 22 118 62 182 62z"/><path fill="url(#tail)" d="M188 74C140 58 80 54 22 38v14c58 18 108 48 162 56z"/>
    <g transform="translate(26 128)"><ellipse cx="28" cy="36" rx="38" ry="6" fill="#aab4e6"/><path fill="none" stroke="#cfd6f5" stroke-width="6" d="M54 8c14-3 16 15-3 16"/><path fill="url(#cup)" d="M2 0h52c0 24-9 34-26 34S2 24 2 0z"/><path fill="#ff9fb8" d="M4 13c14 5 34 5 48 0l-1 6c-13 5-33 5-46 0z"/><ellipse cx="28" cy="0" rx="26" ry="5.500" fill="#fff"/><ellipse cx="28" cy=".5" rx="22" ry="3.800" fill="#8a4a2f"/></g>
    <g transform="translate(-20 5) rotate(-13 214 92)"><path fill="none" stroke="#b83163" stroke-width="10" stroke-linecap="round" d="M176 76c-30-10-38 14-26 30 7 10 18 12 30 8"/>
    <path fill="#e2456f" d="M250 108c20-4 24-22 26-40l18-5c-1 32-14 58-40 62z"/><path fill="#b83163" d="M274 64l22-6 2 7-23 6z"/>
    <ellipse cx="212" cy="96" rx="48" ry="38" fill="url(#pot)"/><path fill="#a92a5c" opacity=".45" d="M258 86c10 44-48 60-80 34 34 8 66-4 80-34z"/>
    <path fill="#fff3c9" d="M167 84c26 9 64 9 90 0l2 9c-28 10-66 10-94 0z"/><path fill="#4fbfff" d="M180 86a3 3 0 1 0 .1 0zM196 88.500a3 3 0 1 0 .1 0zM212 89a3 3 0 1 0 .1 0zM228 88.500a3 3 0 1 0 .1 0zM244 86a3 3 0 1 0 .1 0z"/>
    <path fill="#ffd66b" d="M182 64c4-14 56-14 60 0-18 5-42 5-60 0z"/><circle cx="212" cy="48" r="6" fill="#e2456f"/>
    <circle cx="212" cy="113" r="11" fill="#fff3c9"/><circle cx="212" cy="113" r="8" fill="#2b2160"/><path fill="#ffe2c4" d="M206 116a6 6 0 0 1 12 0 8 8 0 0 1-12 0z"/><path fill="#fff" opacity=".7" d="M207 109a7 7 0 0 1 6-3l-5 7z"/>
    <path fill="#b83163" d="M190 130h12l-3 8h-8zM222 130h12l-2 8h-8z"/><path fill="#fff" opacity=".45" d="M176 78c6-8 14-12 22-13-8 5-14 10-17 17z"/></g>
    <path fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".8" d="M263 42c-7-5-1-10-6-17M272 38c-5-6 3-9 0-15"/>
    <path fill="#fff4d6" d="M122 34l6 2.500-6 2.500-2.500 6-2.500-6-6-2.500 6-2.500 2.500-6zM262 146l4 2-4 2-1.500 4-1.500-4-4-2 4-2 1.500-4zM62 96l4 2-4 2-1.500 4-1.500-4-4-2 4-2 1.500-4z"/>`,
  ),

  // A burning pier at night.
  emberwharf: cover(
    fade('sky', '#2a0f1f', '#c33a22') + fade('sea', '#7a2419', '#1c0a14') + fade('fire', '#fff0a6', '#ff7a1f'),
    `<rect width="320" height="180" fill="url(#sky)"/>
    <path fill="#e9562b" opacity=".55" d="M0 96c40-26 80-10 120-24s90-12 130 2 46 8 70 18v30H0z"/>
    ${(() => {
      const r = random(11);
      return range(46, () => `<circle cx="${(r() * 320).toFixed(1)}" cy="${(r() * 110).toFixed(1)}" r="${(0.7 + r() * 1.6).toFixed(2)}" fill="#ffc45c" opacity="${(0.4 + r() * 0.6).toFixed(2)}"/>`);
    })()}
    <rect y="116" width="320" height="64" fill="url(#sea)"/><path fill="#ffb04a" opacity=".75" d="M196 122h86v3h-86zM206 131h64v3h-64zM216 141h44v3h-44zM224 151h28v3h-28z"/>
    <path fill="url(#fire)" d="M206 104c-8-20 6-30 4-48 12 8 14 18 14 26 6-10 2-26 14-42 2 18 16 26 16 44 4-6 6-12 6-18 10 12 12 26 4 38z"/><path fill="#fff6cf" d="M224 104c-4-12 6-18 6-30 8 8 10 14 10 20 4-2 6-6 6-10 6 8 6 14 2 20z"/>
    <path fill="#1a0910" d="M190 78h16v26h-16zM262 82h14v22h-14zM186 80l22-14 4 4-22 14zM258 84l20-12 4 4-20 12zM176 102h124v8H176zM184 110h6v34h-6zM214 110h6v38h-6zM246 110h6v38h-6zM278 110h6v32h-6z"/>
    <path fill="#12060c" d="M0 180v-34h176v-8h8v42z"/><path fill="#1f0b12" d="M0 146h176v6H0z"/><path fill="#12060c" d="M24 118h4v30h-4zM64 118h4v30h-4zM104 118h4v30h-4zM20 122h92v3H20z"/>
    <g transform="translate(142 98)"><path fill="#12060c" d="M-10 48c-2-18 0-30 10-32s12 14 10 32z"/><circle cy="9" r="7" fill="#12060c"/><path fill="#ff8a3a" d="M4 2a7 7 0 0 1 2 11c0-4-1-8-2-11zM8 20c4 8 4 18 2 28h-3c2-10 2-20 1-28z"/><path fill="#12060c" d="M8 24l16-8 2 3-16 10z"/></g>`,
  ),
};
