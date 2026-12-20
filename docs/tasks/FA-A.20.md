---
id: FA-A.20
title: Nowe fazy zapytań w silniku (New, Collecting info, Waiting guide, Offer presented, Awaiting payment, Paid, Completed, Lost, Cancelled, Postponed)
stage: A
status: done
difficulty: L
model: opus
model_approved:
effort: high
agent: fa-core
branch: feat/fa-a.20-inquiry-phases
depends_on: [FA-A.05]
blocked_by_questions: []
pipe: A
pr: 274, 276
conflicts_with: [FA-A.06]
touches_db: true
touches_prod: true
estimate_h: 8
owner: tj
---

# FA-A.20 — Nowe fazy zapytań

## Kontekst — przeczytaj przed startem
- `CLAUDE.md` — reguły nienegocjowalne (strażnik przy każdej mutacji; zdarzenie przy każdej zmianie stanu; pieniądze w centach)
- `docs/01-architecture.md` §4 (maszyna stanów), `docs/03-conventions.md`, `docs/05-agent-operations.md`
- `@fa/core` po FA-A.05: `inquiries/state.ts` (`STATUSES`, tabela przejść, `transition()`), `inquiries/history.ts`, `events/*`
- ograniczenie `inquiries_status_check` i wszystkie miejsca w kodzie i widokach SQL czytające `inquiries.status` (stary panel, metryki, cron `offer-sla`)

Nie zgaduj tego, czego nie ma w tych plikach. Brakujące informacje zgłoś, zamiast wymyślać.

## Cel
Fazy zapytań w silniku mówią to, co tj chce widzieć: czy klient w ogóle odpisał, czy zbieramy informacje, czy czekamy na przewodnika. Odłożone zapytania znikają z widoku i wracają w dniu, który podał klient.

## Jak to ma wyglądać
Fazy ustalone przez tj 17.12, nazwy na ekranie i przejścia 19.12:
| Faza | Znaczenie |
|---|---|
| New | klient jeszcze nie odpisał (nawet jeśli FA już napisało) |
| Collecting info | klient odpisał, zbieramy dane (zastępuje Qualifying) |
| Waiting guide | czekamy na przewodnika |
| Offer presented | klient ma ofertę |
| Awaiting payment | link wysłany |
| Paid | zaliczka zapłacona |
| Completed | wyjazd się odbył |
| Lost, Cancelled | koniec |
| Postponed | klient wróci w podanym terminie |

**Przejścia (O-66, zatwierdzone):**
- New → Collecting info samo, po pierwszej wiadomości klienta (mail lub WhatsApp); ręcznie także New → Waiting guide.
- Collecting info, Waiting guide i Offer presented przechodzą między sobą w obie strony.
- Awaiting payment tylko z Offer presented, z powrotem do tych trzech. Paid tylko z Awaiting payment. Completed tylko z Paid.
- Postponed z każdej fazy przed zapłatą, zawsze z datą; powrót do fazy sprzed odłożenia.
- Lost i Cancelled z każdej fazy oprócz Completed. Lost wraca do trzech środkowych faz. Completed i Cancelled są końcowe.

**Przekazanie** przestaje być fazą: to ptaszek „przekazane” z osobą i czasem, stawiany dzisiejszym przyciskiem po wymianie kontaktów. Completed można ustawić bez ptaszka.

**Klient pisze, gdy zapytanie jest Postponed:** faza i data się nie zmieniają, zapytanie dostaje oznaczenie „klient napisał”. Przywraca je człowiek.

**Stary panel:** nowe nazwy faz i ptaszek. Przycisku odkładania tu nie ma, dochodzi w nowym panelu (FA-A.23).

## Zakres
- [ ] Odczyt stanu: liczba zapytań per status na prod (SELECT), lista miejsc czytających `status`.
- [ ] Migracja: nowa wartość, ptaszek przekazania z osobą i czasem, data powrotu, faza sprzed odłożenia i oznaczenie „klient napisał” dla Postponed.
- [ ] Mapowanie wierszy, z liczbami przed i po: `handed_over` → Paid + ptaszek; New z wiadomością klienta → Collecting info; Collecting info bez wiadomości klienta → New.
- [ ] `transition()` z nową tabelą przejść; zdarzenia jak dziś.
- [ ] New → Collecting info przy pierwszej przychodzącej wiadomości klienta (w silniku, nie w UI), niezależnie od tego, czy bot wcześniej odpisał.
- [ ] Stary panel, metryki i cron `offer-sla` dalej działają (etykiety, filtry, listy statusów).

## Gotowe, gdy
- [ ] Red proof: przejście spoza tabeli → błąd, brak zapisu i brak zdarzenia. To samo dla Postponed bez daty.
- [ ] Test: wiadomość klienta w fazie New → Collecting info, zdarzenie z `actor_kind` systemowym; mail i WhatsApp.
- [ ] Test: Postponed → powrót do fazy sprzed odłożenia; wiadomość klienta w Postponed nie zmienia fazy ani daty i ustawia oznaczenie.
- [ ] Test: Paid → Completed bez ptaszka przechodzi; przycisk przekazania stawia ptaszek i nie zmienia fazy.
- [ ] Liczby per status przed i po migracji na lokalnych danych syntetycznych zgodne z mapowaniem (wklejone).
- [ ] Typecheck/lint/test/build zielone; `db reset`, `db diff --local` czyste.

## Poza zakresem
- AI ustawiające fazę → FA-A.21. Lista → FA-A.22. Przycisk odkładania i wyświetlenie oznaczenia „klient napisał” → FA-A.22/A.23. Przypomnienia o Postponed → FA-A.25.

## Bramki STOP
- `db push` na prod wyłącznie przez `deploy-db.yml` (zatwierdza tj); kolejność migracja → kod decyduje tj.
- Migracja danych na prod: liczby przed/po do akceptacji tj przed `db push`.

## Weryfikacja
```
pnpm turbo run typecheck lint test build
supabase db reset && supabase db diff --local
```

## Decyzje techniczne
- 2026-12-19 · Wartość `qualifying` zostaje w bazie, zmienia się tylko etykieta na „Collecting info” · historia zdarzeń i metryki się nie rozjeżdżają · odrzucono: nową wartość w bazie.
- 2026-12-19 · `handed_over` zostaje na razie dozwolone w ograniczeniu bazy, choć kod go już nie ustawia · stara wersja strony działa między migracją a wdrożeniem · odrzucono: usunięcie wartości w tej samej migracji.
- 2026-12-19 · Start po merge'u FA-A.06 · oba zadania zmieniają `auto-send.ts` i webhook `email-inbound`.
- 2026-12-19 · Kryterium „na lokalnej kopii” zmienione na dane syntetyczne · danych osobowych z produkcji nie kopiujemy.
- 2026-12-19 · Numer migracji 20261219150000 · FA-A.11 (20261219140000) weszła na produkcję pierwsza, a `db push` odrzuca starszy numer · odrzucono: `--include-all` w workflow.
- 2026-12-19 · Przesunięcie wierszy nie zmienia `updated_at` · ekran finansów datuje nim deal bez daty oferty · odrzucono: zwykły UPDATE z wyzwalaczem.
- 2026-12-19 · Data, faza sprzed odłożenia i oznaczenie istnieją tylko w `postponed` i pilnuje tego baza · nikt nie zostawi starej daty na przywróconym zapytaniu · odrzucono: kontrolę tylko w kodzie.
- 2026-12-19 · `handed_over` czytane przez `canonicalStatus()` jako `paid` · wiersz zapisany starym kodem nie psuje ekranu · odrzucono: osobną fazę z etykietą.
- 2026-12-19 · Oznaczenie „klient napisał” ma własne zdarzenie `inquiry.client_wrote_while_postponed` · każda zmiana stanu zostawia zdarzenie w tym samym kroku · odrzucono: poleganie na `message.received`, którego dopinanie wiadomości nie zapisuje.
- 2026-12-19 · Data powrotu: prawdziwa data, dziś lub później · data z przeszłości to literówka · odrzucono: dowolny tekst daty.
- 2026-12-19 · W Postponed oferty i linku do zapłaty nie zmienia się, dopóki zapytanie nie wróci · link wysłany z fazy przed Awaiting payment nie prowadziłby do Paid · odrzucono: pozostawienie przycisków bez skutku.
- 2026-12-19 · Webhook WhatsApp zapisuje pustą listę załączników zamiast `null` · baza odrzucała każdą dopasowaną wiadomość tekstową, więc faza nie mogła się zmienić · odrzucono: osobne zadanie.

## Notatki z realizacji
- 2026-12-17, tj: lista faz jak w tabeli; handed over to powiadomienie + ptaszek; Odłożone schowane, przypomnienie w dniu podanym przez klienta.
- 2026-12-19, tj: zatwierdzone przejścia (O-66), nazwy „Collecting info” i „Postponed”; wiadomość klienta w Postponed tylko oznacza zapytanie; Completed bez ptaszka dozwolone; stare wpisy New i Collecting info wyrównujemy w obie strony do wiadomości w systemie; odkładanie dopiero w nowym panelu.
- 2026-12-19, tj: ptaszek przekazania dostają także zapytania już Completed albo Paid, które mają zapisane przekazanie w historii; fazy bez zmian.
- 2026-12-19, tj: klient płaci, gdy zapytanie odłożono z Awaiting payment → samo wraca do Awaiting payment i przechodzi na Paid, oba kroki w historii, data powrotu znika.
- 2026-12-19, tj: Postponed nie liczy się w finansach (otwarte deale, możliwy przychód) ani w liczniku aktywnych w Pipeline; wraca po przywróceniu.
- 2026-12-19, tj: zgoda na migrację na produkcji po pokazaniu liczb (5 Handed over → Paid z ptaszkiem, 5 Qualifying → New, 0 New → Collecting info, 3 bez zmian).
- 2026-12-19, tj zaakceptował ekrany na podglądzie na żywo.
- 2026-12-19, odbiór: PR #274 i #276, 6 z 6 kryteriów udowodnione, liczby na produkcji potwierdzone odczytem, ekrany przyjęte przez tj na podglądzie.
