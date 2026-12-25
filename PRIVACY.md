# Free Games Unlocker: privacy policy

**English** · [Türkçe](docs/PRIVACY.tr.md)

Last updated: December 25, 2026

Free Games Unlocker is a browser extension with one purpose: adding free games and other free content to your own libraries. It does this for the Epic Games Store, Fab, Steam, GOG, IndieGala, Prime Gaming and itch.io; for Humble Bundle, it only tells you when a game is free there. This page explains what information it handles to do that.

## In short

- It opens no store page and sends nothing until you give your consent on the page that opens after installation. A store that a later version adds waits for your consent, too.
- The developer receives nothing from you. There is no server behind the extension, no analytics and no advertising.
- What the extension remembers is kept in the browser on your device, not on a server.
- It communicates only with these eight stores and uses the sign-in you already have there. Humble Bundle is off until you turn it on.
- It never asks for passwords or payment details and never enters them.

## What it reads, and why

| Information | Why it is needed |
|---|---|
| Whether you are signed in to a store, and the account name shown on the Epic Games Store, Steam, GOG and itch.io pages | To know whether it can add anything, and to show you which account it uses. Fab answers this check with your Fab profile, the Steam page contains your account number, and GOG’s answer contains other account data, such as your e-mail address; the extension uses them only to see that you are signed in and does not save them. |
| Free games and content in the stores, with prices, end dates and pictures | To find what can be added and to show it to you. On Humble Bundle, the extension uses nothing but the games and prices on the store page and does not look at whether you are signed in. |
| What is already in your library: on Steam and GOG the list of everything you own, on the Epic Games Store, Fab and itch.io only whether the free items it found are yours (on the Epic Games Store also the game that a free add-on belongs to), on Prime Gaming which of its games you have claimed | To skip what you already have. Steam’s answer also contains other account data, such as your wishlist; the extension uses only the lists of what you own and does not save the answers. |
| Whether your Amazon account has a Prime membership, which games it can claim, and the codes that some of them come with | To claim only what your membership includes, and to show you a code until you have redeemed it. |
| The visible text and buttons of product, download and checkout pages, and on GOG the contents and the total of the order that the extension creates | To press the right button, to place an order only when the page shows a total of 0 or says that the item is free, and to notice when a captcha, a PIN or an agreement needs you. An order on GOG is completed only when GOG calls it free and its total is 0. The extension accepts the agreements of a checkout page for you only if you turn that on in the settings. |
| The technical tokens that the stores expect with requests: Fab and IndieGala keep theirs in a cookie, on Steam it is the page’s session ID, on GOG the access token of your session, on Prime Gaming and itch.io a hidden field of the page | To send the same request as the store’s own button. They are not passwords or security codes, go back to that store only and are not saved. |
| The language of your browser, and the country and currency that GOG has set for you | To choose the language of the extension and your country for the Epic Games Store, and to ask GOG for the games that are free where you are. You can change the language and the country for the Epic Games Store in the settings. |
| When a browser window opens, and how many are open | To start a check when you open the browser. It does not look at which pages are open. |
| While a store waits for you, for example for your sign-in: that a page has loaded in a tab, whether it is a page of that store, and when you close the tab that the extension opened for you | To ask the store again at once and go on by itself. In tabs that you opened yourself it reads nothing, and of pages outside the stores it does not see the address. |

It reads a checkout page only in tabs that it opened itself. When you order something yourself, it only notices that the checkout page was opened and does not read it. On the Epic Games sign-in page, too, it only notices that the page was opened. It has no access to other websites.

## What it saves on your device

The extension saves the following in your browser’s extension storage. It is not synchronised with other devices.

- your settings, and when and for which stores you agreed
- the free items it has handled or found in your library: name, item number, result, time and, if something went wrong, a short reason
- lists of current free items, how many items were added, how far a scan has got, the times of past runs and of recent Steam license requests, whether your Amazon account has a Prime membership, which stores need a tab, when a store last showed that you are signed out, and which tabs it has open
- the codes that you receive for games from Prime Gaming, until you mark them as done
- open notices: which store needs you, why and for which item
- an activity log with the last 300 entries

When an item could not be added or a page did not load, the saved reason or a log entry can contain a short excerpt of the store page or of the store’s answer. It may include your account name or other details found there. Otherwise the account names are not saved: they stay in memory until you close the browser or the extension sees that you have signed out.

All of this stays there until you delete it (see “Your choices”). Old log entries are dropped automatically.

## What it sends, and to whom

Requests go only to the stores: to Epic Games for the Epic Games Store and Fab, to Valve for Steam, to GOG, to IndieGala, to Amazon for Prime Gaming, to itch.io and, if you have turned it on, to Humble Bundle. All of them are encrypted (HTTPS). They name the items to look up, check, add or order. Requests to the Epic Games Store and GOG also contain your store country, and those to GOG your currency. Fab searches contain the channel you chose in the settings, if any, and the address of Fab’s checkout page contains the name of your operating system, as Fab’s own links do. Your browser adds your sign-in cookies for that store, as it does when you use the site yourself.

The extension sends the requests itself or from the stores’ own pages, which it then opens in tabs. What the stores and their pages do with your data is described in their own privacy policies: [Epic Games](https://legal.epicgames.com/epicgames/privacy-policy) (Epic Games Store and Fab), [Valve](https://store.steampowered.com/privacy_agreement/) (Steam), [GOG](https://support.gog.com/hc/articles/212632109-Privacy-Policy?product=gog), [IndieGala](https://www.indiegala.com/privacy-policy), [Amazon](https://www.amazon.com/privacy) (Prime Gaming), [itch.io](https://itch.io/docs/legal/privacy-policy) and [Humble Bundle](https://www.humblebundle.com/privacy).

Your session at a store can end while you are still signed in to your account there. The Epic Games Store, Steam and GOG renew it as soon as their page for that is opened. The extension opens that page in a tab of its own. If the store asks you for something there, it closes the tab and leaves the sign-in to you.

On GOG, claiming a giveaway means agreeing to marketing e-mails from GOG and its partners; GOG asks this of everyone who claims one. You can turn the giveaways on GOG off in the settings, or unsubscribe in your GOG account. GOG confirms every order by e-mail, free ones included.

Some Prime games go to your account at another store. Amazon sends them there only if you have linked the two accounts yourself; the extension links no accounts and starts no trial. Other games come as a code. The “Redeem” button next to a saved code opens the page where you use it; for GOG, the code is part of that page’s address.

When you open the extension’s window, it loads the pictures of the games listed there from the stores’ own picture servers at `epicgames.com`, `fab.com`, `steamstatic.com` (Steam), `gog-statics.com` (GOG), `indiegalacdn.com` (IndieGala), `media-amazon.com` (Prime Gaming), `itch.zone` (itch.io) and `hb-prd.imgix.net` (Humble Bundle). Like every page you open, such a request shows your IP address and which browser you use, and your browser may add the cookies of that site. Until you give your consent, the list is empty and no picture is loaded.

Nothing is sent to the developer. Nothing is sold or given to advertisers, data brokers or anyone else.

## Your choices

- **See it.** “Export data (JSON)” in the settings saves everything the extension has stored to a file on your device.
- **Delete it.** In the settings, “Reset history” deletes the item history of a store and “Clear the log” deletes the log. “Done” next to a saved code deletes that code. The rest, such as the counters and the times of past runs, is deleted when you remove the extension from the browser.
- **Limit it.** You can switch off each store, the giveaways on GOG and the automatic runs in the settings. Once you sign out of a store, the extension can no longer use your account there.

## Permissions

| Permission | What it is for |
|---|---|
| `storage` | Keeps your settings, the item history and the log on your device. |
| `alarms` | Starts the checks at the set times. |
| `notifications` | Tells you what was added and when a store needs you. |
| `scripting` | Reads the store pages, presses their buttons and sends the requests for your library from them, only in the tabs that the extension opened. |
| `tabGroups` | Puts the tabs that the extension opens in a group of their own. It looks only for that group. |
| `declarativeNetRequestWithHostAccess` | Gives the requests that the extension sends without a tab the store’s own address as their origin, because some stores refuse them otherwise. Requests of the pages you open are not changed. |
| `cookies` | Reads the tokens that Fab and IndieGala keep in a cookie. This permission is optional: the extension only gets it when you turn on “Run in the background”, and gives it back when you turn that off. |
| `store.epicgames.com`, `www.epicgames.com`, `store-site-backend-static.ak.epicgames.com`, `payment-website-pci.ol.epicgames.com` | The Epic Games Store: its pages, its sign-in page, its list of free games and its checkout. |
| `www.fab.com` | Fab: finding free content and adding it to your library. |
| `store.steampowered.com` | Steam: finding free games and adding them to your library. |
| `www.gog.com`, `api.gog.com`, `catalog.gog.com` | GOG: finding its giveaway and the permanently free games and adding them to your library. |
| `freebies.indiegala.com` | IndieGala: finding the games on its freebies page and adding them to your library. |
| `luna.amazon.com`, `luna.amazon.ca`, `luna.amazon.co.uk`, `luna.amazon.com.be`, `luna.amazon.com.br`, `luna.amazon.de`, `luna.amazon.es`, `luna.amazon.fr`, `luna.amazon.it`, `luna.amazon.nl`, `luna.amazon.pl`, `luna.amazon.se` | Prime Gaming: finding the games of your membership and claiming them. Amazon uses a separate address for some countries. |
| `*.itch.io` | itch.io: finding games with a 100% discount and adding them to your library. Every game page has an address of its own there. |
| `www.humblebundle.com` | Humble Bundle: looking at the store page for games that are free right now. The extension changes nothing there. |

## How the information is used

The extension uses this information only to add free items to your libraries and to show you what it found and added. This use complies with the Limited Use requirements of the Chrome Web Store User Data Policy: the information goes to nobody except the store concerned, is not read by other people and is not used for advertising or credit decisions.

## Changes and contact

If a later version handles information differently, this page is updated and gets a new date. For questions, use the contact address on the extension’s page in the store where you installed it, or open an issue in the project’s GitHub repository. Issues are public, so leave personal details out.

Free Games Unlocker is an independent extension. It is not affiliated with Epic Games, Valve, GOG, IndieGala, Amazon, itch.io or Humble Bundle.
