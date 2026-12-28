# Panel Inwestora

Statyczna strona z przeglądem siedmiu klas aktywów: trendy, barometr opinii (kupuj / trzymaj / sprzedaj), kierunek notowań, ranking miejsc zakupu oraz część prywatna z własnymi decyzjami.

Strona: https://datadawid-design.github.io/panel-inwestora/

## Jak to działa

- **Bez serwera i bez kluczy.** Całość to pliki HTML, CSS i JavaScript publikowane przez GitHub Pages.
- **Aktualizacja co 24 godziny.** Workflow `.github/workflows/update.yml` uruchamia `updater/update.mjs`, który pobiera notowania z bezpłatnych źródeł publicznych (Yahoo Finance, NBP, CoinGecko, Alternative.me), liczy zmiany i kierunek trendu, zapisuje `data/live.js` i publikuje stronę. Nie korzysta z żadnego modelu językowego ani płatnego API.
- **Opinie i cenniki** w `data/bundle.js` to migawka z 28.12.2026. Nie odświeżają się same; barometr z każdym dniem nadaje im mniejszą wagę.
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
