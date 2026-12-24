<p align="center"><img src="../store/promo-large-1400x560.png" alt="Free Games Unlocker"></p>

# Free Games Unlocker

[English](../README.md) · [Türkçe](README.tr.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · **Italiano** · [Português (Brasil)](README.pt-BR.md) · [Русский](README.ru.md) · [Polski](README.pl.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [简体中文](README.zh-CN.md)

Free Games Unlocker riempie automaticamente la tua libreria con ciò che Epic Games Store, Fab, Steam, GOG, IndieGala, Prime Gaming e itch.io regalano. Non devi più controllare sette store ogni settimana e cliccare su ogni offerta.

<p align="center">
  <img src="../store/screenshots/it/1-one-button.png" width="49%" alt="">
  <img src="../store/screenshots/it/2-automatic.png" width="49%" alt="">
  <img src="../store/screenshots/it/4-no-cost.png" width="49%" alt="">
  <img src="../store/screenshots/it/3-settings.png" width="49%" alt="">
</p>

## Cosa aggiunge

- **Epic Games Store**: i giochi gratis settimanali e giornalieri, oltre ai titoli e ai DLC sempre gratuiti
- **Fab**, il marketplace di asset per Unreal Engine e altri motori: le offerte a tempo limitato e tutti gli altri asset che non costano nulla
- **Steam**: giochi e DLC regalati durante una promozione e tuoi per sempre, oltre ai titoli free-to-play
- **GOG**: le promozioni e i giochi che non costano mai nulla
- **IndieGala**: i giochi che regala
- **Prime Gaming**: i giochi inclusi in un abbonamento Amazon Prime, se ne hai uno
- **itch.io**: giochi a pagamento con uno sconto del 100% che lo sviluppatore ti lascia tenere

Per impostazione predefinita aggiunge tutto ciò che non costa nulla: con il tempo possono diventare migliaia di titoli. Se vuoi solo le promozioni a tempo limitato, sceglilo nelle impostazioni.

## Come funziona

- L’estensione usa gli account con cui hai già effettuato l’accesso in questo browser. Non chiede mai la tua password e non la legge.
- Viene eseguita all’apertura del browser, poi ogni poche ore e quando inizia una nuova promozione. Dopo l’installazione, una pagina spiega che cosa usa l’estensione; la prima esecuzione parte quando accetti.
- Gli store vengono gestiti contemporaneamente in background. Le schede si aprono solo quando servono, tutte in un unico gruppo. Un solo pulsante avvia o ferma tutto.
- Da Humble Bundle l’estensione non aggiunge nulla: ti avvisa soltanto quando lì viene regalato un gioco, e lo riscatti tu. All’inizio è disattivato, perché il sito non consente strumenti automatici.

## Installazione

1. Scarica questo repository (**Code → Download ZIP**) ed estrailo in una cartella che terrai. Il browser carica l’estensione da lì, quindi in seguito non spostarla e non eliminarla.
2. Apri `chrome://extensions` (in Edge `edge://extensions`) e attiva la **Modalità sviluppatore**.
3. Fai clic su **Carica estensione non pacchettizzata** e scegli la cartella che contiene `manifest.json`.
4. Nello stesso browser accedi agli store che usi: [Epic Games Store](https://store.epicgames.com/login), [Fab](https://www.fab.com/), [Steam](https://store.steampowered.com/login/), [GOG](https://www.gog.com/en/#openlogin), [IndieGala](https://www.indiegala.com/login), [Prime Gaming](https://luna.amazon.com/claims/home), [itch.io](https://itch.io/login).
5. La pagina delle impostazioni si apre da sola e spiega che cosa usa l’estensione. Premi **Accetta e avvia** e parte la prima esecuzione.

Funziona in Chrome, Edge e negli altri browser Chromium a partire dalla versione 116. I nomi dei pulsanti possono variare leggermente da un browser all’altro.

Per aggiornare, sostituisci i file della cartella con quelli nuovi e premi il pulsante di ricarica (↻) nella pagina delle estensioni.

## Utilizzo

- Da quel momento fa tutto da sola. Fai clic sull’icona dell’estensione per vedere che cosa è gratis adesso, che cosa è stato aggiunto e quando ci sarà il prossimo controllo.
- **Avvia tutto** / **Ferma tutto** comanda tutti gli store insieme; **Avvia** / **Ferma** accanto a uno store riguarda solo quello. **Metti in pausa** ferma tutto e disattiva le esecuzioni automatiche; **Riprendi** continua da dove si era fermata. Quando si ferma, si chiudono anche le schede.
- **Esegui in background** si può attivare in qualsiasi momento, anche durante un’esecuzione: le schede si chiudono e il lavoro continua senza disturbare.
- Nelle impostazioni, «Cosa ottenere?» ti fa scegliere tra tutto ciò che è gratis e solo le promozioni a tempo limitato. Puoi anche disattivare singoli store, cambiare la frequenza dei controlli e impostare limiti per esecuzione.
- L’estensione è disponibile in 44 lingue. Usa la lingua del browser; nelle impostazioni puoi sceglierne un’altra.

### Quando ha bisogno di te

L’estensione non risolve i captcha e non inserisce password. Si ferma, mostra **!** sulla sua icona e invia una notifica.

| Che cosa è successo | Che cosa fare |
|---|---|
| Non hai effettuato l’accesso a uno store | Accedi. L’estensione se ne accorge e prosegue da sola. |
| Captcha in una pagina di pagamento | Fai clic sulla notifica e risolvilo nella scheda. L’ordine prosegue lì; l’estensione aspetta 10 minuti. |
| Contratto di licenza o finestra di conferma | Accettalo nella scheda oppure attiva l’accettazione automatica nelle impostazioni (disattivata per impostazione predefinita). |
| PIN del controllo genitori | Inseriscilo nella scheda. |
| Controllo del browser («Un momento…») | L’estensione aspetta circa un minuto. Se la pagina non va avanti, fai clic sulla notifica e completa il controllo nella scheda; poi tutto prosegue da solo. |
| Fab rifiuta l’aggiunta (401) | Aggiungi una volta a mano un contenuto gratuito qualsiasi su fab.com per accettare i termini. |
| Un gioco Prime richiede un account collegato | Apri la pagina del gioco e collega una volta il tuo account di quello store ad Amazon. L’esecuzione successiva ottiene il gioco. |
| Un gioco Prime arriva con un codice | La finestra dell’estensione mostra il codice. Premi **Riscatta**, inseriscilo in quello store, poi premi **Fatto**. |
| Humble Bundle regala un gioco (se l’hai attivato) | Apri la pagina e riscattalo lì; l’estensione lascia a te questo passo. |

### Impostazioni

| Impostazione | Predefinito | Descrizione |
|---|---|---|
| Cosa ottenere? | Ottieni tutti i giochi gratuiti | La scelta conta per Epic, Fab, Steam e GOG. Negli altri store si tratta solo di promozioni, quindi lì le due scelte hanno lo stesso effetto. |
| Esegui all’apertura del browser | Attivato | Avvia tutte le piattaforme insieme pochi secondi dopo l’apertura del browser (o della sua prima finestra). |
| Intervallo di controllo (ore) | 4 | Viene eseguita anche da sola quando inizia una nuova promozione. Tutte le piattaforme vengono eseguite contemporaneamente. |
| Esegui in background | Disattivato | Lavora senza schede, se possibile. Una scheda comunque necessaria resta nel gruppo di schede chiuso e non passa in primo piano. |
| Schede di lavoro | In un solo gruppo di schede | Di norma una scheda si apre solo quando c’è qualcosa da aggiungere, e si chiude subito dopo. Epic Games, Humble Bundle e ciò che è gratis per un periodo limitato su Fab ne hanno sempre bisogno. L’altra scelta è “Senza gruppo”. |
| Porta in primo piano le schede di lavoro | Disattivato | Per impostazione predefinita si aprono in background. Attiva per vedere cosa succede. |
| Epic: DLC e componenti aggiuntivi gratuiti | Attivato | Quelli che richiedono un gioco base che non possiedi vengono saltati e ritentati più tardi. |
| Epic: Numero massimo di elementi del catalogo per esecuzione | 15 | L’arretrato di giochi e DLC gratuiti per sempre viene smaltito a questo ritmo. Valori alti possono spingere Epic a chiedere captcha. |
| Accetta automaticamente le finestre di accordo e conferma | Disattivato | Le finestre della pagina di pagamento (Epic e Fab), come il contratto di licenza di un editore (EULA) o la rinuncia al diritto di recesso UE, vengono accettate per te. Se disattivato, l’estensione si ferma e te lo chiede. |
| Fab: Canale | Tutti (ogni motore / formato) | Scegline uno se vuoi solo contenuti gratuiti per un motore o formato specifico. |
| Steam: Numero massimo di licenze per esecuzione | 20 | Steam permette a un account di aggiungere circa 30 licenze gratuite ogni 1,5 ore; l’estensione resta entro 25 in quel periodo e attende 1 ora se raggiunge il limite. |
| GOG: Ottieni le promozioni | Attivato | GOG chiede in cambio questo: chi ottiene una promozione accetta le e-mail di marketing di GOG e dei suoi partner. Puoi annullare l’iscrizione nel tuo account GOG. |
| itch.io: Risorse, strumenti, fumetti e altro | Disattivato | Aggiunge anche risorse per giochi, strumenti, fumetti, libri e colonne sonore. Se è disattivato, solo giochi. |
| Humble Bundle | Disattivato | Disattivato all’inizio, perché questo sito non consente strumenti automatici; attivarlo è una tua decisione. L’estensione guarda poi la pagina dello store una volta al giorno e ti avvisa quando un gioco è gratis. A riscattarlo ci pensi tu. |

## Sicurezza e privacy

- Non spende denaro: effettua un ordine solo se la pagina di pagamento mostra un totale di 0 o indica che l’articolo non costa nulla.
- Non sblocca contenuti a pagamento e non aggira alcuna protezione. Fa ciò che fanno i pulsanti degli store stessi.
- Sulle pagine degli store legge se hai effettuato l’accesso, il nome del tuo account, ciò che possiedi e il testo delle pagine dei prodotti e di pagamento. Usa queste informazioni solo per riempire la tua libreria e mostrarti il risultato.
- Impostazioni, cronologia e registro restano in questo browser. Nulla viene inviato allo sviluppatore; l’estensione comunica solo con i siti degli store.

I dettagli sono nell’[informativa sulla privacy](../PRIVACY.md) (in inglese).

## Buono a sapersi

- Serve un account per ogni store che usi. Fab funziona con l’account Epic Games, Prime Gaming con un account Amazon che ha Prime. Gli store che non usi si possono disattivare.
- Funziona solo mentre il browser è aperto.
- I cataloghi grandi vengono aggiunti un po’ alla volta, sempre con le promozioni per prime. Steam limita quante licenze un account può aggiungere in poco tempo.
- Un DLC viene saltato se non possiedi il gioco base necessario.
- Su GOG, ottenere una promozione significa accettare le e-mail di marketing dello store e dei suoi partner. Puoi disattivare le promozioni.
- Ciò che è sempre gratuito su itch.io si può solo scaricare, non aggiungere alla libreria.

## Licenza

[GPL-3.0](../LICENSE)

Questo è un progetto indipendente. Non è affiliato a Epic Games, Valve, GOG, IndieGala, Amazon, itch.io o Humble Bundle né approvato da loro. I termini d’uso degli store potrebbero non consentire il riscatto automatico; usi l’estensione a tuo rischio.

Le note per lo sviluppo sono nel [README in inglese](../README.md#development).
