# Character Sheet: Druckansicht (PDF über den Browserdruck)

Umfang: kleine Änderung. Status: freigegeben am 2026-12-22.

## Ziel

Ein fertig ausgefüllter Charakterbogen auf Papier, den man am Spieltisch mit dem Stift weiterführt.
Als PDF sichert man ihn über den Druckdialog des Browsers.

**Vom Nutzer entschieden:** Einsatz am Tisch mit Stift; eigene Druckansicht mit Browserdruck.
Alles andere hier ist ein Vorschlag.

**Nicht-Ziele:** ausfüllbare PDF-Felder, direkter `.pdf`-Download, Regeltexte zu Zaubern und Features, Porträt, Layout-Optionen.

**Misslungen wäre es, wenn** Werte vom Sheet abweichen, Text abgeschnitten wird oder der Bogen am Tisch zu klein zum Beschreiben ist.

## Ansätze

1. **Eigene Druckansicht plus Browserdruck (gewählt).** Keine neue Abhängigkeit, durchsuchbarer Text, nutzt vorhandene Print-Styles. Dafür ein Klick mehr und leichte Unterschiede je Browser.
2. **PDF per Library.** Ein Klick und überall gleiches Layout, aber neue Abhängigkeit und Positionierung von Hand.
3. **Fertiges Formular-PDF befüllen.** Verworfen: feste Feldzahl passt nicht zu Multiclass und langen Zauberlisten, das offizielle Formular ist geschützt.

## Bedienung

- Neuer Button „Print Character“ (Drucker-Icon) in der Toolbar neben „Save Character to File“. Oberfläche und Bogen sind englisch wie der Rest der Seite.
- Klick baut den Bogen und öffnet den Druckdialog. Nach dem Drucken wird er wieder entfernt.
- Der Seitentitel ist währenddessen der Charaktername, damit der Browser ihn als Dateinamen vorschlägt.
- Funktioniert auch, während der Builder offen ist.

## Inhalt

**Kern:** Name, Klassen und Level, Spezies, Hintergrund; Attribute, Saves, Skills mit Übungsmarkern; AC, Initiative, Speed, Proficiency Bonus, Passive Perception, HP-Maximum; Angriffe; Ressourcen; Resistenzen, Immunitäten, Sinne.

**Features und Besitz:** Feature- und Feat-Namen nach Quelle, Proficiencies und Sprachen, Inventar mit Menge, Münzen, eigene Notizen und freie Linien.

**Zauber (nur mit Zaubern oder Slots):** Save DC und Angriff je Quelle, Slots je Grad, Liste mit Name, Zeit, Reichweite, Concentration/Ritual/Material und Quelle.

**Leer für den Stift:** aktuelle und temporäre HP, Hit Dice, Death Saves, Inspiration, Exhaustion, Slots, Ressourcen, Free Casts, Conditions. Ressourcen mit vielen Punkten bekommen ein Schreibfeld statt Kreisen.

**Mit aktuellem Stand gedruckt:** vorbereitete Zauber (gefüllter Kreis), Münzen und Inventar.

**Ohne vorübergehende Effekte:** Im Sheet eingeschaltete Effekte wie Rage verändern die gedruckten Werte nicht.

## Technik

- Neues Modul `js/charactersheet/charactersheet-ui-print.js`: baut aus `ctx` reines, nicht interaktives HTML.
- `ctx` kommt aus `CharacterSheetUi.pGetCtx`, berechnet auf einer Kopie des States ohne `effectsActive`. Der gespeicherte Charakter wird nie verändert.
- Neues SCSS-Include `scss/includes/charactersheet-print.scss` im Charactersheet-Bundle. Der Bogen ist am Bildschirm unsichtbar; im Druck ist nur er sichtbar.
- A4 hoch, schwarz auf weiß, auch im Night Mode. Lange Listen laufen auf weitere Seiten; Zeilen und Boxen werden nicht zerschnitten.
- Alle Nutzertexte werden escaped.

## Prüfung

Im Browser als PDF gerendert und angesehen: Kämpfer Level 1, Multiclass-Caster auf hohem Level, leerer Charakter, Night Mode, Sonderzeichen im Namen. Dazu ESLint und Stylelint. Keine Unit-Tests, da sie für das Character Sheet bewusst entfernt wurden (`55f8f3e`).

## Dem Umsetzer überlassen

Genaue Abstände, Schriftgrößen und Spaltenbreiten, solange alles lesbar und beschreibbar bleibt.
