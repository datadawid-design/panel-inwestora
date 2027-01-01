# Panel Inwestora

Statyczna strona z przeglądem siedmiu klas aktywów: trendy, barometr opinii (kupuj / trzymaj / sprzedaj), kierunek notowań, ranking miejsc zakupu oraz część prywatna z własnymi decyzjami.

Strona: https://datadawid-design.github.io/panel-inwestora/

## iPhone

Otwórz powyższy adres w Safari. Wybierz Udostępnij → Do ekranu głównego → Otwórz jako aplikację www → Dodaj. Ikona „Inwestor” uruchamia panel w osobnym oknie. Do instalacji użyj zwykłego adresu strony, bez fragmentu z hasłem.

Notowania i kontrola tygodniowa nadal powstają na GitHubie, niezależnie od telefonu. Po powrocie do panelu aplikacja sprawdza opublikowane pliki JSON i uwzględnia tylko nowsze dane. Przy braku sieci może skorzystać z kopii strony zapisanej przez przeglądarkę. Datę notowań widać w nagłówku. Po zmianie listy plików w powłoce uaktualnij listę i wersję w `sw.js`.

## Jak to działa

- **Bez serwera i bez kluczy.** Całość to pliki HTML, CSS i JavaScript publikowane przez GitHub Pages.
- **Aktualizacja co 24 godziny.** Workflow `.github/workflows/update.yml` uruchamia `updater/update.mjs`, który pobiera notowania z bezpłatnych źródeł publicznych (Yahoo Finance, NBP, CoinGecko, Alternative.me), liczy zmiany i kierunek trendu, zapisuje `data/live.js` i publikuje stronę. Nie korzysta z żadnego modelu językowego ani płatnego API.
- **Kontrola tygodniowa (co 6+ dni).** Ten sam workflow uruchamia `updater/weekly.mjs`: konsensus analityków spółek (Nasdaq dla USA, BiznesRadar dla GPW — nowe rekomendacje z GPW trafiają do barometru jako opinie), kontrola cenników (czy liczby ze stawki nadal są na stronie cennika; PDF przez `pdftotext`), kontrola adresów opinii i lista nowych publikacji z 7 dni (Google News RSS, bez wpływu na barometr). Wynik: `data/weekly.js`. Bez modelu językowego i bez kluczy; wymuszenie: Actions → Run workflow → „Wymuś kontrolę tygodniową”.
- **Opinie instytucji** (banki, domy maklerskie, stratedzy) w `data/bundle.js` to migawka z 28.12.2026 — ich ocena wymaga przeczytania tekstu, więc automat tylko sprawdza adresy; barometr z każdym dniem nadaje im mniejszą wagę.
- **Część prywatna** (decyzje, kwoty, komentarze osobiste) jest w `data/bundle.js` zaszyfrowana: AES-256-GCM, klucz z hasła przez PBKDF2-SHA256 (600 000 iteracji). Odszyfrowanie odbywa się w przeglądarce; hasła nie ma w repozytorium.

## Ręczne uruchomienie

```bash
node --test updater/test.mjs   # testy
node updater/update.mjs        # pobranie notowań (Node 20+, bez zależności)
python3 -m http.server 8000    # podgląd lokalny
```

Aktualizację można też wywołać w zakładce Actions → „Aktualizacja danych i publikacja” → Run workflow.

## Zastrzeżenie

Materiał informacyjny, nie rekomendacja inwestycyjna. Szczegóły wzorów i ograniczeń: `updater/README.md` oraz zakładka „Metoda i jakość” na stronie.
