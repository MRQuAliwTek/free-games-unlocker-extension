<p align="center"><img src="../store/promo-large-1400x560.png" alt="Free Games Unlocker"></p>

# Free Games Unlocker

[English](../README.md) · [Türkçe](README.tr.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · [Español](README.es.md) · [Italiano](README.it.md) · [Português (Brasil)](README.pt-BR.md) · [Русский](README.ru.md) · **Polski** · [日本語](README.ja.md) · [한국어](README.ko.md) · [简体中文](README.zh-CN.md)

Free Games Unlocker automatycznie zapełnia twoją bibliotekę tym, co rozdają Epic Games Store, Fab, Steam, GOG, IndieGala i Prime Gaming. Nie musisz już co tydzień sprawdzać sześciu sklepów i klikać każdej oferty.

<p align="center">
  <img src="../store/screenshots/pl/1-one-button.png" width="49%" alt="">
  <img src="../store/screenshots/pl/2-automatic.png" width="49%" alt="">
  <img src="../store/screenshots/pl/4-no-cost.png" width="49%" alt="">
  <img src="../store/screenshots/pl/3-settings.png" width="49%" alt="">
</p>

## Co jest dodawane

- **Epic Games Store**: cotygodniowe i codzienne darmowe gry oraz gry i DLC darmowe na stałe
- **Fab**, sklep z assetami do Unreal Engine i innych silników: oferty czasowe i wszystkie pozostałe assety, które nic nie kosztują
- **Steam**: gry i DLC rozdawane podczas promocji, które zostają u ciebie na zawsze, oraz gry free-to-play
- **GOG**: rozdania i gry, które zawsze nic nie kosztują
- **IndieGala**: gry, które tam są rozdawane
- **Prime Gaming**: gry dołączone do członkostwa Amazon Prime, jeśli je masz

Domyślnie dodawane jest wszystko, co nic nie kosztuje. Z czasem mogą to być tysiące pozycji. Jeśli chcesz tylko czasowych rozdań, wybierz to w ustawieniach.

## Jak to działa

- Rozszerzenie korzysta z kont zalogowanych już w tej przeglądarce. Nigdy nie prosi o hasło i go nie odczytuje.
- Uruchamia się po otwarciu przeglądarki, potem co kilka godzin i gdy zaczyna się nowe rozdanie. Po instalacji otwiera się strona z informacją, z czego korzysta rozszerzenie; pierwsze uruchomienie następuje po wyrażeniu zgody.
- Sklepy są obsługiwane jednocześnie w kartach w tle. Jeden przycisk uruchamia lub zatrzymuje wszystko.

## Instalacja

1. Pobierz to repozytorium (**Code → Download ZIP**) i rozpakuj je do folderu, który zachowasz. Przeglądarka wczytuje z niego rozszerzenie, więc później go nie przenoś ani nie usuwaj.
2. Otwórz `chrome://extensions` (w Edge `edge://extensions`) i włącz **Tryb dewelopera**.
3. Kliknij **Załaduj rozpakowane** i wskaż folder, w którym jest `manifest.json`.
4. W tej samej przeglądarce zaloguj się do sklepów, z których korzystasz: [Epic Games Store](https://store.epicgames.com/login), [Fab](https://www.fab.com/), [Steam](https://store.steampowered.com/login/), [GOG](https://www.gog.com/en/#openlogin), [IndieGala](https://www.indiegala.com/login), [Prime Gaming](https://luna.amazon.com/claims/home).
5. Strona ustawień otworzy się sama i wyjaśni, z czego korzysta rozszerzenie. Kliknij **Zgadzam się, uruchom**, a zacznie się pierwsze uruchomienie.

Rozszerzenie działa w Chrome, Edge i innych przeglądarkach Chromium od wersji 116. Nazwy przycisków mogą się nieco różnić zależnie od przeglądarki.

Aby zaktualizować, zastąp pliki w folderze nowymi i kliknij przycisk ponownego ładowania (↻) na stronie rozszerzeń.

## Obsługa

- Dalej wszystko dzieje się samo. Kliknij ikonę rozszerzenia, aby zobaczyć, co jest teraz za darmo, co zostało dodane i kiedy będzie następne sprawdzenie.
- **Uruchom wszystko** / **Zatrzymaj wszystko** steruje wszystkimi sklepami naraz, a **Uruchom** / **Zatrzymaj** obok sklepu tylko nim. **Wstrzymaj** wyłącza automatyczne uruchomienia.
- W ustawieniach, w części „Co pobierać?”, wybierasz wszystko, co darmowe, albo tylko czasowe rozdania. Możesz też wyłączać sklepy, zmienić częstotliwość sprawdzania i ustawić limity na jedno uruchomienie.
- Rozszerzenie jest dostępne w 44 językach. Używa języka przeglądarki; inny możesz wybrać w ustawieniach.

### Gdy cię potrzebuje

Rozszerzenie nie rozwiązuje captchy i nie wpisuje haseł. Zatrzymuje się, pokazuje **!** na swojej ikonie i wysyła powiadomienie.

| Co się stało | Co zrobić |
|---|---|
| Sklep wymaga zalogowania | Zaloguj się. Następne uruchomienie samo podejmie pracę. |
| Captcha na stronie kasy | Kliknij powiadomienie i rozwiąż ją w karcie. Zamówienie będzie tam kontynuowane; rozszerzenie czeka 10 minut. |
| Umowa licencyjna lub okno potwierdzenia | Zaakceptuj je w karcie albo włącz automatyczną akceptację w ustawieniach (domyślnie wyłączona). |
| PIN kontroli rodzicielskiej | Wpisz go w karcie. |
| Sprawdzanie przeglądarki („Jeszcze chwila…”) | Rozszerzenie czeka około minuty. Jeśli strona nie przejdzie dalej, otwórz raz sklep i dokończ sprawdzanie. |
| Fab odmawia dodania (401) | Dodaj raz ręcznie dowolną darmową treść na fab.com, aby zaakceptować warunki. |
| Gra z Prime wymaga połączonego konta | Otwórz stronę gry i połącz raz swoje konto w tamtym sklepie z kontem Amazon. Następne uruchomienie odbierze grę. |
| Gra z Prime przychodzi z kodem | Okno rozszerzenia pokazuje kod. Kliknij **Zrealizuj**, wpisz kod w tamtym sklepie, a potem kliknij **Gotowe**. |

### Ustawienia

| Ustawienie | Domyślnie | Opis |
|---|---|---|
| Co pobierać? | Pobieraj wszystkie darmowe gry | Wybór dotyczy wszystkich sklepów. IndieGala i Prime Gaming mają tylko rozdania, więc tam obie opcje działają tak samo. |
| Uruchamiaj po otwarciu przeglądarki | Wł. | Uruchamia wszystkie platformy razem kilka sekund po otwarciu przeglądarki (lub jej pierwszego okna). |
| Odstęp sprawdzania (godziny) | 4 | Uruchamia się też samo, gdy zaczyna się nowe rozdanie. Platformy działają jednocześnie w osobnych kartach. |
| Pokazuj karty robocze na pierwszym planie | Wył. | Domyślnie otwierają się w tle. Włącz, aby obserwować, co się dzieje. |
| Epic: Darmowe DLC i dodatki | Wł. | Te, które wymagają gry podstawowej, której nie masz, są pomijane i ponawiane później. |
| Epic: Maksymalna liczba pozycji katalogu na uruchomienie | 15 | Zaległość stale darmowych gier i DLC jest przerabiana w tym tempie. Wysokie wartości mogą sprawić, że Epic zacznie prosić o captchę. |
| Automatycznie akceptuj okna umów i potwierdzeń | Wył. | Okna w kasie (Epic i Fab), takie jak umowa licencyjna wydawcy (EULA) czy unijna rezygnacja z prawa odstąpienia, są akceptowane za ciebie. Gdy wyłączone, rozszerzenie zatrzymuje się i pyta cię. |
| Fab: Kanał | Wszystkie (każdy silnik / format) | Wybierz, jeśli chcesz darmowe treści tylko dla określonego silnika / formatu. |
| Steam: Maksymalna liczba licencji na uruchomienie | 20 | Steam pozwala kontu dodać około 30 darmowych licencji na 1,5 godziny; rozszerzenie nie przekracza w tym czasie 25 i czeka 1 godzinę, gdy osiągnie limit. |
| GOG: Odbieraj rozdania | Wł. | GOG oczekuje czegoś w zamian: kto odbiera rozdanie, zgadza się na e-maile marketingowe od GOG i jego partnerów. Z e-maili możesz zrezygnować na swoim koncie GOG. |

## Bezpieczeństwo i prywatność

- Nie wydaje pieniędzy: składa zamówienie tylko wtedy, gdy kasa pokazuje sumę 0 lub informuje, że produkt nic nie kosztuje.
- Nie odblokowuje płatnych treści i nie obchodzi żadnych zabezpieczeń. Robi to samo, co przyciski samych sklepów.
- Na stronach sklepów odczytuje stan logowania, nazwę konta, to, co masz, oraz tekst stron produktów i kasy. Używa tego tylko do uzupełniania twojej biblioteki i pokazywania ci wyniku.
- Ustawienia, historia i dziennik zostają w tej przeglądarce. Nic nie jest wysyłane do twórcy; rozszerzenie łączy się tylko ze stronami samych sklepów.

Szczegóły są w [polityce prywatności](../PRIVACY.md) (po angielsku).

## Warto wiedzieć

- Potrzebujesz konta w każdym sklepie, z którego korzystasz. Fab działa na koncie Epic Games, a Prime Gaming na koncie Amazon z Prime. Sklepy, z których nie korzystasz, możesz wyłączyć.
- Działa tylko wtedy, gdy przeglądarka jest otwarta.
- Duże katalogi są dodawane stopniowo, a rozdania zawsze najpierw. Steam ogranicza liczbę licencji, które konto może dodać w krótkim czasie.
- DLC jest pomijane, jeśli nie masz potrzebnej gry podstawowej.
- W GOG odebranie rozdania oznacza zgodę na e-maile marketingowe od sklepu i jego partnerów. Rozdania możesz wyłączyć.

## Licencja

[GPL-3.0](../LICENSE)

To niezależny projekt. Nie jest powiązany z Epic Games, Valve, GOG, IndieGala ani Amazon i nie ma ich poparcia. Regulaminy sklepów mogą nie zezwalać na automatyczne odbieranie; korzystasz z rozszerzenia na własne ryzyko.

Informacje dla programistów są w [angielskim README](../README.md#development).
