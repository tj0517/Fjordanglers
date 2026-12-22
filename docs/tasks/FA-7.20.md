---
id: FA-7.20
title: Strona „Season two” pod /2027 + dwa zapisy na newsletter z potwierdzeniem mailem
stage: 7
status: done
difficulty: L
model: opus
model_approved:
effort:
agent: fa-web
branch: feat/fa-7.20-season-page
depends_on: [FA-7.19]
blocked_by_questions: []
touches_db: true
touches_prod: false
estimate_h: 10
owner: tj
---

# FA-7.20 — Strona „Season two” (/2027) + zapisy na newsletter

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne
- `docs/03-conventions.md` — konwencje kodu i migracji
- `docs/05-agent-operations.md` §3 — kolejność migracja → kod
- `docs/02-data-model.md`, sekcja „Added in FA-7.20”

## Cel
Jedna strona z planami na 2027, do której prowadzi link z maili świątecznych, z zapisem na newsletter.

Decyzje tj z 22 XII 2026: wygląd zaakceptowany w projekcie; menu i stopka takie jak na całej stronie; tabela
„Pick your month” podana przez tj; „the world” zamiast Europy, bez nazw nowych krajów; 10% dla klientów
pierwszego sezonu jako osobny baner z własnym zapisem; zapis ogólny bez zniżki.

## Zakres
- [x] Strona `/2027` i podgląd `/2027/preview`; wszystkie teksty w `site_pages`, edytowane w panelu („2027 page”)
- [x] Dwa zapisy (`news`, `season_one_crew`) przez `POST /api/newsletter`: limit prób, pułapka na boty, zgoda zapisana słowo w słowo
- [x] Mail z linkiem i strona potwierdzenia z przyciskiem (samo otwarcie linku przez skaner poczty niczego nie zmienia)
- [x] Panel: teksty, włącznik strony, lista zapisów z informacją o rezerwacji z pierwszego sezonu

## Gotowe, gdy
- [x] Strona ukryta albo bez migracji daje 404; włączona w panelu jest widoczna od razu
- [x] Odpowiedź na poprawny zapis jest zawsze taka sama, niezależnie od tego, czy adres jest w bazie
- [x] Baner 10% i jego zapis znikają po dniu ustawionym w panelu
- [x] Uprawnienia i constrainty pokazane na czerwono

## Poza zakresem
- Wysyłka newslettera i przenoszenie potwierdzonych adresów do Resend
- Automatyczne naliczanie 10% w ofercie

## Bramki STOP
- Migracja na prod wyłącznie przez `deploy-db.yml` (`workflow_dispatch`, zatwierdza tj)
- Włączenie strony w panelu: tj

## Weryfikacja
```
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

## Notatki z realizacji
- Kolejność jest dowolna: nowy kod bez migracji daje 404 na `/2027`, migracja bez kodu niczego nie zmienia.
- Zdjęcie na górze i linia rzutu są w kodzie, bo linia jest narysowana pod to jedno zdjęcie.
- 2026-12-22, poprawki po review #312 (gałąź `fix/fa-7.20-acceptance`), decyzje tj:
  - Retencja danych newslettera (AskUserQuestion): „Until they leave” — dane zapisu, także niepotwierdzonego, trzymamy, dopóki osoba jest na liście; usuwamy na prośbę o wypisanie.
  - Szerokość sekcji na `/2027`: blok „Pick your month” ma krawędzie bloku 10% i biletu na każdej szerokości, z wewnętrznym odstępem; zdjęcie na górze zostaje na całą szerokość, reszta wyglądu bez zmian. Jedyny wyjątek od „wygląd /2027 się nie zmienia”.
  - Zapis z podglądu: przy wyłączonej stronie formularze w `/2027/preview` działają jak na stronie publicznej dla admina albo z ważnym podpisanym linkiem z panelu; serwer sprawdza ten sam dostęp co `/2027/preview`. Bez ważnego dostępu nadal 410 i nic się nie zapisuje. Jedyny wyjątek od „przy ukrytej stronie nowe zapisy dostają 410”.
  - Link w mailu działa swoje 7 dni także wtedy, gdy stronę wyłączono w międzyczasie; `/2027` zostaje 404.
  - PR #314 zamyka z review #312: testy zapisu i potwierdzenia na prawdziwej bazie (`packages/db/src/newsletter.test.ts`), testy dostępu do `site_pages` i `newsletter_signups` (`packages/db/src/season-page-access.test.ts`), test zapisu w panelu (`apps/admin/src/tests/season-page-save.test.tsx`), link potwierdzenia przy wyłączonej stronie, akapit o newsletterze w polityce prywatności (zaakceptowany przez tj 2026-12-22), oraz dwa dodatki z 22 XII: szerokość bloku miesięcy i zapis z podglądu.
- 2026-12-22, review #314, decyzje tj:
  - Nazwa miesiąca w „Pick your month” nigdy nie dotyka tabeli (co najmniej 24 px) i ma ten sam rozmiar dla wszystkich miesięcy; rozmiar wyznacza najdłuższa nazwa (September), więc jest mniejsza niż dotąd.
  - „Season one booking” zostaje w panelu przy każdym zapisie, nie tylko na liście crew; polityka prywatności mówi to zdaniem: „We check your address against our bookings to see whether you booked a trip with us in 2026, so that we know who can use the season one crew offer.” Reszta akapitu i data zaakceptowane — STOP o treści polityki zamknięty.
  - Panelu (przełącznik, lista zapisów) tj sprawdza sam na produkcji; agent nie uruchamia `apps/admin`.
- 2026-12-22, odbiór (PR #312 i #314): przyjęte przez tj po obejrzeniu podglądu. Udowodnione: zapis i potwierdzenie na prawdziwej bazie, zapis z podglądu przy wyłączonej stronie i odmowa 410 bez dostępu, link z maila ważny 7 dni po wyłączeniu strony, dostęp do obu tabel z red proofs, równe krawędzie sekcji, nazwy 12 miesięcy bez nachodzenia na tabelę (pomiar 390–1920 px), treść polityki prywatności. Niesprawdzone przed merge'em, sprawdza tj na produkcji: prawdziwa wysyłka maila przez Resend, przełącznik strony i lista zapisów w panelu. Strona /2027 zostaje wyłączona, dopóki tj jej nie włączy.

## Decyzje techniczne
- 2026-12-22 · Przy wyłączonej stronie strona potwierdzenia pokazuje się tylko dla linku w jego 7 dniach (`signupStateOf` zwraca `current`); potwierdzony link starszy niż 7 dni daje wtedy 404 · ściślej z dwóch opcji, nic nie zdradza po terminie · odrzucone: pokazywać „You are on the list” bez końca, jak przy włączonej stronie.
- 2026-12-22 · Teksty dla ważnego linku przy wyłączonej stronie czyta nowa `getSeasonPageTexts()` (service role) · token jest dowodem, jak przy przycisku · odrzucone: otwarcie odczytu ukrytej strony w RLS (zmiana schematu).
- 2026-12-22 · Formularz przekazuje parametr `link` z adresu podglądu do `POST /api/newsletter`; serwer woła `previewAccess()` i `getSeasonPagePreview()` — te same funkcje co `/2027/preview` · jedno miejsce prawdy o dostępie · odrzucone: osobny znacznik „preview” w ciele żądania.
- 2026-12-22 · Zapis z podglądu ma `source_path` `/2027` · token podglądu nie może trafić do bazy, a w panelu wiersz ma wyglądać jak każdy inny · odrzucone: `/2027/preview`.
- 2026-12-22 · „Season one booking” liczy depozyty od 1 I 2026 do 31 XII 2026 (dodana dolna granica) · definicja tj „deposit paid in 2026”; na prod 0 depozytów sprzed 2026, więc dziś bez zmiany wyniku · odrzucone: zostawić bez dolnej granicy.
- 2026-12-22 · Testy przełączające stronę są w dwóch plikach, które nigdy nie biegną naraz (`packages/db/src/season-page-access.test.ts`, potem `apps/admin/src/tests/season-page-save.test.tsx`); test strony potwierdzenia w `apps/web` podmienia tylko `getSeasonPage` · pliki jednego pakietu biegną równolegle, a `apps/web` i `apps/admin` też · odrzucone: blokada w bazie.
- 2026-12-22 · Blok miesięcy: `.year` ma szerokość `.wrap` (`min(1200px, 100% - 40px)`), treść w nim `margin-inline: clamp(20px, 4.5vw, 64px)` · te same krawędzie co blok 10% i bilet · odrzucone: przeniesienie sekcji do `.wrap` w JSX (zmiana struktury bez potrzeby).
- 2026-12-22 · Nazwa miesiąca: od 961 px kolumna nazwy to stałe 40% bloku, odstęp 24 px, rozmiar `min(112px, 40cqi / 5.3)` (September ≈ 5,17 em szerokości) — ten sam dla wszystkich miesięcy, tabela zaczyna się w jednym x; poniżej 961 px nazwa nad tabelą jak na telefonie · rozmiar wynika z miejsca, a nie z nazwy, więc nie skacze między miesiącami · odrzucone: dopasowanie rozmiaru do każdej nazwy (różne rozmiary) i stała kolumna w px (zła na 961–1100).
