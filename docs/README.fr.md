<p align="center"><img src="../store/promo-large-1400x560.png" alt="Free Games Unlocker"></p>

# Free Games Unlocker

[English](../README.md) · [Türkçe](README.tr.md) · [Deutsch](README.de.md) · **Français** · [Español](README.es.md) · [Italiano](README.it.md) · [Português (Brasil)](README.pt-BR.md) · [Русский](README.ru.md) · [Polski](README.pl.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [简体中文](README.zh-CN.md)

Free Games Unlocker remplit automatiquement votre bibliothèque avec ce que l’Epic Games Store, Fab, Steam, GOG, IndieGala, Prime Gaming et itch.io offrent. Plus besoin de parcourir sept boutiques chaque semaine ni de cliquer sur chaque offre.

<p align="center">
  <img src="../store/screenshots/fr/1-one-button.png" width="49%" alt="">
  <img src="../store/screenshots/fr/2-automatic.png" width="49%" alt="">
  <img src="../store/screenshots/fr/4-no-cost.png" width="49%" alt="">
  <img src="../store/screenshots/fr/3-settings.png" width="49%" alt="">
</p>

## Ce qui est ajouté

- **Epic Games Store** : les jeux gratuits de la semaine et du jour, ainsi que les titres et DLC gratuits en permanence
- **Fab**, la place de marché d’assets pour Unreal Engine et d’autres moteurs : les offres à durée limitée et tous les autres assets qui ne coûtent rien
- **Steam** : les jeux et DLC offerts pendant une promotion et que vous gardez ensuite, ainsi que les titres free-to-play
- **GOG** : les offres à durée limitée et les jeux qui ne coûtent jamais rien
- **IndieGala** : les jeux que la boutique offre
- **Prime Gaming** : les jeux inclus dans un abonnement Amazon Prime, si vous en avez un
- **itch.io** : les jeux payants remisés à 100 % que le développeur permet de garder

Par défaut, tout ce qui ne coûte rien est ajouté, ce qui peut représenter des milliers de titres avec le temps. Si vous ne voulez que les offres à durée limitée, choisissez cette option dans les paramètres.

## Fonctionnement

- L’extension utilise les comptes auxquels vous êtes déjà connecté dans ce navigateur. Elle ne demande jamais votre mot de passe et ne le lit pas.
- Elle s’exécute à l’ouverture du navigateur, puis à intervalles de quelques heures, et quand une nouvelle offre commence. Après l’installation, une page explique ce que l’extension utilise ; la première exécution démarre quand vous donnez votre accord.
- Les boutiques sont traitées en même temps, en arrière-plan. Les onglets ne s’ouvrent que si nécessaire, tous dans un même groupe. Un seul bouton lance ou arrête tout.
- L’extension n’ajoute rien depuis Humble Bundle : elle vous prévient seulement quand un jeu y est offert, et vous le récupérez vous-même. C’est désactivé au départ, car le site n’autorise pas les outils automatiques.

## Installation

1. Téléchargez ce dépôt (**Code → Download ZIP**) et décompressez-le dans un dossier que vous garderez. Le navigateur charge l’extension depuis ce dossier : ne le déplacez pas et ne le supprimez pas ensuite.
2. Ouvrez `chrome://extensions` (dans Edge, `edge://extensions`) et activez le **Mode développeur**.
3. Cliquez sur **Charger l’extension non empaquetée** et choisissez le dossier qui contient `manifest.json`.
4. Dans le même navigateur, connectez-vous aux boutiques que vous utilisez : [Epic Games Store](https://store.epicgames.com/login), [Fab](https://www.fab.com/), [Steam](https://store.steampowered.com/login/), [GOG](https://www.gog.com/en/#openlogin), [IndieGala](https://www.indiegala.com/login), [Prime Gaming](https://luna.amazon.com/claims/home), [itch.io](https://itch.io/login).
5. La page des paramètres s’ouvre toute seule et explique ce que l’extension utilise. Cliquez sur **Accepter et lancer** et la première exécution commence.

L’extension fonctionne dans Chrome, Edge et les autres navigateurs Chromium à partir de la version 116. Le nom des boutons peut varier un peu d’un navigateur à l’autre.

Pour mettre à jour, remplacez les fichiers du dossier par les nouveaux, puis cliquez sur le bouton d’actualisation (↻) de la page des extensions.

## Utilisation

- Ensuite, tout se fait tout seul. Un clic sur l’icône de l’extension montre ce qui est gratuit en ce moment, ce qui a été ajouté et quand aura lieu la prochaine vérification.
- **Tout lancer** / **Tout arrêter** commande toutes les boutiques à la fois ; **Lancer** / **Arrêter**, à côté d’une boutique, ne concerne qu’elle. **Suspendre** arrête tout et coupe les exécutions automatiques ; **Reprendre** continue là où tout s’était arrêté. À l’arrêt, les onglets se ferment aussi.
- **Exécuter en arrière-plan** peut être activé à tout moment, même pendant une exécution : les onglets se ferment et le travail continue discrètement.
- Dans les paramètres, « Que récupérer ? » permet de choisir entre tout ce qui est gratuit et seulement les offres à durée limitée. Vous pouvez aussi désactiver une boutique, changer la fréquence des vérifications et fixer des limites par exécution.
- L’extension existe en 44 langues. Elle suit la langue du navigateur ; vous pouvez en choisir une autre dans les paramètres.

### Quand elle a besoin de vous

L’extension ne résout pas les captchas et ne saisit aucun mot de passe. Elle s’arrête, affiche **!** sur son icône et envoie une notification.

| Ce qui se passe | Que faire |
|---|---|
| Vous n’êtes pas connecté à une boutique | Connectez-vous. L’extension s’en aperçoit et reprend toute seule. |
| Captcha sur une page de paiement | Cliquez sur la notification et résolvez-le dans l’onglet. La commande continue au même endroit ; l’extension attend 10 minutes. |
| Contrat de licence ou fenêtre de confirmation | Acceptez dans l’onglet, ou activez l’acceptation automatique dans les paramètres (désactivée par défaut). |
| Code PIN du contrôle parental | Saisissez-le dans l’onglet. |
| Vérification du navigateur (« Un instant… ») | L’extension attend environ une minute. Si la page ne passe pas, cliquez sur la notification et terminez la vérification dans l’onglet ; la suite se fait toute seule. |
| Fab refuse l’ajout (401) | Ajoutez une fois à la main n’importe quel contenu gratuit sur fab.com pour accepter les conditions. |
| Un jeu Prime nécessite un compte associé | Ouvrez la page du jeu et associez une fois à Amazon votre compte dans cette boutique. La prochaine exécution récupère le jeu. |
| Un jeu Prime est fourni avec un code | La fenêtre de l’extension affiche le code. Cliquez sur **Utiliser**, saisissez-le dans cette boutique, puis cliquez sur **Terminé**. |
| Un jeu est offert sur Humble Bundle (si vous l’avez activé) | Ouvrez la page pour le récupérer vous-même ; l’extension ne le fait pas à votre place. |

### Paramètres

| Paramètre | Par défaut | Description |
|---|---|---|
| Que récupérer ? | Récupérer tous les jeux gratuits | Le choix compte pour Epic, Fab, Steam et GOG. Dans les autres boutiques, il ne s’agit que d’offres, les deux choix y font donc la même chose. |
| Lancer à l’ouverture du navigateur | Activé | Lance toutes les plateformes ensemble quelques secondes après l’ouverture du navigateur (ou de sa première fenêtre). |
| Intervalle de vérification (heures) | 4 | Elle s’exécute aussi d’elle-même quand une nouvelle offre commence. Toutes les plateformes s’exécutent en même temps. |
| Exécuter en arrière-plan | Désactivé | Travaille sans onglets si possible. Un onglet malgré tout nécessaire reste dans le groupe d’onglets réduit et ne passe pas au premier plan. |
| Onglets de travail | Dans un seul groupe d’onglets | Normalement, un onglet ne s’ouvre que s’il y a quelque chose à ajouter, et se ferme juste après. Epic Games, Humble Bundle et les articles gratuits pour une durée limitée sur Fab en ont toujours besoin. L’autre choix est « Sans groupe ». |
| Afficher les onglets de travail au premier plan | Désactivé | Ils s’ouvrent en arrière-plan par défaut. Activez pour observer ce qui se passe. |
| Epic: DLC et extensions gratuits | Activé | Ceux qui nécessitent un jeu de base que vous ne possédez pas sont ignorés et retentés plus tard. |
| Epic: Nombre maximal d’éléments du catalogue par exécution | 15 | Le stock de jeux et DLC gratuits en permanence est traité à ce rythme. Des valeurs élevées peuvent pousser Epic à demander des captchas. |
| Accepter automatiquement les fenêtres d’accord et de confirmation | Désactivé | Les fenêtres de la page de paiement (Epic et Fab), comme un contrat de licence d’éditeur (CLUF) ou la renonciation au droit de rétractation de l’UE, sont acceptées pour vous. Si désactivé, l’extension s’arrête et vous demande. |
| Fab: Canal | Tous (chaque moteur / format) | Choisissez-en un si vous ne voulez que les contenus gratuits d’un moteur ou format précis. |
| Steam: Nombre maximal de licences par exécution | 20 | Steam permet à un compte d’ajouter environ 30 licences gratuites par 1,5 heure ; l’extension reste à 25 au maximum sur cette période et attend 1 heure si elle atteint la limite. |
| GOG: Récupérer les offres | Activé | GOG demande ceci en échange : en récupérant une offre gratuite, on accepte les e-mails publicitaires de GOG et de ses partenaires. Vous pouvez vous désabonner dans votre compte GOG. |
| itch.io: Ressources, outils, BD et plus | Désactivé | Ajoute aussi des ressources de jeu, des outils, des BD, des livres et des bandes-son. Désactivé : uniquement les jeux. |
| Humble Bundle | Désactivé | Désactivé au départ, car ce site n’autorise pas les outils automatiques ; l’activer est votre décision. L’extension regarde alors la page de la boutique une fois par jour et vous prévient quand un jeu est gratuit. Vous le récupérez vous-même. |

## Sécurité et confidentialité

- L’extension ne dépense pas d’argent : une commande n’est passée que si la caisse affiche un total de 0 ou indique que l’article ne coûte rien.
- Elle ne débloque aucun contenu payant et ne contourne aucune protection. Elle fait ce que font les boutons des boutiques elles-mêmes.
- Sur les pages des boutiques, elle vérifie si votre session est ouverte et lit le nom de votre compte, ce que vous possédez et le texte des pages produit et des pages de paiement. Elle s’en sert uniquement pour remplir votre bibliothèque et vous montrer le résultat.
- Les paramètres, l’historique et le journal restent dans ce navigateur. Rien n’est envoyé au développeur ; l’extension ne communique qu’avec les sites des boutiques.

Les détails sont dans la [politique de confidentialité](../PRIVACY.md) (en anglais).

## Bon à savoir

- Il vous faut un compte pour chaque boutique utilisée. Fab fonctionne avec le compte Epic Games, Prime Gaming avec un compte Amazon disposant de Prime. Vous pouvez désactiver les boutiques que vous n’utilisez pas.
- L’extension ne fonctionne que lorsque le navigateur est ouvert.
- Les grands catalogues sont ajoutés petit à petit, les offres à durée limitée toujours en premier. Steam limite le nombre de licences qu’un compte peut ajouter en peu de temps.
- Un DLC est ignoré si vous ne possédez pas le jeu de base nécessaire.
- Sur GOG, récupérer une offre signifie accepter les e-mails publicitaires de la boutique et de ses partenaires. Vous pouvez désactiver les offres.
- Ce qui est toujours gratuit sur itch.io peut seulement être téléchargé, pas ajouté à la bibliothèque.

## Licence

[GPL-3.0](../LICENSE)

Ce projet est indépendant. Il n’est ni affilié à Epic Games, Valve, GOG, IndieGala, Amazon, itch.io ou Humble Bundle, ni approuvé par ces sociétés. Les conditions d’utilisation des boutiques peuvent ne pas autoriser la récupération automatique ; vous utilisez l’extension à vos propres risques.

Les notes de développement se trouvent dans le [README anglais](../README.md#development).
