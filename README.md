<p align="center"><img src="store/promo-large-1400x560.png" alt="Free Games Unlocker"></p>

# Free Games Unlocker

**English** · [Türkçe](docs/README.tr.md) · [Deutsch](docs/README.de.md) · [Français](docs/README.fr.md) · [Español](docs/README.es.md) · [Italiano](docs/README.it.md) · [Português (Brasil)](docs/README.pt-BR.md) · [Русский](docs/README.ru.md) · [Polski](docs/README.pl.md) · [日本語](docs/README.ja.md) · [한국어](docs/README.ko.md) · [简体中文](docs/README.zh-CN.md)

Free Games Unlocker automatically fills your library with what the Epic Games Store, Fab, Steam, GOG, IndieGala, Prime Gaming and itch.io give away. No more checking seven stores every week and clicking through every offer.

<p align="center">
  <img src="store/screenshots/en/1-one-button.png" width="49%" alt="">
  <img src="store/screenshots/en/2-automatic.png" width="49%" alt="">
  <img src="store/screenshots/en/4-no-cost.png" width="49%" alt="">
  <img src="store/screenshots/en/3-settings.png" width="49%" alt="">
</p>

## What it adds

- **Epic Games Store**: the weekly and daily free games, permanently free titles and DLC
- **Fab**, the asset marketplace for Unreal Engine and other engines: limited-time offers and every other asset that costs nothing
- **Steam**: games and DLC that are free to keep during a giveaway, and free-to-play titles
- **GOG**: giveaways and the games that always cost nothing
- **IndieGala**: the games it gives away
- **Prime Gaming**: the games included in an Amazon Prime membership, if you have one
- **itch.io**: paid games with a 100% discount that the developer lets you keep

By default it adds everything that costs nothing, which can grow to thousands of titles over time. If you only want the limited-time giveaways, choose that in the settings.

## How it works

- It uses the accounts you are already signed in to in this browser. It never asks for your password and never reads it.
- It runs when the browser opens, every few hours after that, and when a new giveaway starts. After installation, a page explains what the extension uses; the first run begins when you agree.
- The stores are handled at the same time in the background. Tabs open only when they are needed, all in one group. One button starts or stops everything.
- On Humble Bundle the extension adds nothing; it only tells you when a game is given away there, and you claim it yourself. This is off at first, because the site does not allow automatic tools.

## Installation

1. Download this repository (**Code → Download ZIP**) and unpack it into a folder you will keep. The browser loads the extension from there, so don't move or delete it afterwards.
2. Open `chrome://extensions` (in Edge `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the folder that contains `manifest.json`.
4. Sign in to the stores you use in the same browser: [Epic Games Store](https://store.epicgames.com/login), [Fab](https://www.fab.com/), [Steam](https://store.steampowered.com/login/), [GOG](https://www.gog.com/en/#openlogin), [IndieGala](https://www.indiegala.com/login), [Prime Gaming](https://luna.amazon.com/claims/home), [itch.io](https://itch.io/login).
5. The settings page opens by itself and explains what the extension uses. Press **Agree and start** and the first run begins.

It runs in Chrome, Edge and other Chromium browsers from version 116. Button names can differ a little between browsers.

To update, replace the files in the folder with the new ones and press the reload button (↻) on the extensions page.

## Usage

- After that it runs by itself. Click the extension's icon to see what is free right now, what was added and when the next check is.
- **Start all** / **Stop all** controls all stores together, **Run** / **Stop** next to a store only that one. **Pause** stops everything and turns the automatic runs off, **Resume** goes on where it stopped. Stopping also closes the tabs.
- **Run in the background** can be turned on at any time, even during a run: the tabs close and the work goes on quietly.
- In the settings, “What to claim?” lets you choose between everything that is free and only the limited-time giveaways. You can also turn stores off, change how often it checks and set limits per run.
- The extension speaks 44 languages. It follows the language of the browser; you can pick another one in the settings.

### When it needs you

The extension does not solve captchas and does not enter passwords. It stops, shows **!** on its icon and sends a notification.

| What happened | What to do |
|---|---|
| You are not signed in to a store | Sign in. The extension notices it and continues by itself. |
| Captcha on a checkout page | Click the notification and complete it in the tab. The order continues there; the extension waits for 10 minutes. |
| License agreement or confirmation window | Accept it in the tab, or turn on automatic acceptance in the settings (off by default). |
| Parental control PIN | Enter it in the tab. |
| Browser check (“Just a moment…”) | It waits for about a minute. If the page does not get through, click the notification and complete the check in the tab; it then continues by itself. |
| Fab refuses to add items (401) | Add any free item once by hand on fab.com to accept the terms. |
| A Prime game needs a linked account | Open the game's page and link your account at that store with Amazon once. The next run claims the game. |
| A Prime game comes with a code | The extension's window shows the code. Press **Redeem** and enter it at that store, then press **Done**. |
| A game is given away on Humble Bundle (if you turned it on) | Open the page and claim it there; the extension leaves that to you. |

### Settings

| Setting | Default | What it does |
|---|---|---|
| What to claim? | Claim every free game | The choice matters for Epic, Fab, Steam and GOG. The other stores are only about giveaways, so both choices do the same there. |
| Run when the browser opens | On | Starts all platforms together a few seconds after the browser (or its first window) opens. |
| Check interval (hours) | 4 | It also runs by itself when a new giveaway starts. All platforms run at the same time. |
| Run in the background | Off | Works without tabs where possible. A tab that is needed anyway stays in the closed tab group and does not come to the front. |
| Work tabs | In one tab group | Normally a tab opens only when there is something to add, and closes right after that. Epic Games, Humble Bundle and the limited-time items on Fab always need one. The other choice is “Without a group”. |
| Bring work tabs to the front | Off | They open in the background by default. Turn on to watch what happens. |
| Epic: Free DLC and add-ons | On | Those that need a base game you don't own are skipped and retried later. |
| Epic: Most catalog items per run | 15 | The backlog of permanently free games and DLC is worked off at this pace. High values can make Epic ask for captchas. |
| Accept agreement and confirmation windows automatically | Off | Windows on the checkout page (Epic and Fab) such as a publisher's license agreement (EULA) or the EU withdrawal waiver are accepted for you. When off, the extension stops and asks you. |
| Fab: Channel | All (every engine / format) | Pick one if you only want free items for a specific engine / format. |
| Steam: Most licenses per run | 20 | Steam lets an account add about 30 free licenses per 1.5 hours; the extension stays at 25 or below in that time and waits 1 hour if it hits the limit. |
| GOG: Claim giveaways | On | GOG asks for this in return: whoever claims a giveaway agrees to marketing e-mails from GOG and its partners. You can unsubscribe in your GOG account. |
| itch.io: Assets, tools, comics and more | Off | Adds game assets, tools, comics, books and soundtracks too. When off, only games. |
| Humble Bundle | Off | Off at first, because this site does not allow automatic tools; turning it on is your decision. The extension then looks at the store page once a day and tells you when a game is free. You claim it yourself. |

## Safety and privacy

- It spends no money: an order is only placed when the checkout shows a total of 0 or says that the item costs nothing.
- It unlocks no paid content and bypasses no protection. It does what the stores' own buttons do.
- On the store pages it reads whether you are signed in, your account name, what you own, and the text of product and checkout pages. It uses this only to fill your library and to show you the result.
- Settings, history and log stay in this browser. Nothing is sent to the developer; the extension only talks to the stores' own sites.

The details are in the [privacy policy](PRIVACY.md).

## Good to know

- You need an account for each store you use. Fab works with the Epic Games account, Prime Gaming with an Amazon account that has Prime. Stores you don't use can be turned off.
- It only works while the browser is open.
- Large catalogs are added bit by bit, giveaways always first. Steam limits how many licenses an account can add in a short time.
- DLC is skipped when you don't own the game it needs.
- On GOG, claiming a giveaway means agreeing to marketing e-mails from the store and its partners. You can turn giveaways off.
- What is always free on itch.io can only be downloaded, not added to your library.

## Development

Plain JavaScript, no dependencies and no build step. The tests and tools need Node.js 22 or newer.

| Command | What it does |
|---|---|
| `npm test` | Runs the tests. They also make sure that nothing is ordered unless the total is 0 and that nothing runs before the user agrees. |
| `npm run check` | Checks the manifest, the translated name and description, syntax and imports. |
| `npm run icons` | Draws the icons in `icons/` and the store icons again. |
| `npm run screenshots` | Makes the pictures in `store/` again. It opens the real popup and settings page with made-up data, offline, in Edge or Chrome. `node tools/make-screenshots.mjs tr` makes one language, `node tools/make-screenshots.mjs preview` only serves the pages so that you can look at them first. |
| `npm run pack` | Runs the check and builds `dist/free-games-unlocker-<version>.zip`, the file for the extension stores. |

```
manifest.json
_locales/          name and short description, shown by the browser and the extension stores
icons/             made by tools/make-icons.mjs
src/
  background.js    events, alarms, messages
  content/         scripts for the checkout page and the Epic sign-in page
  i18n/            texts in 44 languages (en.js is the reference)
  lib/             one module per store, their data parsers, scheduling, storage
ui/                popup and settings page
tests/             unit tests with samples of real store data
tools/             icon and picture makers, check, packer
store/             texts, pictures, icons and privacy policy for the extension stores
docs/              translations of this page and of the privacy policy
```

### How the stores are handled

Looking needs no tab: the service worker sends the same requests as the store's own pages, with the session you have there. When there is something to claim, the extension opens a tab of the store, claims it from there and closes the tab again. When it runs in the background, the claims go without a tab, too. What a store refuses that way is tried once more in a tab, and “signed out” only counts when a tab says the same and the store does not renew the session by itself. All of this is in `src/lib/site.js`; the module of a store only knows what to ask for and how to claim it. While a store waits for you, `src/lib/signin.js` looks again whenever one of its pages has loaded.

**Epic Games Store.** The candidates come from the promotion feed, the Free Games page and, if everything free is wanted, the catalog search. Each offer must cost 0 right now, and Epic is asked in one request which of them are already owned. For the rest the normal checkout page is opened. The content script reads the total and presses the order button only when it is 0. If the checkout page does not work, the “Get” button on the product page is tried once. Epic often gives no reason when an add-on fails, so the extension then looks whether the account has the game it belongs to.

**Fab.** The limited-time list, the free search and the ownership check are requests of the site itself. Items with a price of 0 are added with the “Add to library” request. Items that are free through a 100% discount can only be bought, so they go through the checkout with a total of 0, like the site's “Buy now” button; free bundles, too. The scan of the whole catalog goes from new to old and takes several days, because most of the free listings are 3D models and materials. The other categories have few, so they come first. Each run continues where the last one stopped and respects the rate limit.

**Steam.** Free-to-keep promotions come from the store search, licenses are added with the request of the “Add to Account” button. Steam allows about 30 free licenses per 1.5 hours; the extension stays at 25 or below and waits an hour if it hits the limit. That is why the whole list of free games takes months, with giveaways always first.

**GOG.** The giveaway is claimed with the request of the button on the home page. The permanently free games come from the catalog. Up to ten of them go into an order of their own, so the cart is not touched, and the order is completed only when GOG itself calls it free and its total is 0. If GOG refuses an order because one of the games needs another one, the rest is ordered again without it. GOG confirms every order by e-mail.

**IndieGala.** Every game on the freebies page is added with the request of the “Add to library” button on the game's own page.

**Prime Gaming.** A game is claimed with the request of the “Get game” button, and only when the account may take it at no cost. Some games go straight to the library of another store, others come as a code, which stays in the popup until it is marked as done. The extension starts no trial and links no accounts.

**itch.io.** The games come from the site's own feeds of what is on sale, up to 40 pages per run, and the scan continues where the last run stopped. Only games with a 100% discount count. They are added with the “claim” form of their download page. If the developer does not offer that form, the game can only be downloaded, so it is skipped.

**Humble Bundle.** Off by default, because the [rules for automated tools](https://www.humblebundle.com/robots.txt) of the site forbid them. If you turn it on, the extension opens the store page once a day, looks for games with a price of 0 and sends a notification. It claims nothing.

The checkout script only works in tabs that the extension opened itself. It does not touch a checkout page you open.

### Languages

A language needs these four things, and `npm test` says what is missing:

- its texts in `src/i18n/<code>.json`, with the same keys as `src/i18n/en.js`
- a line in `LANGUAGES` in `src/lib/i18n.js`
- name and short description in `_locales/<folder>/messages.json`
- the text for the extension stores in `store/description/<folder>.txt`

### Before a release

- Raise the version in `manifest.json` and `package.json`.
- If the extension reads, saves or sends something new or needs another permission, update the consent texts (`consent.*` in `src/i18n/`), `store/privacy-policy.html`, `PRIVACY.md` and `docs/PRIVACY.tr.md`, and the date in the policy.
- If the popup or the settings page changed, run `npm run screenshots`.

## License

[GPL-3.0](LICENSE)

This is an independent project. It is not affiliated with or endorsed by Epic Games, Valve, GOG, IndieGala, Amazon, itch.io or Humble Bundle. The stores' terms of use may not allow automatic claiming; you use the extension at your own risk.
