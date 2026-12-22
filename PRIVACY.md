# Free Games Unlocker: privacy policy

**English** · [Türkçe](docs/PRIVACY.tr.md)

Last updated: December 22, 2026

Free Games Unlocker is a browser extension with one purpose: adding free games and other free content from the Epic Games Store, Fab and Steam to your own libraries. This page explains what information it handles to do that.

## In short

- It opens no store page and sends nothing until you give your consent on the page that opens after installation.
- The developer receives nothing from you. There is no server behind the extension, no analytics and no advertising.
- What the extension remembers is kept in the browser on your device, not on a server.
- It communicates only with the three stores and uses the sign-in you already have there.
- It never asks for passwords or payment details and never enters them.

## What it reads, and why

| Information | Why it is needed |
|---|---|
| Whether you are signed in to a store, and the account name shown on the Epic Games Store and Steam pages | To know whether it can add anything, and to show you which account it uses. Fab answers this check with your Fab profile, and the Steam page contains your account number; the extension uses them only to see that you are signed in and does not save them. |
| Free games and content in the stores, with prices, end dates and pictures | To find what can be added and to show it to you. |
| What is already in your library: on Steam the list of everything you own, on the Epic Games Store and Fab only whether the free items it found are yours | To skip what you already have. Steam’s answer also contains other account data, such as your wishlist; the extension uses only the list of what you own and does not save the answer. |
| The visible text and buttons of product and checkout pages | To press the right button, to place an order only when the page shows a total of 0 or says that the item is free, and to notice when a captcha, a PIN or an agreement needs you. It accepts agreements for you only if you turn that on in the settings. |
| The form token that Fab and Steam expect with requests: Fab keeps it in a cookie, on Steam it is the page’s session ID | To send the same request as the store’s own button. It is not a password or a security code, goes back to that store only and is not saved. |
| The language of your browser | To choose the language of the extension and your store country. You can change both in the settings. |
| When a browser window opens, and how many are open | To start a check when you open the browser. It does not look at which pages are open. |

It reads a checkout page only in tabs that it opened itself. When you order something yourself, it only notices that the checkout page was opened and does not read it. On the Epic Games sign-in page, too, it only notices that the page was opened. It has no access to other websites.

## What it saves on your device

The extension saves the following in your browser’s extension storage. It is not synchronised with other devices.

- your settings, and when you agreed
- the free items it has handled or found in your library: name, item number, result, time and, if something went wrong, a short reason
- lists of current free items, how many items were added, how far a scan has got, the times of past runs and of recent Steam license requests, and which tabs it has open
- open notices: which store needs you, why and for which item
- an activity log with the last 300 entries

When an item could not be added or a page did not load, the saved reason or a log entry can contain a short excerpt of the store page. It may include your account name or other details shown there. Otherwise the account names are not saved: they stay in memory until you close the browser or the extension sees that you have signed out.

All of this stays there until you delete it (see “Your choices”). Old log entries are dropped automatically.

## What it sends, and to whom

Requests go only to the stores: to Epic Games for the Epic Games Store and Fab, and to Valve for Steam. All of them are encrypted (HTTPS). They name the items to look up, check or add. Requests to the Epic Games Store also contain your store country. Fab searches contain the channel you chose in the settings, if any, and the address of Fab’s checkout page contains the name of your operating system, as Fab’s own links do. Your browser adds your sign-in cookies for that store, as it does when you use the site yourself.

To do this, the extension opens the stores’ own pages in tabs. What those pages do with your data is described in the stores’ own privacy policies: [Epic Games](https://legal.epicgames.com/epicgames/privacy-policy) (Epic Games Store and Fab) and [Valve](https://store.steampowered.com/privacy_agreement/) (Steam).

When you open the extension’s window, it loads the pictures of the games listed there from the stores’ own picture servers at `epicgames.com`, `fab.com` and `steamstatic.com` (Steam). Like every page you open, such a request shows your IP address and which browser you use, and your browser may add the cookies of that site. Until you give your consent, the list is empty and no picture is loaded.

Nothing is sent to the developer. Nothing is sold or given to advertisers, data brokers or anyone else.

## Your choices

- **See it.** “Export data (JSON)” in the settings saves everything the extension has stored to a file on your device.
- **Delete it.** The buttons in the settings delete the item history of each store and the log. The rest, such as the counters and the times of past runs, is deleted when you remove the extension from the browser.
- **Limit it.** You can switch off each store and the automatic runs in the settings. Once you sign out of a store, the extension can no longer use your account there.

## Permissions

| Permission | What it is for |
|---|---|
| `storage` | Keeps your settings, the item history and the log on your device. |
| `alarms` | Starts the checks at the set times. |
| `notifications` | Tells you what was added and when a store needs you. |
| `scripting` | Reads the store pages, presses their buttons and sends the requests for your library from them, only in the tabs that the extension opened. |
| `store.epicgames.com`, `www.epicgames.com`, `store-site-backend-static.ak.epicgames.com`, `payment-website-pci.ol.epicgames.com` | The Epic Games Store: its pages, its sign-in page, its list of free games and its checkout. |
| `www.fab.com` | Fab: finding free content and adding it to your library. |
| `store.steampowered.com` | Steam: finding free games and adding them to your library. |

## How the information is used

The extension uses this information only to add free items to your libraries and to show you the result. This use complies with the Limited Use requirements of the Chrome Web Store User Data Policy: the information goes to nobody except the store concerned, is not read by other people and is not used for advertising or credit decisions.

## Changes and contact

If a later version handles information differently, this page is updated and gets a new date. For questions, use the contact address on the extension’s page in the store where you installed it, or open an issue in the project’s GitHub repository. Issues are public, so leave personal details out.

Free Games Unlocker is an independent extension. It is not affiliated with Epic Games or Valve.
