# iMessage → Import (na Macu)

Skrypt czyta bazę Wiadomości na Twoim Macu **tylko do odczytu** i zapisuje jeden plik. Z niczym się nie
łączy i nie potrzebuje żadnych haseł ani kluczy.

1. Daj Terminalowi dostęp do dysku: Ustawienia systemowe → Prywatność i ochrona → Pełny dostęp do dysku →
   włącz **Terminal**, potem zamknij go i otwórz ponownie.
2. W Terminalu, w katalogu repo:

   ```
   python3 scripts/imessage/export.py --out ~/Desktop/imessage-export.json
   ```

   Skrypt wypisze tylko liczbę rozmów i wiadomości. Jeśli Mac zaproponuje instalację narzędzi dewelopera, zgódź się i powtórz.
3. W panelu: Bot settings → Import → wgraj `imessage-export.json`.
4. Usuń plik z Biurka (są w nim wszystkie Twoje rozmowy) i wyłącz Terminalowi dostęp z kroku 1.

Plik zawiera **wszystkie** rozmowy z iMessage i SMS, także prywatne. Ze zdjęć i głosówek jest w nim tylko
ślad, że były. Ponowne wgranie nowszego pliku dodaje tylko nowe wiadomości.
