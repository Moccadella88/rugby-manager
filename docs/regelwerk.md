# Regelwerk Rugby-Manager

Stand: 17.12.2026 · Arbeitsfassung, maßgeblich ist der Originaltext von World Rugby

Grundlage des Spiels sind die Laws of the Game von World Rugby, Ausgabe 2026, mit allen 21 Laws. Jede Regel wird auf eine von drei Arten umgesetzt: als feste Regel, als Würfelprobe oder als bewusste Vereinfachung.


**Teamnamen in Texten:** Im Spiel heißen die Teams nach ihren Trikotfarben: Rot (dein Team) und Weiß (Gegner). Intern und in dieser Beschreibung steht weiter Heim und Gast.

**Angriff von Weiß:** Die KI wählt abwechselnd Pick-and-Go, Pod am Ruck, Pod weiter draußen (auch mit Pop-Pass im Pod), erste Linie, Innencenter oder außen. Pods bilden sich aus Stürmern, die nah beieinanderstehen, auch weit vom Ruck entfernt. Der Ball geht über höchstens zwei Stationen zum Läufer, und jeder Pass überspielt höchstens einen Mitspieler.

**Echtzeit statt Beamen:** Nach einem Ruck oder Maul laufen alle nur so weit, wie sie in einer Phase schaffen. Wer zu weit weg steht, kann nicht angespielt werden und fehlt im Pod. In den Ruck darf nur eintreten, wer auf der eigenen Seite (onside) steht; wer im Abseits steht, hilft dort nicht mit.
## Grundprinzipien

- **Feste Regel:** Das Spiel prüft sie automatisch und lässt nichts anderes zu, zum Beispiel keinen Vorpass, die Gasse 5 bis 15 m von der Seitenlinie oder den Gegner 10 m zurück beim Straftritt.
- **Würfelprobe:** Ist der Ausgang offen, entscheidet eine Probe. Form: W6 + Spielerwert(e) gegen W6 + Gegenwert(e) oder gegen einen festen Mindestwert. Für jede Situation ist festgelegt, wer bei Gleichstand gewinnt.
- **Vereinfachung:** Regeln, die für einen Manager kaum Entscheidungen bringen (Kleidung, Ball), bleiben Text. Was vereinfacht ist, steht beim jeweiligen Law.
- **Schiedsrichter als Probe:** Fouls passieren nicht nach Lust des Spielers, sondern über Disziplin-Proben. Der Schiedsrichter entscheidet so, wie Law 7 es verlangt: Vorteil gibt es nur, wenn er klar und echt ist.
- **Fairness:** Gewürfelt wird nur auf dem Server, mit festem Startwert (Seed). Jedes Spiel lässt sich damit exakt nachspielen.
- **Spielfeld im Modell:** 100 × 70 m plus 10 m Malfeld je Seite. Alle Positionen werden in Metern gespeichert.
- **Zeit im Modell:** Ein Zug ist eine Phase. Die Umrechnung in Spielminuten ist noch offen (siehe Law 5). Pro Spiel gibt es Wind mit 4 bis 34 km/h und fester Richtung. Er versetzt jeden Kick, bei 30 km/h auf 40 m um etwa 10 m.

## Spielerwerte

Neun Grundwerte und zwei abgeleitete Werte beschreiben jeden Spieler. Grundwerte liegen bei 0 bis 3, nur Tempo wird in Metern pro Zug gemessen.

| Wert | Bereich | Wirkt in |
| --- | --- | --- |
| Tempo | 6–10 m/Zug | Laufweite, Nachsetzen, Unterstützung |
| Kraft | 0–3 | Durchbruch, Tackling, Passweite, Gedränge |
| Tackletechnik | 0–3 | Tackling, Abwehr eines Side-Steps |
| Side-Step | 0–3 | Ausweichen beim Kontakt |
| Passen | 0–3 | Passprobe (jeder Pass hat zusätzlich +1,5 Grundsicherheit, Profis lassen nur wenige Pässe fallen), Passweite, Einwurf in der Gasse |
| Kicken | 0–3 | Kickprobe, Kickweite, Tor- und Erhöhungskicks |
| Ballsicherheit | 0–3 | Pass annehmen, Nachfassen nach misslungenem Fang |
| Fangen | 0–3 | Hohe Bälle, Mark, Springer in der Gasse |
| Disziplin (geplant) | 0–3 | Senkt das Risiko, ein Foul zu begehen |
| Größe | cm | Springer in der Lineout: ab 194 cm +1, ab 200 cm +2 |
| Gewicht | kg | Gesamtgewicht der Packung (Nr. 1–8) im Scrum |
| Form | 1–10 | Wird im Aufstellungsmenü angezeigt, wirkt noch nicht auf die Proben |
| Passweite (abgeleitet) | 12–33 m | 12 m + 5 × Passen + 2 × Kraft |
| Kickweite (abgeleitet) | 18–48 m | 18 m + 10 × Kicken, +15 m bei Frei- und Straftritt |

Im Managerteil steigen die Werte durch Training und Erfahrung. Ab einer Stufe 4 und höher wären Weltklasse-Spieler möglich, ohne die Formeln zu ändern.

## Laws 1–6: Rahmen des Spiels

Diese Laws legen den Rahmen fest. Im Match sind sie meist feste Regel oder Teil des Managerteils.

| Law | Kern der Regel | Umsetzung im Spiel |
| --- | --- | --- |
| 1 Spielfeld | Spielfeld 94–100 m lang, 68–70 m breit; Linien bei 22 m, 10 m und 5/15 m von der Seitenlinie | Feste Maße 100 × 70 m, 10 m Malfeld. Stadien könnten später eigene Maße innerhalb der Spanne bekommen. |
| 2 Ball | Größe und Gewicht des Balls | Keine Mechanik. |
| 3 Mannschaft | Höchstens 15 Spieler auf dem Feld, bei Länderspielen bis zu 8 Ersatzspieler | Managerteil: Spieltagskader 15 + 8, Wechsel während des Spiels. |
| 4 Kleidung | Trikot, Schuhe, Schutzausrüstung | Nur Optik (Trikots, Vereinsfarben). |
| 5 Zeit | 2 × 40 Minuten plus Nachspielzeit, Pause bis 15 Minuten | Spieluhr: Jede Phase verbraucht Spielzeit, Standardsituationen mehr. |
| 6 Offizielle | Schiedsrichter, Linienrichter, TMO | Schiedsrichter-Proben bei Fouls; TMO-Prüfung bei knappen Versuchen. |

## Laws 7–8: Vorteil und Punkte

Vorteil beim Straftritt läuft lange: erst nach 30 m erlaufenem Raumgewinn ist er vorbei. Der Schiedsrichter sagt das an: „Vorteil vorbei - Penalty“ (oder „- Scrum“) mit dem Grund, damit klar ist, welche Sanktion entfällt. Das gilt auch, wenn während des Vorteils ein Try fällt. Bringt er nichts, gibt es den ursprünglichen Straftritt mit allen Optionen (Kick aufs Tor, Kick to Touch, Antippen und laufen, Scrum).

**Vorteil (Law 7).** Nach World Rugby muss der Vorteil klar und echt sein, eine bloße Gelegenheit reicht nicht. Umsetzung:

- Nach jedem Foul, bei dem ein Spielfluss möglich ist, läuft Vorteil: hohes Tackling mit Durchbruch, Hände im Ruck, Eingreifen aus dem Abseits, einbrechende Packung im Scrum. Das gilt für Heim und Gast.
- Der Vorteil ist erst vorbei, wenn das Team ab der Stelle des Fouls 30 m Raum erlaufen hat. Gekickte Meter zählen nicht.
- Verliert das Team vorher den Ball, geht es zurück zum Straftritt an der Stelle des Fouls. Dazu zählt auch ein Kick, nach dem der Gegner den Ball bekommt (Fang, Lineout nach Kick ins Aus, Drop-out), sowie Ruck-Verlust und Knock-on.
- Stoppt das Foul den Angriff sofort (das Tackling gelingt), gibt es direkt den Straftritt.
- **Bestätigen:** Bekommt Weiß einen Penalty oder Free Kick, zeigt die Aktionsleiste den Grund. Das Spiel geht erst weiter, wenn du mit „Verstanden, weiter“ bestätigst.
- **Grund:** Jeder Straftritt und jede Karte beschreibt, was passiert ist und welche Regel es verbietet. Der Grund steht im Spielprotokoll und beim Penalty oben in der Aktionsleiste, z. B. „Grund: Gast spielt den Ball im Ruck mit den Händen (Law 15)“.

**Punkte (Law 8).**

| Wertung | Punkte | Umsetzung |
| --- | --- | --- |
| Versuch | 5 | Ablage im gegnerischen Malfeld |
| Erhöhung | 2 | Kick in Linie mit der Ablagestelle: Mindestwert 4 + 1 je 9 m Abstand zur Feldmitte. Wer zum Try durchbricht, läuft im Malfeld noch Richtung Mitte und legt ab, sobald ein Gegner auf 3 m herankommt (oder er vor den Stangen ist) |
| Straftritt aufs Tor | 3 | W6 + Kicken gegen Mindestwert nach Entfernung und Winkel |
| Drop-Goal | 3 | Aus dem offenen Spiel, nicht direkt aus einem Freitritt |
| Straf-Versuch | 7 | Ohne Erhöhung (geplant) |

## Law 9: Foul Play und Karten

Fouls entstehen über Disziplin-Proben in Tackling und Ruck. Die Folge ist ein Straftritt, bei schweren Fouls zusätzlich eine Karte.

**Wann ein Foul entsteht**

- **Ruck:** Pro Ruck hat jedes Team eine Foul-Chance von 1 zu 16 (Abseits, Hände im Ruck). Später senkt der Wert Disziplin diese Chance.
- **Tackling:** Würfelt der Verteidiger eine natürliche 1, prüft der Schiedsrichter auf ein zu hohes Tackling (Foul in 40 % dieser Fälle, davon 35 % mit Gelber Karte). Laut Law 14 müssen Tacklings unter der Sanktionslinie bleiben: Schulter im Profibereich, Brustbein oder Taille im Breitensport.
- **Nur bei echten Tacklings:** Ein Side-Step-Duell entscheidet nur, ob der Ballträger vorbeikommt. Daraus folgt keine Strafe. Geprüft wird nur das Tackling im Kraft-Duell.
- **Karte erst bei Unterbrechung (Law 7):** Läuft nach dem Foul Vorteil, zeigt der Schiedsrichter die Gelbe Karte erst beim nächsten toten Ball (Straftritt, Gedränge, Gasse, Kick-off, Drop-out), nie während einer laufenden Aktion.
- **Absichtlicher Knock-on (geplant):** Straftritt statt Gedränge.

**Karten**

| Karte | Regel bei World Rugby | Umsetzung im Spiel |
| --- | --- | --- |
| Gelb | Meist 10 Minuten Spielzeit; die zweite Gelbe bedeutet Rot | Spieler 6 Phasen vom Feld |
| Rot | Platzverweis ohne Ersatz; im Profibereich darf nach 20 Minuten ersetzt werden, wenn das Foul weder absichtlich noch gefährlich war | Geplant, mit Liga-Einstellung Profi oder Breitensport |

Seit November 2026 nennt Law 9.13 auch das Hip-Drop-Tackling als Foul. Im Spiel wird es eine eigene Foul-Art mit hoher Kartenchance (geplant).

## Laws 10–11: Abseits, Knock-on und Vorpass

Abseits und Vorpass sind feste Regeln. Ein Knock-on entsteht nur durch misslungene Proben.

**Abseits im offenen Spiel (Law 10)**

- Abseits steht, wer vor einem Mitspieler steht, der den Ball trägt oder zuletzt gespielt hat.
- **Kick:** Mitspieler vor dem Kicker sind abseits. Sie dürfen den Ball nicht spielen, bis sie wieder onside sind. Im Spiel scheiden sie beim Kampf um den Ball aus.
- **10-Meter-Law (geplant):** Abseitsstehende müssen sich 10 m von der Stelle zurückziehen, an der der Ball gefangen wird oder landet.

**Knock-on und Vorpass (Law 11)**

- **Vorpass:** Das Spiel lässt nur Pässe seitlich oder nach hinten zu. Beim Pass in den Lauf liegt der Fangpunkt nie vor dem Passgeber.
- **Versehentlicher Knock-on:** Entsteht, wenn Pass-, Fang- und Nachfass-Probe scheitern. Folge: Gedränge, der Gegner wirft ein.
- **Absichtlicher Knock-on:** Straftritt (geplant als Foul-Art).

## Law 12: Anstoß und Neustarts

Alle Neustarts sind Drop-Kicks. Der Gegner steht hinter seiner 10-m-Linie, und der Ball muss die 10-m-Linie erreichen.

**Kick-off zu kurz (Law 12):** Der Ball muss die 10-m-Linie erreichen, er darf dafür aber aufspringen und weiterrollen. Landet er davor und springt noch über die Linie, ist der Kick-off gültig und das Spiel läuft weiter. Bleibt er davor liegen, darf das fangende Team ihn trotzdem spielen (dann läuft das Spiel weiter) oder es wählt die Sanktion: Scrum mit eigenem Einwurf an der Mittellinie oder Kick-off wiederholen. Rot wählt in der Aktionsleiste ("Ball spielen", "Scrum in der Mitte", "Kick-off wiederholen"), Weiß spielt den Ball, wenn es ihn sicher vor den Jägern bekommt, sonst nimmt es das Scrum. Berührt ein Spieler des kickenden Teams den Ball vor der 10-m-Linie, gibt es die Sanktion sofort. Geht der Kick-off direkt ins Aus, gibt es weiter das Scrum für den Gegner.

| Neustart | Wann bei World Rugby | Umsetzung im Spiel |
| --- | --- | --- |
| Anstoß (Kick-off) | Spielbeginn, zweite Halbzeit, nach Punkten | Das Team, das Punkte kassiert hat, stößt an; die zweite Halbzeit stößt Heim an. Kurze Neustarts werden steil getreten, je weiter der Kick, desto flacher (siehe Flugkurve unten). Das kickende Team jagt sofort: Alle Spieler bis 22 m seitlich vom Landepunkt sprinten zum Ball, Flügel und Fullback bleiben hinten und decken den Raum. Erreichen Fänger und ein Jäger den Ball rechtzeitig, gibt es einen Luftkampf; bei kurzen, hohen Kicks passiert das deutlich öfter als bei weiten, flachen (W6 + Fangen + Größe, Fänger +1, wenn ein Pod-Partner hebt). Aufgeteilt wird kurz zur Seite der Stürmer gekickt (12 bis 20 m), gleichmäßig lang (25 bis 40 m). Kein Mark nach Kick-off. Aufstellung aufgeteilt (Stürmer mit einem Flügel auf einer Seite, Backs auf der anderen; Kick zur Seite der Stürmer) oder gleichmäßig über die Breite. Die Fänger decken das ganze Feld ab, stehen ihrem direkten Gegenüber gegenüber und bilden im Sturm 2er-Pods (Springer und Heber: 4-1, 5-3, 6-2, 8-7; zwei Pods vorne, einer dahinter, einer tief bis an die 22). Heim stellt die Aufstellung im Panel Spielzüge ein, der Gegner wählt selbst. Danach Flug und Landung wie bei jedem Kick |
| 22-m-Drop-out | Verteidiger legt einen vom Gegner ins Malfeld gekickten Ball ab; ein Kick geht durchs Malfeld ins Aus; erfolgloser Torkick oder Drop-Goal | Umgesetzt für beide Teams. Law 21.11 lässt dem Verteidiger die Wahl zwischen 22-m-Drop-out und Scrum an der Kickstelle; das Spiel wählt immer den Drop-out |
| Try-Line-Drop-out | Angreifer trägt den Ball ins Malfeld und punktet nicht, oder er macht dort einen Knock-on | Geplant |

Seit Juli 2026 enden einige Malfeld-Situationen ohne Versuch mit einem Try-Line-Drop-out statt einem 22-m-Drop-out. Das Regelmodul muss deshalb prüfen, wie der Ball ins Malfeld kam.

## Laws 13–16: Kontaktsituationen

Kontakt entscheidet sich in Proben. Tacklings gelingen eher als Durchbrüche, Unterstützung gewinnt Rucks.

**Spieler am Boden (Law 13) und Tackling (Law 14)**

- Getackelte Spieler müssen den Ball sofort freigeben oder spielen, Tackler müssen loslassen und aufstehen. Im Spiel geht der Ball dann in einen Ruck.
- **Tackling-Probe (Durchbrechen):** W6 + Kraft + Tempo + Gewichtsvorteil des Ballträgers gegen W6 + Kraft + Tackletechnik + 0,5 Technikbonus + Gewichtsvorteil des Verteidigers. Tempo zählt −1 bis +1 (Wert 1 bis 100, 50 neutral, Müdigkeit senkt es), Gewicht ±1 je 30 kg Unterschied (höchstens 1) für den Schwereren. Bei Gleichstand gewinnt der Verteidiger. Die Wahrscheinlichkeit steht direkt an der Option „Durchbrechen“. Gast-Ballträger werden genauso gewürfelt.
- **Side-Step:** W6 + Side-Step gegen W6 + Tackletechnik. Gelingt er, gibt es 2 m extra. Misslingt er, bekommt der Gegner im Ruck +1.
- **Durchbruch:** Der Ballträger läuft selbstständig weiter, bis ihn ein Verteidiger wirklich erreicht. Ein Verteidiger stellt nur, wenn er einen Punkt des Laufwegs mit 0,15 Phasen Reaktionszeit früher erreicht als der Ballträger. Im Kontakt wählt der Manager: Durchbrechen, Side-Step, Offload (bis 6 m), kontrolliert zu Boden (+1 im Ruck), Passen, Kicken oder Grubber.
- **Kick und Grubber immer möglich, Charge-down:** Im offenen Spiel kann der Ballträger immer kicken oder einen Grubber setzen, auch im Kontakt. Steht ein Gegner näher als 3 m (nicht im Ruck gebunden), kann er den Kick blocken: Risiko = 35 % × (1 − Abstand / 3 m), beim Grubber 25 % × (1 − Abstand / 3 m). Das Risiko steht im Menü an Kicken und Grubber. Ein geblockter Kick prallt 3 bis 8 m nach hinten ab und gehört dem, der zuerst dort ist; das ist kein Knock-on (Law 11). Das gilt auch für Kicks von Weiß.
- **Spielzüge brauchen Platz:** Loop, Crosslauf und Cross-Kick gehen bei eigenem Ballbesitz, auch nach Antippen eines Penaltys oder Free Kicks, aber nur, wenn kein freier Gegner im Umkreis von 5 m um den Ballträger steht (Gegner, die im Ruck oder Maul gebunden sind, zählen nicht). Steht einer näher, verschwinden die Spielzüge aus dem Menü. Dazu müssen genug Partner in Reichweite sein (Loop bis 12 m, Crosslauf bis 10 m, Cross-Kick: ein Back mindestens 15 m seitlich in Kickweite). Direkt am Ruck steht die Abwehr meist zu nah an der 9: Dann den Pass mit Spielzug nutzen (9 auf 10, die 10 hat Platz und startet den Spielzug). Pod-Spielzüge und Pick & Go sind Spiel in den Kontakt und brauchen diesen Platz nicht.
- **Pass mit Spielzug:** Der Pass aus dem Ruck lässt sich direkt mit einem Spielzug des Empfängers verknüpfen. Beispiel: Die 9 hat den Ball, du wählst die 10 aus und tippst „Pass Nr. 9 → Nr. 10, dann Loop“, danach den Loop-Partner. Die 9 passt auf die 10, und die 10 startet sofort den Loop (genauso Crosslauf und Cross-Kick). Es gelten die Reichweiten ab der Position des Empfängers.
- **Pick & Go:** Direkt nach einem gewonnenen Ruck (der Ball liegt noch am Ruck) kann nur der letzte Spieler, der hinten am Ruck gebunden ist, den Ball aufnehmen und ohne Pass in den Kontakt gehen (der getackelte Spieler am Boden und der Gedrängehalb nicht). Ist außer dem Getackelten niemand gebunden, gibt es kein Pick & Go. Im Menü steht „Pick & Go (Nr. X, hinten am Ruck)“, ein Tipp genügt. Er läuft bis zu 4 m nach vorne; steht ein Verteidiger im Weg, folgt die normale Tackle-Probe. Gut für kurze Meter nahe der Mallinie.
- **Tacklinghöhe:** Die Sanktionslinie wird eine Liga-Einstellung: Schulter (Profibereich) oder Brustbein bzw. Taille (Breitensport, seit Juli 2026 volle Regel).

**Ruck (Law 15)**

- Die Abseitslinie jedes Teams läuft durch den hintersten Fuß eines Ruck-Spielers. Hinzukommende Spieler müssen von hinten eintreten.
- **Abwehrlinie:** Die Verteidiger stehen in einer geraden Linie direkt auf Höhe der Abseitslinie. Die angreifende Hintermannschaft steht diagonal gestaffelt: je weiter außen, desto tiefer, damit sie Raum zum Anlaufen hat.
- **Abseits aus Erschöpfung:** Jeder Ruck verlängert die Sequenz; ein toter Ball (Gedränge, Gasse, Straftritt, Kick-off, Drop-out) beendet sie. Ab der 4. Phase am Stück kann ein müder Stürmer der Verteidigung vor der Abseitslinie stehen bleiben (5 % je weitere Phase, höchstens 30 %). Er ist orange markiert. Greift er ein (Tackling), gibt es Vorteil für die angreifende Mannschaft. Stoppt sein Tackling den Angriff, gibt es sofort den Straftritt. Bricht der Ballträger durch, läuft das Spiel weiter. Greift Heim an, geht es bei einem Ballverlust oder Regelverstoß innerhalb des Vorteils zurück zum Straftritt.
- **Konter nach einem Kick:** Wer einen Kick fängt oder aufnimmt, behält den Ball und läuft selbst, bis er eine Aktion ausführt (Lauf bis zum Tackling, Kick). Erst danach entsteht ein Ruck.
- **Vorpass:** Auch die KI passt nur nach hinten oder flach. Steht niemand in Passweite hinter dem Ball, läuft der Gedrängehalb selbst.
- **Ruck-Probe:** W6 + Unterstützer im Umkreis von 5 m (höchstens +3) gegen dasselbe beim Gegner. Bei Gleichstand gewinnt das Team mit Ball.
- **Neuformierung:** Nach dem Ruck laufen die Spieler laufeffizient auf die Plätze der neuen Aufstellung (kürzeste Wege, Rollenwechsel kosten etwas, Fly-half und Fullback bleiben möglichst auf ihren Plätzen). Pods bestehen aus den Spielern, die auf den Pod-Plätzen landen, dadurch wechseln die Pods.
- **Gebundene Spieler:** Ballträger, Tackler und alle Ruck-Spieler bleiben nach dem Tackling in der Situation gebunden. In der folgenden Phase stehen sie am Ruck, nehmen nicht an Pods teil und können nicht tackeln.
- **Gegner am Heim-Ruck:** Die KI schickt neben dem Tackler 0 bis 2 Spieler dazu, in der eigenen 22 mehr, bei schwacher Heim-Unterstützung einen mehr.
- **Heim verteidigt:** Nach jedem Tackling gegen den Gegner wählt der Manager 0 bis 3 zusätzliche Spieler (die nächsten bis 15 m). Probe: W6 + Zahl der Spieler + 1 für einen Jackal mit Tackletechnik ab 80 (auch der Tackler) gegen W6 + Gast-Unterstützer (bis 3) + 2 für den Ballbesitz; Heim braucht mehr. Die Leiste zeigt die Chance je Anzahl. Wer reingeht, fehlt in der nächsten Abwehrlinie.

**Lineout (Law 18)**

- Das einwerfende Team bildet eine 5er-Lineout (Hooker als Einwerfer, eine Gruppe aus Fänger und zwei Liftern, dazu ein Schlussmann) oder eine 8er-Lineout (Hooker, zwei Gruppen und Schlussmann). Der Hooker zählt in der Bezeichnung immer mit. Der Gegner stellt gleich viele. Stürmer außerhalb der Gasse stehen in der Hintermannschaft.
- Kurze Gasse (4 + Einwerfer) des einwerfenden Teams: Die freien Stürmer Nr. 6, 7 und 8 bilden einen Pod um die 10. Die 10 steht an der Abseitslinie 10 m hinter der Gasse (Law 18), Nr. 6 und 7 links und rechts von ihr, Nr. 8 versetzt dahinter. Die Backs stehen 19 bis 21 m tief (Schlussmann 27 m). So können sie anlaufen und den Pass in den Lauf nach 5 m Anlauf noch mindestens 4 m hinter der 10 fangen, ohne Vorpass-Risiko. Der Gegner stellt sich wie gewohnt auf.
- Ziel: vorne, Mitte (nur bei der 8er-Lineout) oder hinten (langer Wurf ohne Lifter). Der Einwurf hängt vom Passen des Hookers ab: W6 + Passen + 1 gegen 3 (vorne), 4 (Mitte), 5 (hinten). Erreicht er den Wert, kommt der Wurf an. Bis 1,5 darunter ist er gerade, aber zu kurz oder zu lang: Der Fänger kommt nicht ran, um den freien Ball wird gerangelt (W6 4 bis 6: das einwerfende Team sichert ihn, sonst der Gegner, kein Maul möglich). Noch weiter darunter ist er schief: Scrum für den Gegner (Law 18). Danach zählt die Abstimmung der Gruppe: W6 + Abstimmung ≥ 4, Abstimmung = halbes Fangen des Fängers + halbe mittlere Kraft der Lifter + 1 (zwei Lifter) bzw. + 0,5 (ein Lifter); springt der Fänger hinten allein, zählen halbes Fangen + Sprungbonus der Größe + 1. Passt das Timing nicht, fällt der Ball frei in die Gasse (Gerangel, der Gegner ist näher dran, wenn er an derselben Stelle hebt). Ein guter Haker allein reicht also nicht. Die Leiste zeigt alle Chancen je Zielstelle.
- Der Gegner wählt, wo er hebt (die KI rät, Heim wählt beim Einwurf des Gegners). Das ist ein Ratespiel, deshalb zeigt die Leiste der Verteidigung keine Chance auf Ballgewinn an. Hebt er zufällig genau an der Zielstelle, ist er schon in der Luft, wenn der Ball kommt, und bekommt einen Bonus: W6 + Fangen + Größenbonus + 1 (gehoben) + 1 (Timing) gegen W6 + dasselbe beim Gegner + 1 (richtig geraten); Gleichstand für den Werfer. Sonst fängt der Fänger ungestört.

**Maul (Law 16)**

- **Scrum:** Der Ball kommt hinten bei der Nr. 8 heraus, dort nimmt der Scrum-half auf.
- Ein Maul braucht den Ballträger und mindestens einen Spieler jedes Teams, gebunden und auf den Beinen. Es muss sich Richtung Mallinie bewegen.
- **Umsetzung (Gegner):** Gewinnt der Gegner eine Gasse höchstens 45 m vor der Heim-Mallinie, bildet er in gut der Hälfte der Fälle einen Driving Maul. Der Manager wählt 0 bis 6 Stürmer, die binden. Probe: W6 + Zahl der Stürmer gegen W6 + 4 + Gewichtsvorteil der Gast-Packung (bis +2); Heim braucht mehr. Gelingt es, steht der Maul und der Ball ist nicht spielbar: Scrum für Heim. Sonst schiebt der Maul 1 m + 2 m je Punkt Unterschied (ohne Gegenwehr 6 bis 11 m), über die Mallinie gibt es einen Try. Danach fehlen Gast-Packung und bindende Heim-Stürmer eine Phase lang.
- **Eigener Maul:** Nach gewonnener Gasse wählt der Manager „Maul bilden“ oder „Schnell zur Nr. 9“. Der Gegner bindet 2 bis 6 Stürmer (nahe der eigenen Mallinie alle). Schub: W6 + 2 + Spieler im Maul − 2 (höchstens +4) + Gewichtsvorteil − bisherige Schübe gegen W6 + bindende Gegner; Gleichstand für Heim. Gewinnt Heim, schiebt der Maul 1 m + 2 m je Punkt, sonst Scrum für den Gegner. Höchstens 3 Schübe, dann muss der Ball raus („Use it“). Die Spieler im Maul fehlen in der nächsten Phase.

## Law 17: Mark

Wer einen gegnerischen Kick in der eigenen 22 sauber fängt, bekommt einen Freitritt.

- **Bedingungen:** Mindestens ein Fuß auf oder hinter der eigenen 22-m-Linie, Ball direkt aus einem gegnerischen Kick, „Mark“-Ruf beim Fang. Nicht nach einem Anstoß oder einem Neustart nach Punkten.
- **Ort:** An der Stelle des Marks, mindestens 5 m vor der Mallinie. Im Malfeld auf der 5-m-Linie in Linie mit dem Mark.
- **Umsetzung:** Nur nach gelungener Fangprobe im ersten Versuch, nicht nach dem Nachfassen. Danach Freitritt-Aufstellung wie unter Law 20.

## Law 18: Seitenaus und Gasse

Wer den Ball ins Aus spielt, gibt den Einwurf ab. Ausnahmen sind der Straftritt ins Aus und der 50:22-Kick.

| Situation | Einwurf | Ort der Gasse |
| --- | --- | --- |
| Ball im Spiel ins Aus getragen oder gekickt | Gegner | Wo der Ball über die Seitenlinie ging |
| Kick direkt ins Aus von außerhalb der eigenen 22 | Gegner | Kein Raumgewinn: auf Höhe des Kickers, wenn das näher an seiner Mallinie liegt |
| Straftritt ins Aus | Kickendes Team | Wo der Ball über die Seitenlinie ging |
| Straftritt aufs Tor geht ins Aus | Gegner | Wo der Ball über die Seitenlinie ging |
| 50:22 | Kickendes Team | Wo der Ball über die Seitenlinie ging |

- **50:22 (Law 18.8a):** Kick aus der eigenen Hälfte, der nach Aufsprung im Feld in der gegnerischen 22 ins Aus geht. Einwurf für das kickende Team. Gilt nicht bei Anstoß und Neustarts und nicht, wenn das Team den Ball selbst in die eigene Hälfte gebracht hat (außer nach Tackling oder Ruck dort). Auch hier zählt ein Pass zurück im selben Zug, und es gilt für beide Teams.
- **Kick direkt ins Aus von außerhalb der eigenen 22 (Law 18.8e):** Kein Raumgewinn. Lineout auf Höhe des Kicks oder wo der Ball ins Aus ging, je nachdem was näher an der Mallinie des Kickers liegt. Einwurf für den Gegner.
- **Kick direkt ins Aus aus der eigenen 22 (Law 18.8d):** Raumgewinn, Lineout wo der Ball ins Aus ging. Ausnahme: Das Team hat den Ball selbst in die 22 gebracht (getragen oder zurückgepasst) und dort gab es kein Tackling, keinen Ruck und keine Ballberührung des Gegners. Dann gilt die Regel ohne Raumgewinn. Das gilt auch, wenn Pass und Kick im selben Zug passieren (Pass zurück in die 22, Empfänger fängt im Stand und kickt), und für beide Teams. Der Spielbericht nennt den Grund.
- **Kick springt ins Aus:** Lineout, wo der Ball ins Aus ging, Einwurf für das nicht kickende Team.
- **Aufstellung:** Gasse zwischen 5- und 15-m-Linie, nie näher als 5 m an der Mallinie, mindestens zwei Spieler je Team.
- **Lineout-Probe:** W6 + Wurf des Hookers (Passen) + Fangen und Größenbonus des Springers gegen W6 + Fangen und Größenbonus des Gegenspringers. Größenbonus: ab 194 cm +1, ab 200 cm +2. Springer ist der Spieler aus Nr. 4, 5, 6 und 8 mit dem besten Wert aus Fangen und Größenbonus. Bei Gleichstand gewinnt das einwerfende Team.
- **Schneller Einwurf (Law 18):** Nach einem Kick ins Aus (auch Penalty ins Aus und 50:22) darf das einwerfende Team sofort einwerfen, solange keine Lineout gebildet ist und nur der Einwerfer den Ball berührt hat. Voraussetzung im Spiel: Ein Spieler des Teams ist höchstens 15 m von der Stelle entfernt, wo der Ball ins Aus ging. Rot wählt dann zwischen „Schneller Einwurf“ und „Lineout bilden“, Weiß nimmt ihn in 30 % der Fälle. Geworfen wird an der Stelle oder weiter hinten (Richtung eigene Mallinie), parallel zur Seitenlinie oder nach hinten, auf einen Mitspieler mindestens 5 m im Feld (Ziel etwa 7 m). Probe: W6 + Passen des Einwerfers ≥ 3 (6 gelingt immer, 1 nie). Misslingt er (erreicht die 5-m-Linie nicht oder geht nach vorn), darf der Gegner zwischen Lineout und Scrum wählen; im Spiel nimmt er die Lineout. Gelingt er, geht es im offenen Spiel weiter, die Abwehr steht dort, wo sie nach dem Kick war.

## Law 19: Gedränge

Nach einem Knock-on oder Vorpass wirft das nicht schuldige Team ins Gedränge ein. Die stärkere Packung gewinnt den Ball oder holt einen Straftritt.

- **Ort:** An der Stelle des Vergehens, im Spiel mindestens 5 m von Seiten- und Mallinie entfernt (Annahme, gegen Law 19 prüfen).
- **Abseits:** Alle Nicht-Beteiligten stehen mindestens 5 m hinter dem hintersten Fuß ihres Gedränges.
- **Gebunden bis zum Ende (Law 19):** Das Scrum bleibt zusammen, bis die Nr. 9 den Ball gespielt hat. Dann öffnet sich das Scrum: Die Flanker (6 und 7) beider Teams lösen sich sofort und sprinten zum Ball, die angreifenden, um am nächsten Ruck zu unterstützen, die verteidigenden, um den Ballträger zu stellen. Die übrigen Stürmer stehen erst auf und folgen in dieser Phase mit halbem Tempo; sie können noch nicht angespielt werden und nicht tackeln.
- **Zu frühes Lösen:** In 2 % der Scrums löst sich ein Flanker (Nr. 6 oder 7) zu früh. Das ist ein Free Kick für den Gegner, mit Grund im Protokoll und in der Aktionsleiste.
- **Scrum-Probe:** W6 + Packungskraft (Summe Kraft der Spieler 1–8 geteilt durch 4) + Gewichtsvorteil gegen dasselbe beim Gegner, +1 für das einwerfende Team. Gewichtsvorteil: Die schwerere Packung bekommt +1 je 30 kg Unterschied (gerundet), höchstens +2. Bei Gleichstand gewinnt das einwerfende Team.
- **Dominanz:** Gewinnt ein Team mit 5 oder mehr Unterschied, bricht die andere Packung ein und es gibt einen Straftritt für dieses Team (mit Vorteil).
- **Zusammenbruch:** Würfeln beide eine natürliche 1, wird das Gedränge neu aufgebaut. Wie im Law wirft dasselbe Team erneut ein.
- **Bremsfuß:** Seit Juli 2026 volle Regel für alle Hooker. Im Spiel ohne eigene Mechanik.

## Law 20: Straf- und Freitritte

Beim Straftritt wählt der Manager zwischen Kick zur Seitenlinie, Kick aufs Tor, Antippen oder Gedränge. Der Gegner muss 10 m zurück.

|  | Straftritt | Freitritt |
| --- | --- | --- |
| Ort | Wo das Foul war oder dahinter auf einer Linie parallel zur Seitenlinie | Wie Straftritt |
| Gegner | 10 m zurück Richtung eigene Mallinie (oder bis zur Mallinie, wenn näher) | Wie Straftritt |
| Kick zur Seitenlinie | Eigener Einwurf in der Gasse | Gegner wirft ein, kein Raumgewinn bei direktem Aus |
| Kick aufs Tor | Ja, 3 Punkte | Nein: kein Drop-Goal, bevor der Ball tot ist oder ein Gegner ihn gespielt hat |
| Gedränge statt Kick | Ja, an derselben Stelle | Im Spiel nicht angeboten |
| Antippen und laufen | Ja | Ja |

- **Aufstellung:** Eigenes Team hinter dem Ball. Der Gegner geht 10 m zurück und stellt Schlussmann, Außen und Verbindungshalb tief, weil er einen Kick erwartet.
- **Torkick-Probe:** W6 + Kicken des Kickers gegen Mindestwert 2 + 1 je 10 m Entfernung zum Tor + 1 je 12 m seitlicher Abstand zur Mitte.
- **Fehlschuss:** Der Gegner setzt mit einem 22-m-Drop-out fort.

## Law 21: Malfeld

Ein Versuch zählt, wenn ein Angreifer den Ball im gegnerischen Malfeld ablegt. Ablage durch einen Verteidiger ist ein Touch-down.

- **Ablage:** Ball halten und den Boden berühren oder ihn mit Händen, Armen oder Oberkörper auf den Boden drücken. Im Spiel zählt jede Position des Ballträgers im Malfeld als Ablage.
- **Gehalten im Malfeld (geplant):** Der Ball ist tot. Neustart je nach Lage mit Try-Line-Drop-out oder 5-m-Gedränge. Umsetzung als Ablage-Probe, wenn ein Verteidiger in Reichweite ist.
- **Kick durchs Malfeld ins Aus:** Das verteidigende Team bekommt den 22-m-Drop-out (Law 21.11, die Alternative Scrum an der Kickstelle wird noch nicht angeboten). Nach erfolglosem Torkick oder Drop-Goal immer 22-m-Drop-out.
- **Ablage durch den Verteidiger:** Fängt oder nimmt ein Verteidiger einen vom Gegner ins Malfeld gekickten Ball auf, legt er ab: 22-m-Drop-out für sein Team.

## Weiterlaufen mit Ball

Kommt der Ballträger bei einem Lauf nach vorn ohne Kontakt durch, läuft er automatisch in derselben Richtung weiter (je Abschnitt eine Phase Tempo). Er stoppt erst, wenn ein Gegner, der ihn noch angreifen kann, neu in den Umkreis von 5 m kommt (der Manager entscheidet; langsamere Verfolger von hinten zählen nicht), ein Verteidiger ihn stellt (Kontakt) oder er ablegt. An der Seitenlinie läuft er geradeaus weiter. Läufe quer oder nach hinten werden nicht fortgesetzt.

## Kicks: Flug, Aufsprung und Rollen

- **Flugzeit:** 0,7 Phasen + Kickweite/40 m, höchstens 2,2 Phasen. Ein Grubber ist flach und kurz in der Luft.
- **Pass im Stand fangen:** Bekommt der Empfänger keinen Laufweg, fängt er im Stand. Die Abwehr rückt nur während des Passflugs heran, danach entscheidest du neu. Mit „Im Stand fangen und kicken“ kickt der Empfänger direkt nach dem Fangen, das gibt mehr Zeit als ein Kick aus dem Lauf.
- **Abseits nach dem Kick (Law 10, Stand der Änderung vom Juli 2024):** Wer beim Kick vor dem eigenen Kicker steht, ist im Abseits (orange Ring). Er darf nicht zum Ball laufen, muss sofort aus dem 10-m-Kreis um den Landepunkt bzw. Fänger heraus und darf nicht tackeln. Wieder onside wird er nur, wenn der Kicker oder ein onside stehender Mitspieler von hinten an ihm vorbeiläuft (Law 10.7), wenn der Gegner kickt oder den Ball absichtlich berührt, ohne ihn zu fangen. Seit 2024 heben ein 5-m-Lauf oder ein Pass des Fängers das Abseits nicht mehr auf. Mit einem Ruck, Maul oder Set-Piece endet es. Bleibt ein Abseitsspieler im 10-m-Kreis stehen, gibt es Vorteil bzw. Penalty für den Gegner.
- **Wer kickt im offenen Spiel?** Der beste Kicker führt nur Standardsituationen aus (Penalty, Erhöhung, Kick-off, Drop-out, Free Kick). Im offenen Spiel kickt, wer den Ball hat: Fängt die 11, spielt sie selbst weiter. Die 10 (oder 15) kickt nur, wenn sie anspielbar steht (hinter dem Ball, in Passreichweite, nicht gebunden, nicht im Abseits, ohne Gegner direkt dran) und angespielt wird. Nach einem Ruck nimmt erst die 9 den Ball auf und kickt selbst oder passt zur 10.
- **Art des Vorteils (Law 7):** Bei jedem Vorteil steht dabei, worauf es ohne Vorteil zurückgeht: Penalty (Foul, vorbei nach 30 m erlaufenem Raumgewinn) oder Scrum (z. B. Knock-on des Gegners, den das eigene Team direkt aufnimmt, vorbei nach 10 m). Ein laufender Penalty-Vorteil wird von einem Scrum-Vorteil nicht ersetzt.
- **Die 9 als Ballspieler:** Nach jedem Kontakt will die 9 an den Ruck, weil sie meist die beste Passtechnik hat. Sie läuft dem Ball in beiden Teams hinterher (auch zum Fänger nach einem Kick). Schafft sie den Weg nicht rechtzeitig, liegt sie selbst im Ruck oder fehlt sie, spielt der nächste Spieler den Ball, und das Protokoll sagt, warum.
- **Passdistanz:** Die Schwierigkeit eines Passes steigt stufenlos mit der Distanz (3 m ≈ 1,0, 10 m ≈ 2,2, 20 m ≈ 3,8, 30 m ≈ 5,5), dazu +1 bei Gegnerdruck und +1 im Lauf. Pässe unter 5 m bekommen immer +0,5 aufs Ankommen, im Stand gefangene Bälle ebenfalls +0,5. Kurze Pässe kommen also deutlich sicherer an. Beim Passempfänger zeigt die Leiste die Distanz und die Fangchance in Prozent.
- **Die 9 bleibt am Ball:** Der Gedrängehalb hält sich immer möglichst nah am Ball auf. Im Angriff folgt er dem Ballträger direkt (etwas schneller als die übrigen Unterstützer, ohne Begrenzung beim Zurückfallen). In der Abwehr steht er nicht in der Linie, sondern als Wächter etwa 2,5 m hinter der Abseitslinie direkt am Ruck (onside, Law 15). Zu jedem Ruck sprintet er bis zu zwei Phasen Laufweg (etwa 15 m); ist der Weg länger, dauert der Ruck etwas länger. Nur wenn er noch weiter weg ist (zum Beispiel nach einem langen Durchbruch), spielt der nächste Spieler den Ball. So spielt die 9 rund 96 % aller Rucks, auch nach Turnovers.
- **Ruck-Turnover und Box-Kick:** Erobert ein Team den Ball am Ruck, stellt es sich genauso auf wie nach einem eigenen Ruck, mit denselben Optionen (Laufen, Passen, Pods, Spielzüge, Kicken). Der Halbspieler am Ruck, meist die 9, kann direkt aus dem Ruck kicken („Box-Kick“). Der Box-Kick wird so hoch wie möglich für die geplante Entfernung getreten (längere Flugzeit als ein normaler Kick). Er ist das Spezialgebiet des Gedrängehalbs: +1,5 Box-Kick-Technik auf die Kickprobe, die Distanz zählt nur je volle 20 m (statt 15 m), und verzieht er doch, landet der Ball höchstens 7 m neben dem Ziel (statt 11 m). Eine 9 mit durchschnittlichem Kicken verzieht so etwa jeden dritten Box-Kick über 25 m, vorher war es mehr als jeder zweite. Die zwei schnellsten Spieler, die nicht im Abseits stehen, jagen ihm hinterher; der erste geht in den Luftkampf.
- **Jeder Kick wird gejagt (Law 10):** Bei jedem Kick laufen die zwei schnellsten Spieler des kickenden Teams, die nicht im Abseits stehen, dem Ball hinterher, die übrigen bilden die Jagdlinie. Wer beim Kick vor dem Kicker stand, ist im Abseits: Er läuft nicht nach vorn und bleibt stehen, bis er wieder onside ist (der Kicker oder ein onside Mitspieler läuft an ihm vorbei). Nur wer im 10-m-Kreis um den Fänger steht, muss sofort heraus.
- **Aufsprung nach einem Kick:** Der Ball kann in jede Richtung springen: nach vorn, zur Seite, zurück oder er stellt sich auf. Je höher der Kickwert, desto wahrscheinlicher springt er nach vorn weiter (etwa 25 % bei sehr schwachen bis 70 % bei den besten Kickern).
- **Spielzug Cross-Kick:** Der Ballträger schlägt den Ball hoch in den freien Raum vor einen Back, meist den Flügel, der mindestens 15 m seitlich steht. Der Jäger kennt den Spielzug und stellt sich flach auf (knapp hinter dem Kicker, also onside) statt tief, damit er den Ball erläuft. Kommen Jäger und Verteidiger gleichzeitig hin, gibt es einen Luftkampf. Den Cross-Kick platzierst du wie einen normalen Kick: erst den Jäger anklicken, dann den Zielpunkt im Kreis der Kickweite, am besten in den freien Raum vor dem Jäger.
- **Keine feste Reihenfolge im offenen Spiel:** Die Struktur (Pods, 10, 12, 13, Flügel, Schlussmann) wird nach jedem Ruck neu aufgebaut, mit den Spielern, die gerade verfügbar und nah genug sind. Steht die 10 am Ruck, übernimmt ein anderer ihren Platz. Stürmer füllen eher Stürmerplätze und Backs eher Backplätze, die gelernten Spieler werden auf 10 und 15 leicht bevorzugt. Jeder läuft nur so weit, wie er es während des Rucks schafft.
- **Pod-Ballempfänger:** Im Pod bekommt der durchbruchstärkste Spieler den Ball (Kraft, Tempo, Gewicht, Side-Step). Er tauscht dafür den Platz vorne in der Mitte des Pods mit dem bisherigen Führer.
- **Breite Hintermannschaft im offenen Spiel:** Nach einem Ruck steht die 10 etwas innen hinter dem ersten Pod, die 12 in Reichweite der 10, die 13 über die Mitte der offenen Seite, ein Flügel an der offenen Seitenlinie, der andere auf der geschlossenen Seite (ab 14 m Platz, sonst außen auf der offenen Seite), der Schlussmann tief. So finden mehrere Pods in der Mitte Platz, und außen bleibt Raum für Pässe und den Cross-Kick.
- **Ball am Boden:** Erreicht ein roter Spieler einen am Boden liegenden Ball, entscheidest du: „Ball aufnehmen“ (W6 + Ballsicherheit gegen 4) oder „Grubber weiterkicken“ (flacher Kick vom Boden, höchstens 18 m + 3 m je Kickpunkt, springt danach unberechenbar).
- **Vorteil-Hinweis:** Solange ein Vorteil läuft, steht über der Aktionsleiste deutlich, für wen, worauf es zurückgeht (Penalty oder Scrum) und warum.
- **Passkette:** Ein Passempfänger kann mit „Im Stand fangen und passen“ den Ball sofort weiterspielen, etwa 9 → 10 → 12, statt selbst zu laufen. Das Gegenstück ist „Im Stand fangen und kicken“. Im Stand ist der Ball leichter zu kontrollieren, deshalb gibt es bei beiden Optionen +0,5 Genauigkeit auf den folgenden Pass oder Kick. Pro Zug sind höchstens drei Pässe hintereinander möglich. Jeder Pass prüft Vorpass (Law 11) und Reichweite vom jeweiligen Passgeber aus. Wer den Ball in der Kette schon hatte, kann ihn nicht wieder bekommen.
- **Erklärungen („Warum?“):** Zu Lineouts, Scrums, Drop-outs, verlorenen Rucks und Straftritten steht im Spielbericht eine Zeile „Warum? …“ mit der Regel. Beim Lineout steht der Grund auch in der Leiste, zum Beispiel beim 50:22: Weiß kickt ins Aus, wirft aber selbst ein, weil Law 18 dem kickenden Team nach einem 50:22 ausnahmsweise den Einwurf gibt.
- **Laufen mit Ball:** Beim Lauf nach vorn gibt der Klick nur die Richtung vor. Der Ballträger läuft so weit er kann und weiter, bis ein Gegner auf 5 m herankommt oder tackelt, notfalls bis ins Malfeld. Läufe quer oder zurück enden am angeklickten Punkt. Einen Reichweitenkreis gibt es nur beim Kick.
- **Wer kickt:** Penalty (Tor, Touch, Antippen), Free Kick nach einem Foul, Kick-off, Drop-out und Erhöhung führt der Spieler mit den besten Kickwerten aus (Kicken, Kicktechnik, Kraft). Nur nach einem Mark führt der Fänger den Free Kick selbst aus (Law 20).
- **Eigener Kick-off und 22-m-Drop-out:** Du wählst das Ziel selbst, der gelbe Kreis zeigt die Reichweite. Beides sind Drop-Kicks (Law 12): Der Ball springt vor dem Treffen auf. Deshalb gilt ein Malus gegenüber dem Kick aus der Hand: 10 % weniger Reichweite, −1 in der Kickprobe, und bei einer gewürfelten 1 verspringt der Ball beim Aufsetzen (8 m zusätzliche Streuung). Der Drop-out muss die 22-m-Linie überqueren, sonst Scrum für den Gegner. Auch das Drop-Goal ist ein Drop-Kick und um 1 schwerer.
- **Laufwege im Flug:** Nicht alle laufen zum Ball. Beim fangenden Team gehen nur der Fänger und die drei nächsten Unterstützer hin, der Rest stellt sich breit und gestaffelt für die nächsten Spielzüge auf (Stürmer näher, Backs diagonal tiefer, Fullback ganz hinten). Beim kickenden Team jagen die drei nächsten Spieler, die übrigen bilden eine Jagdlinie quer über das Feld, der Fullback bleibt tief.
- **Fang:** Wer den Landepunkt mit Reaktionszeit und Tempo innerhalb der Flugzeit erreicht, fängt (Fangprobe). Abseits stehende Mitspieler des Kickers zählen nicht (Law 10).
- **Aufsprung:** Erreicht niemand den Landepunkt, springt der ovale Ball auf. W6: 1–2 bleibt fast liegen, 3–4 springt flach weiter nach vorn, 5 springt zur Seite, 6 springt zurück. Die Rollweite hängt von Kickweite und Kicken ab.
- **Aufnehmen:** Der erste Spieler, der den rollenden Ball erreicht, nimmt ihn auf: W6 + Ballsicherheit gegen 4. Scheitert er, ist es ein Knock-on.
- **Rollen ins Aus oder Malfeld:** Seitenaus nach Law 18, Malfeld und Tot-Linie nach Law 21.

## Gast-Angriff (KI)

Der Gast entscheidet je Phase nach Feldposition: in der eigenen 22 meist Befreiungskick, im Mittelfeld gemischt, in der Heim-Hälfte meist Angriff. Kick-Arten: zur Seitenlinie, Box-Kick, Grubber, langer Kick in den freien Raum. Angriff: Pick-and-Go der Stürmer, erste Linie über Nr. 10 und 12 oder über außen. Gelegentlich Drop-Goal in Reichweite.

- **Tackling:** W6 + Tackletechnik (+ Kraft) des Heim-Verteidigers gegen W6 + Kraft oder Side-Step des Läufers. Gleichstand: Tackling gelingt.
- **Ruck:** Nach jedem Tackling entscheidet der Manager, wie viele Spieler reingehen (siehe Ruck oben). Gewinnt Heim, erobert es den Ball.
- **Heim verteidigt automatisch** nach echter Laufzeit. Eine spielbare Verteidigung ist der nächste Schritt.

## Spielzüge und Pod-System

Spielzüge sind einstudierte Abläufe mehrerer Spieler. Der Manager wählt sie für den Ballträger in der Aktionsleiste; sie ersetzen die Einzelbefehle dieses Zugs.

- **Loop (z. B. 10-12-10):** A passt auf B (höchstens 12 m), läuft hinter B herum und bekommt außen den Rückpass.
- **Crosslauf:** B kreuzt hinter A (höchstens 10 m entfernt). Optionen: Ball an B geben, Dummy und selbst laufen, Dummy und Pass nach außen.
- **Täuschungsprobe:** W6 + Spielzug-Bonus gegen W6 + beste Tackletechnik der zwei nächsten Verteidiger; Gleichstand für die Abwehr. Bonus: Loop Passen von A + 1, Crosslauf mit Ball Passen von A + 1, Dummy Side-Step von A + 1, Pod 1 + Anzahl Pod-Partner + Passen des Pod-Führers.
- **Gelungene Täuschung:** Die Verteidiger am Lockläufer sind für diesen Lauf gebunden, der Ballträger zielt in die Lücke. Stellt ihn danach doch ein Verteidiger, hat der Ballträger im folgenden Kontakt +1.
- **Pässe im Spielzug:** W6 + 1,5 Grundsicherheit + Passen + Ballsicherheit gegen W6 + Distanz/7 + 1 bei Gegnerdruck (ohne Grundschwierigkeit, weil einstudiert). Pässe im Pod: zusätzlich +1.
- **Pod-System (1-3-3-1):** Nach einem gewonnenen Ruck stehen zwei Pods (2-1-3 und 8-4-5) zur offenen Seite, Nr. 6 und 7 an den Rändern. Am Ruck gebundene Stürmer fallen heraus; ein Pod braucht mindestens 2 freie Spieler. Der Scrum-half passt auf den Pod-Führer; Optionen: Crash-Ball (der Führer rennt mit Schwung direkt in die Abwehr, ohne Täuschungsprobe; im folgenden Kontakt gibt es +0,5 beim Durchbrechen), Pop-Pass auf einen Pod-Partner oder Pass hinter den Pod. Beim Pass hinter den Pod kommt ein Back von der Seite, von der der Ball auf den Pod gespielt wird (z. B. die 13 links vom Pod, wenn der Ball von links kommt), hinterläuft den Pod zur anderen Seite und bekommt den Ball in den Lauf (wie Pass im Lauf: +1 Schwierigkeit, etwas höheres Vorpass-Risiko). Der Pod läuft weiter an und dient als Schild: Verteidiger, die auf den Pod gehen oder direkt davor stehen, kommen in dieser Phase nicht an den Back heran. Die Phase endet ohne Kontakt mit dem Back am Ball hinter dem Pod, danach wählst du seine Aktion (Laufen, Passen, Kicken).
- **Schnellere Unterstützung:** Pod-Partner des Ballträgers laufen 2 m pro Phase schneller zur Unterstützung und zählen im Ruck bis 9 m statt 5 m als Unterstützer.
- **Freischaltung:** Pods sind an den Teamskill gebunden (Mittelwert aller Fertigkeitswerte der Spieler auf dem Feld, Schwelle 1,6). In der Demo sind sie immer aktiv (`DEMO_PODS_ALWAYS` in `packages/shared/src/match/plays.ts`).

## Umsetzungsstand im Prototyp

Stand heute sind 10 Laws umgesetzt, 5 vereinfacht und 3 geplant. Die Laws 2 und 4 haben keine Spielmechanik.

| Law | Status | Im Prototyp |
| --- | --- | --- |
| 1 Spielfeld | Umgesetzt | 100 × 70 m, Malfeld 10 m, alle Linien |
| 3 Mannschaft | Geplant | 15 Spieler; Wechsel und Ersatzbank fehlen |
| 5 Zeit | Geplant | Nur Phasen, keine Spieluhr |
| 6 Offizielle | Vereinfacht | Schiedsrichter-Proben; kein TMO |
| 7 Vorteil | Umgesetzt | Nach allen Fouls mit Spielfluss, vorbei nach 30 m erlaufenem Raumgewinn, zurück zum Straftritt bei Ballverlust (auch nach Kick) |
| 8 Punkte | Umgesetzt | Versuch, Erhöhung nach Winkel, Straftritt, Drop-Goal; kein Straf-Versuch |
| 9 Foul Play | Vereinfacht | Hohes Tackling (40 % bei natürlicher 1), Ruck-Fouls (1 zu 16 je Team), Gelbe Karte; keine Rote Karte |
| 10 Abseits | Vereinfacht | Abseits beim Kick, Ruck-Abseitslinie; 10-m-Law fehlt |
| 11 Knock-on, Vorpass | Umgesetzt | Vorpass gesperrt, Knock-on führt zum Gedränge |
| 12 Neustarts | Vereinfacht | Anstoß von der Mitte mit Fangprobe und nachsetzenden Gegnern; 22-m-Drop-out nach Fehlschuss; kein Try-Line-Drop-out |
| 13–14 Tackling | Umgesetzt | Kraft, Tempo und Gewicht gegen Kraft, Tackletechnik (mit Bonus) und Gewicht, Side-Step, Weiterlauf nach Durchbruch |
| 15 Ruck | Umgesetzt | Unterstützer-Probe, Fouls am Ruck |
| 16 Maul | Umgesetzt | Driving Maul beider Teams nach der Gasse, Schübe, Use it, Scrum bei gestopptem Maul |
| 17 Mark | Umgesetzt | Fang in der eigenen 22, Freitritt-Aufstellung |
| 18 Seitenaus, Gasse | Umgesetzt | Gasse, 50:22, kein Raumgewinn bei direktem Aus; kein Quick Throw |
| 19 Gedränge | Umgesetzt | Packungsprobe, Dominanz-Straftritt, Neuaufbau |
| 20 Straf- und Freitritt | Umgesetzt | Alle Optionen, Gegner 10 m zurück mit tiefer Abdeckung |
| 21 Malfeld | Vereinfacht | Jede Position im Malfeld zählt als Ablage; gehalten und tot fehlen |

**Fahrplan**

1. Gast greift selbst an, Verteidigung wird spielbar (Tackler wählen, Abwehrlinie stellen).
2. Anstoß mit Fangprobe, Try-Line-Drop-out, Ball gehalten im Malfeld.
3. Rote Karte und Auswechslungen.
4. Spieluhr, Rote Karte, Wechsel und Ersatzbank.
5. Liga-Einstellung Profi oder Breitensport: Tacklinghöhe und 20-Minuten-Ersatz nach Rot.
6. Disziplin als Spielerwert, der die Foul-Chancen senkt.

## Quellen

- [World Rugby: Laws of the Game Rugby Union 2026 (PDF)](https://passport.world.rugby/media/soypxfea/2607en-world-rugby-laws-final-compressed.pdf)
- [World Rugby: 2026-07 Law updates](https://passport.world.rugby/laws-of-the-game/whats-new/2026-07-law-updates/)
- [World Rugby: Community Tackle Height law wordings approved](https://passport.world.rugby/laws-of-the-game/whats-new/2026-06-community-tackle-height-law-wordings-approved/)
- [World Rugby: Laws app – what’s new (Hip-Drop-Tackling, November 2026)](https://passport.world.rugby/laws-of-the-game/laws-news/laws-app-whats-new/)

Die Regeltexte sind sinngemäß zusammengefasst. Maßgeblich ist der Originaltext von World Rugby.

## Spieluhr (Law 5)

- Die Uhr läuft nur, während Ball und Spieler in Bewegung sind (Animationen). Während der Zugauswahl ist sie angehalten. Angezeigt wird immer die offizielle Spielzeit von 2 × 40 Minuten. Jede Szene zählt mit ihrer offiziellen Dauer: Laufzeit mal 1,2 plus feste Zeiten für Ruck, Standards und Erhöhung (siehe unten). So hat jedes Spiel, egal welche Spieldauer eingestellt ist, ein realistisches Tempo: Eine Phase dauert etwa 10 bis 12 Sekunden, rund 5 Phasen je Minute Ball im Spiel.
- **Spieldauer (10 bis 80 Minuten):** Sie bestimmt nur, wie lange ein Spiel ungefähr dauert, nicht wie viel passiert. Ein ganzes Spiel enthält etwa 20 Minuten Animationen. Bei 10 Minuten laufen sie 2-mal so schnell, ab 20 Minuten in normalem Tempo (die echte Dauer hängt dann vor allem davon ab, wie lange du für deine Entscheidungen brauchst).
- **Kalibrierung (World Rugby, Rugby World Cup 2019, Durchschnitt je Spiel):** 40 Punkte, 6,3 Tries (K.-o.-Runde 4,5), 35:44 Minuten Ball im Spiel, 176 Rucks und Maule, 275 Pässe, 46 Kicks aus der Hand, 14 Gedränge, 25 Lineouts, 17 Penaltys und Free Kicks. Der Autopilot (Liveticker, „Bis zum Ende simulieren“) kommt im Mittel auf etwa 41 Punkte, 5 Tries, 182 Rucks, 288 Pässe, 43 Kicks und 21 Penaltys. Knappe Spiele mit wenigen Punkten (z. B. 10:12) kommen vor, sind aber die Ausnahme.
- **Phasenzähler:** Die angezeigte Phase beginnt nach jeder Standardsituation (Scrum, Lineout, schneller Einwurf, Kick-off, Drop-out, Penalty, Free Kick) wieder bei 1 und zählt mit jedem Ruck eine Phase weiter. Auch das Protokoll zeigt diese Phase (P1, P2, …).
- Ist die Zeit einer Halbzeit um, läuft das Spiel bis zum nächsten toten Ball (Scrum, Lineout, Kick-off, Drop-out). Dann ist Halbzeit: Seitenwechsel (Darstellung gespiegelt, der Wind kommt für die Teams aus der Gegenrichtung), Heim stößt an. Nach der zweiten Halbzeit Abpfiff.
- Server und Browser messen die Zeit zwischen zwei Befehlen und geben sie an die Engine; der Server protokolliert sie zum Nachspielen.

## Automatik und Laufen ohne Ball

- Befehle sind freiwillig. Spieler ohne Befehl laufen automatisch: die drei nächsten Stürmer (und Pod-Partner) unterstützen den Ballträger, die übrigen Stürmer formieren sich hinter dem Ball, die Backs halten Tiefe und Breite (immer hinter dem Ball), der Fullback sichert tief.
- Laufen ohne Ball: Läuft ein Mitspieler mindestens 4 m nach vorn oder quer, zieht er den nächsten Verteidiger (bis 10 m vom Laufweg) mit. Der reagiert 0,3 Phasen später auf den Ballträger.

## Kickweite

- Kickweite = 20 m + 6 × Kicken + Kraft + 5 × Kicktechnik (jeweils als Bonus 0 bis 3, siehe Skala unten). Die Kicktechnik hängt an der Stammposition: Fly-half und Fullback hoch, Scrum-half, Centres und Wings mittel, Flanker und Number 8 niedrig, Props, Hooker und Locks kaum.

## Werte-Skala 1–100

- Alle Spielerwerte (Tempo, Kraft, Side-Step, Tackletechnik, Passen, Kicken, Kicktechnik, Ballsicherheit, Fangen) und die Form stehen auf einer Skala von 1 bis 100. Größe und Gewicht bleiben in cm und kg.
- Profis liegen realistisch zwischen etwa 30 und 100. Für die Würfelproben wird jede Bewertung in einen Bonus mit einer Nachkommastelle umgerechnet: Bonus = (Bewertung − 30) / 19, also 30 → 0, 49 → 1, 68 → 2, 87 → 3, 100 → 3,7.
- **Tempo** wird nur als Wert 1 bis 100 angezeigt. Intern ist es die Höchstgeschwindigkeit: 100 entspricht 35 km/h, die Bewertung ist km/h × 100 / 35. Props liegen um 73 (etwa 25,5 km/h), Wings bei 95 bis 100 (33 bis 35 km/h). Die Engine rechnet daraus die Laufstrecke pro Phase: 24 km/h ≈ 5 m, jede 2 km/h mehr ergeben 1 m mehr.
- Dadurch zählt jeder Punkt: Ein Tackler mit 70 hat gegenüber einem mit 64 einen um 0,2 höheren Bonus. Proben vergleichen W6 + Bonus mit einer Nachkommastelle.
- Jackal-Spezialist (+1 am Ruck) ab Tackletechnik 80.
- Die Beispielkader entstehen aus groben Grundwerten je Position mit einer festen Streuung je Spieler (±6), sodass gleiche Positionen unterschiedliche Werte haben.


## Training und Frische (Managerteil)

Umgesetzt in `packages/shared/src/club.ts` nach dem Konzept „Trainingsplan“.

- **Trainingszeiten:** Bis zu drei Einheiten am Tag (morgens, mittags, abends). Standard sind zwei Einheiten von Montag bis Freitag, morgens und abends (10 pro Woche). Im Training lassen sich die Zeiten für jeden Wochentag frei an- und abschalten. Die Einheiten stehen im Kalender.
- **Ablauf über den Kalender:** Es gibt keinen eigenen Knopf „Trainingswoche starten“ mehr. Trainiert wird nur, wenn der Kalender einen Tag weitergeht („Woche starten“ oder „Nächster Tag“), und nur an Tagen mit eingetragenen Einheiten. Am Sonntag wird die Woche abgeschlossen: Wochenbericht, Teamwerte, Verletzungs-Countdown, Alterung.
- **Inhalt:** Die Einheiten der Woche verteilen sich der Reihe nach auf die 5 Bausteine des Teamplans. Die ersten drei Fünftel sind Teamtraining, die letzten zwei Fünftel Einzeltraining (Schwerpunkt 1,5-fach oder Positionsprogramm, alternativ Ruhe). Jede Einheit zählt halb so viel wie ein früherer Trainingstag (Faktor 0,5), zwei Einheiten am Tag entsprechen also dem alten Umfang. Jede Einheit gibt 3 % Frische zurück; über Nacht erholen sich Spieler, die trainiert haben, zu 30 % eines Ruhetags, an freien Tagen voll.
- **Zuwachs je Einheit:** 0,6 × Altersfaktor (bis 21: 1,3, bis 25: 1,1, bis 29: 1,0, bis 32: 0,7, danach 0,4) × Konstitution (harte Einheiten 0,8 + Kon/250) × Frische (0,4 + 0,6 × Frische) × Talent-Deckel ((Talent − Wert)/20, höchstens 1,2). Nebenwerte erhalten ein Drittel.
- **Frische:** Jede Einheit kostet je nach Bereich 4 bis 12 %, an Trainingstagen kommen 6 % zurück, ein Ruhetag bringt 8 + Kon/25 % (ab 30 Jahren 20 % weniger). Ein Spiel kostet Minuten/80 × (35 − 0,25 × Kondition) %. Unter 40 % trainieren Spieler automatisch nur leicht.
- **Im Spiel:** Unter 70 % Frische sinken alle Würfelboni um 0,1 je 10 % und das Tempo bis 15 %.
- **Verletzungen:** Risiko = Grundrisiko (Spiel 4 %, harte Einheit 0,3 % × 0,5 je Einheit) × Einsatzanteil × (1,5 − Kon/100) × Frischefaktor (unter 70 % bis doppelt) × 1,2 ab 30 Jahren. 60 % leicht (1 Woche), 30 % mittel (2 bis 4), 10 % schwer (6 bis 12). Rückkehr mit 70 % Frische. Verletzte dürfen nicht in der Startformation stehen.
- **Abbau:** Kondition ab der 2. Woche ohne Training −1 je Woche, ab der 5. −2 (Untergrenze 60 % des Saisonhöchststands). Andere Bereiche nach 8 Wochen −0,5 je Monat (Untergrenze 90 %). Tempo ab 30 Jahren −0,3, ab 33 −0,6 je Monat.
- **Teamwerte (1 bis 100, 50 neutral):** Bonus oder Malus im Spiel = (Wert − 50)/50, also −1 bis +1. Lineout-Abstimmung (Training: Standards der Forwards) wirkt auf die Abstimmungsprobe von Fänger und Liftern. Set-Plays (Training: Set-Plays) wirkt auf Loop, Crosslauf und Dummy, sowohl auf das Lesen der Abwehr als auch auf die Pässe. Pod-Play (Training: Pod-Play der Forwards) wirkt auf Pass auf den Pod, Pop-Pass, Pass hinter den Pod und die Täuschung. Zuwachs je Einheit mit ganzer Gruppe 6 Punkte bei 50, weniger je höher der Wert; ohne Training ab der 2. Woche −2 je Woche bis 20.
- **Ballwechsel nach Kick:** Nimmt der Gegner einen Kick auf, ist das ein normaler Ballwechsel und kein Turnover; es gibt keine Turnover-Meldung.


### Regeneration

Eigener Bereich „Regeneration“ (in der eigenen Verteilung wählbar, im Plan „Regeneration“ zweimal enthalten). Die Regenerationseinheiten einer Woche wechseln reihum: aktive Regeneration (Auslaufen, Rad, Mobilisation, +4 %), Wassergymnastik (+4 %), Massage (+3 %), Eisbad (+5 %), jeweils plus die üblichen 3 % je Einheit. Keine Wertzuwächse, keine Belastung, kein Verletzungsrisiko. Ein Tag nur mit Regeneration zählt über Nacht wie ein Ruhetag. Kein Minispiel.

### Training als Minispiel

Nur die Mannschaftseinheiten des nächsten Kalendertags (nicht leicht, nicht Einzeltraining) lassen sich mit 🎮 selbst spielen, so geht es Tag für Tag durch die Woche. Auf Wunsch hält „Woche starten“ vor jedem Trainingstag an. Gespielt wird im 3D-Trainingsplatz (`apps/client/src/training/drills.ts`, `Drill3D.tsx`). Automatisch gilt Faktor 1,0. Gespielt ergeben 5 Versuche einen Schnitt von 0 bis 100 %, daraus Faktor 0,9 + 0,3 × Schnitt (0,9 bis 1,2, `drillFactor`). Der Faktor multipliziert Haupt- und Nebenzuwachs dieser einen Einheit und verfällt, sobald sie gelaufen ist.

- **Kicken:** Zielscheibe 22 bis 44 m entfernt, seitlich versetzt. Richtung per Regler, Kraft per pendelnder Leiste, Abflug 38°. Wind (0 bis 25 km/h, beliebige Richtung) versetzt den Ball um 0,45 × Wind × Flugzeit. Punkte 1 − Abstand/7 m.
- **Passen (Ballhandling):** Ein Läufer kommt mit 5,5 bis 8 m/s, 8 bis 14 m seitlich. Winkel und Zeitpunkt wählen; Ball 13 m/s. Punkte 1 − Abstand/2,5 m. Nach vorn gespielt ist ein Vorpass (Law 11) und zählt 0.
- **Schnelligkeit:** Reaktionsstart auf den Pfiff; 150 ms gibt die volle Punktzahl, 600 ms keine. Fehlstart 0.
- **Kondition:** Pendellauf über 5 m im Takt (13 bis 18 km/h), tippen beim Piepton; je 350 ms Abweichung ein Viertel weniger.
- **Kraft:** Scrum-Maschine, gedrückt halten und im grünen Bereich loslassen, der jede Runde schmaler wird.
- **Kontakt und Tackling:** Side-Step des Angreifers lesen (er lehnt sich vorher leicht zur Seite). Richtige Seite nach dem Schritt bis 1,0, zu früh geraten 0,6, falsch 0.
- **Standards:** Lineout-Einwurf, gerade (Law 18), auf den angesagten Springer (6, 10 oder 14 m); Weite und Timing zum höchsten Punkt des Hebens zählen.
- **Set-Plays und Pod-Play:** Abfolge der Passempfänger bzw. Pods merken und nachtippen, 3 bis 7 Stationen.

## Law 12: Coin Toss und Seitenwahl

- Vor dem Anstoß wird eine Münze geworfen. Der Gewinner wählt den Kick-off oder die Seite, der Gegner bekommt das andere. Die 2. Halbzeit stößt das andere Team an.
- Gewinnt Rot, wählst du in der Aktionsleiste: Kick-off (Weiß wählt dann die Seite) oder eine Seite (Weiß stößt an). Gewinnt Weiß, nimmt es bei kräftigem Wind meist die Seite, sonst den Kick-off; dann wählst du die Seite. Darf Weiß die Seite wählen, nutzt es den Rückenwind mal gleich in der 1. Halbzeit (etwa 60 %) und spart ihn mal für die 2. Halbzeit auf. Der Spielbericht sagt, was Weiß gewählt hat.
- **Wind:** Er dreht und schwankt während des Spiels leicht (je Phase etwas Richtung, gelegentlich ±1 km/h). Torkicks beider Teams berücksichtigen Seiten- und Gegenwind Richtung des jeweiligen Tors.
- **Heimfans:** Sie sitzen hinter dem linken Malfeld (Beschriftung auf dem Feld). Ihre Wirkung ist ein allgemeiner Moralbonus, siehe „Fans und Moral“.

## Law 19: Scrum

- Das einwerfende Team bestimmt das Timing: +1 in der Scrum-Probe und es gewinnt bei Gleichstand.

## Law 17: Mark

- Fängt Rot einen Kick des Gegners sauber in der eigenen 22, ist eine Mark möglich. Den Free Kick führt der Fänger selbst aus: kicken, antippen und laufen oder antippen und passen. Ein Passempfänger darf den Free Kick nicht übernehmen.

## Abwehr: Mann-gegen-Mann

- Nach jedem Ruck stellen sich die Verteidiger ihrem Gegenüber gegenüber, die ballnächsten Angreifer zuerst und quer der Reihe nach (niemand läuft durch die eigene Linie). Sie schaffen das nur so weit, wie sie bis zum Ballspiel laufen können.
- Auch im Lauf bleibt jeder Verteidiger vor seinem Mann; Tackler und zwei Jäger gehen auf den Ballträger, der Schlussmann bleibt tief.
- Lücken entstehen also erst, wenn der Angriff sie sich erarbeitet: Überzahl außen (mehr Angreifer als freie Verteidiger, etwa weil Verteidiger im Ruck gebunden sind), Täuschungen in Spielzügen, die Verteidiger binden, oder Verteidiger, die ihren Platz nicht rechtzeitig erreichen.

## Spieluhr: Zeit außerhalb der Animationen

- Neben der Laufzeit vergeht auch Zeit, wenn sich Ruck und Maul bilden und Standards aufgestellt werden: Ruck 5 s, Maul 8 s, Free Kick 15 s, 22-m-Drop-out 15 s, Lineout 20 s, Gedränge 30 s, Penalty 30 s, Versuch mit Erhöhung 60 s.

## Fans und Moral (Managerteil)

- Fan-Faktor = eigene Fans / Plätze. Gästefans zeigen Reisebereitschaft: Sind welche da, kommen +0,5 dazu. Beispiel 50.000 Plätze, 90 % Heimfans: Heim 0,9, Gast 0,1 + 0,5 = 0,6.
- Moralbonus in jeder Probe (Duelle, Würfe, Fangen, Torkicks): +0,5 × Fan-Faktor, im Beispiel Heim +0,45 und Gast +0,3. In der Würfelanzeige steht dann „+Fans“. Angezeigte Chancen (Pass, Durchbrechen, Ruck-Abwehr, Lineout-Abstimmung) rechnen ihn mit ein.
- Freundschaftsspiel ohne Ticketverkauf: 5.000 Plätze, 4.500 Heim- und 500 Gästefans. Später bestimmen Ticketverkauf, Popularität, Reisebereitschaft, Entfernung und Form des Gasts, wie viele Gästefans kommen.

## Abwehr: Blitz (Law 15 Abseitslinie am Ruck)

Am Ruck des Gasts wählt Heim neben der Zahl der Spieler im Ruck auch die Abwehrlinie. Alle Verteidiger starten regelkonform hinter der Abseitslinie (hinterster Fuß im Ruck) und laufen erst los, wenn der Ball den Ruck verlässt.

- **Ohne Blitz:** normale Mann-gegen-Mann-Linie.
- **Blitz (Raum):** Die Linie rückt 4 m auf und drängt die Angreifer nach hinten. Im ersten Tackle gibt es +0,5. Geht der Ball mit zwei Pässen nach außen, ist der äußere Verteidiger überlaufen.
- **Blitz (Ball):** Der Verteidiger mit der besten Chance läuft in den ersten flachen Pass (auf die Nr. 10 oder den nächsten Back). Probe: W6 + Ballsicherheit + Tempo − Entfernung/4 (+ Fans) ≥ 6. Gelingt sie, hat Heim den Ball am Abfangpunkt. Misslingt sie, ist er vorbeigelaufen und an seiner Stelle klafft eine Lücke, die Weiß im selben Angriff nutzen kann. Die angezeigte Chance ist eine Schätzung für den erwarteten ersten Pass.
- **Kondition:** Ein Blitz zählt wie zwei zusätzliche Phasen für die Müdigkeit der Abwehr. Müde Verteidiger stehen danach häufiger im Abseits.
- **Kick:** Kickt Weiß, läuft der Blitz ins Leere.

## Kick fangen: Anspielstationen und Absicherung

Fliegt ein Kick im offenen Spiel über die Abwehr, reagiert das fangende Team schon, während der Ball in der Luft ist:

- Die zwei nächsten Mitspieler, die es rechtzeitig auf Höhe des Fängers schaffen, laufen sich links und rechts von ihm anspielbar (6 m seitlich, 1,5 m dahinter, weil der Pass nach hinten gehen muss). Steht der Fänger an der Seitenlinie, gehen beide zur offenen Seite.
- Wählt der Fänger den Lauf, sind sie direkt als Unterstützer da.
- Für jede Anspielstation übernimmt der nächste freie Mitspieler deren alte Position und deckt den Raum gegen einen Konter ab.
- Kick-offs, Drop-outs und Grubber sind ausgenommen, dort gelten die festen Aufstellungen.

## Ruck und Maul: Unterstützer im 3-Sekunden-Umkreis

Helfen kann nur, wer die Distanz zum Ruck oder Maul in 3 Sekunden überbrückt (Entfernung ≤ Tempo in m/s × 3) und von der eigenen Seite kommt (Law 15/16). Wer weiter weg steht, steht nicht zur Verfügung.

- **Abwehr am Ruck des Gasts:** Die Auswahl „1 bis 3 Spieler“ zeigt nur Spieler, die es rechtzeitig schaffen.
- **Weiß sichert nach:** Wer dicht dran ist (bis 5 m), geht ohnehin rein. Schickt Rot Spieler, schickt Weiß innerhalb der 3 Sekunden etwa einen pro zwei Rot-Spieler nach (höchstens 4), weil die Verteidiger zuerst am Ball sind.
- **Ruck von Rot:** Weiß kann nur mit Spielern im 3-Sekunden-Umkreis kontern. Schickt Weiß viele, schickt Rot aus demselben Umkreis Unterstützer nach (zusammen höchstens 4).

## Law 11: Vorpass-Risiko

Jeder Pass kann versehentlich nach vorn gehen. Das Risiko hängt davon ab, wie tief der Empfänger zum Passgeber steht:

- Flach (auf Höhe des Passgebers): 5 %, beim Pass in den Lauf 9 %.
- Mit jedem Meter Tiefe sinkt das Risiko gleichmäßig, ab 4 m Tiefe ist es weg.
- Geht der Pass nach vorn, gibt es ein Scrum für den Gegner. Läuft ein Vorteil, wird zur ursprünglichen Sanktion zurückgekehrt.
- Das Risiko steht beim Empfänger neben der Passchance.

## Law 8: Im Zweifel die härtere Sanktion

Läuft ein Penalty-Vorteil und begeht derselbe Gegner ein weiteres Vergehen, das nur einen Free Kick ergäbe (etwa im Scrum), gibt es trotzdem den Penalty, am für das nicht fehlbare Team günstigeren Ort.

## Kickweite, Drop Kick im Stand und Grubber

- **Kickweite aus der Hand:** 20 m plus bis zu 40 m aus Kicken (45 %), Kicktechnik (30 %) und Kraft (25 %). 60 m schafft nur, wer überall 100 hat. Penalty und Free Kick ohne Druck gehen 15 m weiter, aber nie über 60 m. Wind kann den Ball ein paar Meter weiter tragen, und nach dem Aufsprung rollt er noch.
- **Drop Kick:** 90 % der Kickweite aus der Hand. Drop-Goal bietet das Spiel nur an, wenn das Tor in dieser Reichweite liegt.
- **Im Stand fangen und Drop Kick:** Steht ein Passempfänger in Drop-Kick-Reichweite zum Tor, kann er im Stand fangen und sofort aufs Tor treten (+0,5 im Stand).
- **Grubber (Angriff):** Der Ballträger kickt flach, höchstens 18 m + 3 × Kicken. Der Ball springt öfter und ist für die Abwehr schwer zu kontrollieren. Springt er im Feld auf und dann ins Aus, ist die Lineout dort, wo er ins Aus ging (Law 18), mit Einwurf für den Gegner. So lässt sich auch außerhalb der eigenen 22 Raum gewinnen, man gibt aber den Ballbesitz ab.

## Law 9: Rote Karte

Bei einem hohen Tackling mit Karte ist etwa jede fünfte so gefährlich (direkter, harter Kontakt zum Kopf), dass es Rot statt Gelb gibt. Wie die Gelbe Karte zeigt der Schiedsrichter sie erst bei der nächsten Unterbrechung, ein laufender Vorteil wird zu Ende gespielt. Der Spieler muss bis zum Spielende vom Feld und wird nicht ersetzt.

## Anzeige: Form als Ampel

Die Form (1 bis 100) wird in der Aufstellung auf einer Ampelskala eingefärbt: Rot bei schlechter Form, Gelb bei 50, Grün bei guter Form, dazwischen stufenlos.

## Law 21.11: Ball ins Aus gehen lassen

Kickt Weiß lang Richtung Rot-Malfeld, fragt das Spiel, ob Rot fangen oder den Ball ins Aus gehen lassen will. Die Frage kommt nur, wenn
- ein Rot-Spieler den Ball fangen könnte,
- der Landepunkt höchstens 10 m vor der Mallinie oder im Malfeld liegt,
- der Abstoßpunkt mindestens 20 m weiter vorn liegt (dort ist das Scrum ein Vorteil) und
- der Ball unberührt mit mindestens 25 % im Malfeld tot wird (über die Tot-Linie oder ins Seitenaus im Malfeld). Die Chance wird aus den möglichen Aufsprüngen und den Jägern von Weiß geschätzt.

Wird der Ball tot, wählt das verteidigende Team: Scrum mit eigenem Einwurf am Abstoßpunkt oder 22-m-Drop-out. Weiß (KI) nimmt das Scrum, wenn der Abstoßpunkt außerhalb der eigenen 22 liegt. Läuft noch ein Vorteil für das kickende Team, geht es zur ursprünglichen Sanktion zurück. Bleibt der Ball im Feld, können die Jäger von Weiß ihn erreichen.

## Anzeige: Zoom und Auswahl übereinanderliegender Spieler

- Oben rechts im Spielfeld gibt es Knöpfe für Hineinzoomen, Herauszoomen und das ganze Feld (bis 4-fach). Zoomen geht auch mit dem Mausrad (am Mauszeiger) oder mit zwei Fingern auf dem Smartphone. Verschieben: mit einem Finger gedrückt halten und ziehen, im Browser mit gehaltener linker Maustaste ziehen (rechte und mittlere Maustaste sowie zwei Finger gehen weiterhin). Ein Klick aufs Feld zählt erst beim Loslassen, und nur wenn nicht gezogen wurde (ab 6 Pixeln Bewegung wird verschoben).
- Liegen beim Antippen mehrere Spieler übereinander, erscheint eine kleine Auswahl mit Team, Nummer und Name.

## Kick-off-Empfang (Law 12)

- **Stürmer:** Die vier 2er-Pods (Springer und Heber) stehen im erwarteten Kickbereich, also gegenüber den kickenden Stürmern: zwei Pods etwa 12 m hinter der Mittellinie, zwei etwa 18 m dahinter in den Lücken. Bei geteilter Aufstellung des Gegners liegen sie auf dessen Stürmerseite, bei gleichmäßig verteilten Jägern über die ganze Breite.
- **Hintermannschaft:** wie auf einem Schachbrett in zwei versetzten Reihen gegenüber der kickenden Hintermannschaft. Vorne 9, 10 und 12, dahinter 11, 13 und 14 in den Lücken. Die 15 steht als einziger Back tief hinter den Stürmer-Pods (rund 18 m hinter der vorderen Pod-Reihe), um lange Kicks über die Stürmer abzufangen.

## Spiel verlassen, Statistik und Ticker

- **Spiel verlassen:** Vor dem Verlassen fragt das Spiel „Spiel verlassen?“ mit drei Möglichkeiten. „Bis zum Ende simulieren“ lässt einen Autopiloten den Rest bis zum Abpfiff spielen (vorsichtige Entscheidungen, Taktik-Einstellungen gelten weiter) und zeigt danach Endstand und Statistik. „Im Liveticker weiterverfolgen“ wechselt in den Liveticker: Der Autopilot spielt weiter, jede Szene wird kommentiert, Taktik und Wechsel gehen weiterhin, und mit „Selbst spielen“ kommst du zurück. „Nein, zurück zum Spiel“ bricht ab.
- **Statistikboard:** Nach dem Abpfiff (oder nach der Simulation) erscheinen Endstand und Statistik beider Teams: Ballbesitz und Territorium (nach Spielzeit), Tries, Conversions, Penalty-Kicks, Drop-Goals, erlaufene Meter, Ballträger im Kontakt, Linebreaks (Tackling durchbrochen oder mindestens 10 m ohne Kontakt), Pässe, Offloads, Kicks aus der Hand, Tackles, verpasste Tackles, Tackle-Quote, gewonnene Rucks, Turnover, Handlingfehler, verursachte Penaltys und Karten. Daneben steht der Spielverlauf.
- **Ticker:** Wichtige Ereignisse mit Spielminute (Tries, Kicks aufs Tor, Penaltys, Free Kicks, Karten, Turnover, Abfangen, 50:22, Vorpass, Wechsel, Halbzeit, Abpfiff) erscheinen während des Spiels rechts im Ticker.

## Taktikbildschirm

Der Knopf „Taktik“ neben „Spiel verlassen“ öffnet die Grundeinstellungen. Änderungen gelten sofort, „Zurück zum Spiel“ schließt den Bildschirm.

- **Abwehr am Ruck:** kein Blitz, Blitz (Raum) oder Blitz (Ball) als Grundeinstellung, wenn du am Ruck nichts anderes wählst.
- **Hintermannschaft im Angriff:** Tief stellt die Backs 2,5 m weiter hinten auf (Pässe auf sie +0,5, kaum Vorpass-Risiko). Flach stellt sie 2,5 m näher (Backs im Kontakt +0,5, mehr Vorpass-Risiko).
- **Ball aus dem Ruck:** Schnell lässt der Abwehr nur 60 % der Zeit zum Neuordnen, kostet aber −0,5 im eigenen Ruck. Langsam gibt +0,5 im Ruck, die Abwehr steht komplett, und die Uhr läuft länger.
- **Auswechslungen (Law 3):** bis zu 8 Wechsel. Der Einwechselspieler übernimmt Platz und Position. Gewechselt wird beim nächsten toten Ball, vor dem Anstoß und bei Standards sofort. Ausgewechselte dürfen nicht zurück, Spieler mit Karte können nicht ersetzt werden. Die Einsatzminuten aller Spieler zählen danach für Frische und Verletzungen.

## Müdigkeit im Spiel

- Jeder Spieler startet mit seiner Frische aus dem Vereinsteil (ausgeruht 100 %). Im Spiel sinkt sie mit der Spielzeit (Stürmer stärker als Backs), mit jedem gelaufenen Meter und mit jeder Phase im Kontakt (gebunden in Ruck, Scrum oder Maul, Tackling, Ballträger im Kontakt). Gerechnet wird auf ein ganzes Spiel, unabhängig von der eingestellten Spiellänge: Stürmer landen nach 80 Minuten meist bei etwa 65 %, Backs bei etwa 70 %. In der Halbzeit erholen sich alle um 4 Punkte.
- Unter 70 % werden alle Werte schwächer, wie vor dem Spiel: −0,1 auf alle Würfelboni je 10 % unter 70 %, Tempo bis −15 % bei 40 %. Wer schon müde ins Spiel geht, bekommt nur den zusätzlichen Malus.
- Anzeige: Frische-Balken in der Spielerkarte und eine Ampel (grün bis rot) bei jedem Spieler im Taktikboard, auch bei der Bank. Ein eingewechselter Spieler kommt mit seiner eigenen Frische.
- Taktikboard: Wie im Aufstellungsbildschirm stehen bei jedem Spieler Größe, Gewicht, Tempo, Kraft, Tackle und Pass. Wählst du einen Spieler auf dem Feld und fährst über einen Bankspieler, siehst du beide im Vergleich.

## Würfelfenster

- Jede Probe zeigt nur noch den Wurf, einen zusammengefassten Faktor und die Summe, z. B. „W6 4 + Faktor 3,4 = 7,4“. Der Faktor enthält alle Boni und Mali (Werte, Fans, Führung, Fähigkeiten, Taktik, Distanz). Wer die Einzelposten sehen will, fährt mit der Maus über die Zeile (Tooltip).

## Flugkurve der Kicks

- Jeder Kick fliegt auf einer Wurfparabel (ohne Luftwiderstand). Der Abflugwinkel hängt davon ab, wie weit der Kick im Verhältnis zur Kickweite des Kickers geht: Kurze Kicks sind steil, je näher an der Kickweite, desto flacher, bis 35°. Die Abflachung wächst quadratisch mit dem Anteil an der Kickweite, kurze Kicks bleiben also lange steil.
- Grundwinkel beim kürzesten Kick: Kick-off und Drop-out 76°, Box-Kick 78°, Cross-Kick 68°, normaler Kick 58°, Penalty oder Free Kick zur Seitenlinie 45°. Der Grubber rollt flach über den Boden.
- Aus Weite und Winkel folgen Abfluggeschwindigkeit, Flugzeit (2·v·sin θ / g) und Scheitelhöhe. Das Spiel zeigt sie an, z. B. „Flugkurve: 52° Abflugwinkel, 3,1 s in der Luft, bis 12 m hoch“. Die Flugzeit entscheidet, wer rechtzeitig unter dem Ball ist (Fänger, Jäger, Luftkampf). Bei einem flachen, weiten Kick hat der Fänger mehr Platz, weil die Jäger einen weiteren Weg in kürzerer Zeit haben.

## Besondere Fähigkeiten und Schwächen

Jeder Spieler hat keine, eine oder zwei besondere Eigenschaften. Sie stehen in der Aufstellung unter dem Namen (★ grün = Stärke, ▼ rot = Schwäche), mit Wirkung in den Spielerdetails und in der Spielerkarte im Spiel, und fließen im Würfelfenster in den Faktor ein.

| Eigenschaft | Art | Wirkung |
|---|---|---|
| Kampfgeist | Stärke | Liegt das Team zurück: +0,5 in jedem Kontakt (Tragen, Tackeln, Ruck) |
| Führungsstärke | Stärke | 1 bis 2 Führungsspieler auf dem Feld: +0,25 Moral für das ganze Team. Ab 3 gibt es Reibereien: −0,25 (die Aufstellung warnt) |
| Box-Kick-Spezialist | Stärke | +1 auf Box-Kicks |
| Nervenstarker Kicker | Stärke | +1 auf Kicks aufs Tor (Erhöhung, Penalty, Drop-Goal) |
| Ballräuber | Stärke | +1 im Kampf um den Ball am Ruck als Tackler über dem Ball |
| Sichere Hände | Stärke | +0,5 beim Fangen hoher Bälle und im Luftkampf, +0,3 als Passempfänger |
| Lineout-Springer | Stärke | +0,5 als Fänger in der Lineout |
| Abrissbirne | Stärke | +0,5 beim Durchbrechen und Crash-Ball |
| Offload-Künstler | Stärke | +0,75 auf Offloads |
| Dauerläufer | Stärke | wird 30 % langsamer müde |
| Hitzkopf | Schwäche | ist bei Fouls am Ruck öfter der Schuldige, sieht bei hohen Tacklings eher eine Karte (×1,6) |
| Nervenschwach | Schwäche | ab der 65. Minute bei höchstens 7 Punkten Abstand: −0,75 auf Kicks und Pässe |
| Unsichere Hände | Schwäche | −0,5 beim Fangen und als Passempfänger |
| Konditionsschwach | Schwäche | wird 35 % schneller müde |
| Tackleschwäche | Schwäche | −0,5 beim Tackeln |
| Egoist | Schwäche | −0,5 auf eigene Pässe und Offloads |

Die Eigenschaften gelten für beide Teams. Im Beispielkader hat Rot zwei Führungsspieler (Kaiser, Frank; Fuchs auf der Bank wäre der dritte), Weiß drei (Walsh, Keane, Costa) und damit Reibereien.

## Staffelung im Angriff, flache Abwehrlinie, hinteres Feld

- Angriff: Alle Angreifer stehen nach dem Ruck hinter dem Ball und diagonal nach hinten versetzt (Stürmer 2 bis 8 m, Backs 7 bis 18 m dahinter), damit sie anspielbar sind. Unterstützer laufen zum Ballträger auf einen Platz 2,5 m hinter ihm, und für die Unterstützung am Ruck zählen nur Spieler, die von ihrer Seite (nicht aus dem Abseits) kommen (Law 15).
- Abwehr: Die Linie steht gerade und flach an der Abseitslinie (letzter Fuß im Ruck), mit 5,2 m Abstand. Im Lauf rückt jeder Verteidiger flach vor seinen Gegenspieler, nicht hinter die Höhe des Ballträgers.
- Hinteres Feld: Der Schlussmann steht etwa 24 m tief auf der offenen Seite, der Flügel der geschlossenen Seite 16 m hinter dem Ruck (gegen Box-Kicks und Durchbrüche). Ein Flügel, der so tief steht, bleibt auch im offenen Spiel als Abdecker hinten, statt in die Linie zu rücken.

## Starke Hand und starker Fuß

- Jeder Spieler ist Rechts- oder Linkshänder oder passt beidhändig gleich gut (etwa 55 % rechts, 25 % links, 20 % beidhändig). Ebenso hat er einen starken Fuß: rechts, links oder beidfüßig (etwa 65 %, 25 %, 10 %). Zu sehen in der Aufstellung, beim Vergleich und auf der Spielerkarte im Spiel.
- **Pass:** Aus Sicht des Passgebers (Blick zum gegnerischen Malfeld) gibt bei einem Pass nach links die rechte Hand den Schwung, nach rechts die linke. Geht der Pass zur Seite der schwachen Hand, steigt die Passschwierigkeit um bis zu 1: Weite/20 m, also 0,25 bei 5 m, 0,5 bei 10 m und 1 ab 20 m. Beidhändige Spieler haben keinen Malus.
- **Kick:** Ein schräger Kick (seitlich mindestens ein Viertel der Weite) nach links liegt dem rechten Fuß, nach rechts dem linken. Mit dem schwachen Fuß steigt die Schwierigkeit um bis zu 1: Weite/40 m. Gerade Kicks und beidfüßige Spieler haben keinen Malus. Kicks aufs Tor sind davon ausgenommen.
- In der Würfelprobe steht dann „+schwache Hand“ bzw. „+schwacher Fuß“. Das gilt für beide Teams und für den Autopiloten.

## Maul und Scrum rollen: alle rücken mit

- **Maul:** Schiebt der Maul nach vorn, rücken alle übrigen Angreifer um denselben Raumgewinn nach. Die Verteidiger weichen mit ihrer Abseitslinie (hinterster Fuß ihrer Spieler im Maul, Law 16) zurück. Das gilt für den eigenen Maul und den des Gegners.
- **Scrum schieben (Law 19):** Gewinnst du dein Scrum, bleibt es gebunden, bis die 9 den Ball spielt. Solange es stabil steht, kannst du mit „Scrum schieben“ weiter nach vorn drücken, höchstens zweimal. Jeder Schub ist ein Duell der Packungen (Kraft und Gewicht, jeder weitere Schub −1, weil die Packung müde wird; bei Gleichstand hält der Gegner). Gewonnen: Das Scrum rollt 1 m je Punkt Vorsprung plus 1 m, höchstens 4 m. Alle anderen rücken mit, die Verteidiger bleiben 5 m hinter dem hintersten Fuß (Law 19). Verloren: Das Scrum steht (oder geht bis 2 m zurück), der Schiedsrichter ruft „Use it“ und der Ball muss raus. Kommt die Nr. 8 dabei über die Mallinie, ist es ein Pushover Try.
- Auch eine klar überlegene Gast-Packung (mindestens 2 Punkte Vorsprung) schiebt das Scrum bis 4 m nach vorn, bevor ihre 9 den Ball spielt. Der Autopilot schiebt das eigene Scrum in der gegnerischen 22 meist einmal weiter.

## Die 10 als erste Anspielstation

- Nach Standards ist die 10 die bevorzugte Anspielstation. Sie steht deshalb versetzt zur 9: im Scrum etwa 7 m seitlich und 9 m tief, in der Lineout 10 m hinter der Gasse (Law 18) und 24 m von der Seitenlinie, rund 11 m neben der 9. Die übrigen Backs stehen entsprechend weiter außen.
- Direkt hinter die 9 geht die 10 nur, wenn sie Platz für einen Kick braucht. Dann lässt sie sich etwa 9 m tief in die Tasche fallen.

## Angriff in Bewegung: Passen im Vorwärtslaufen

- Die angreifende Mannschaft will ins gegnerische Malfeld und läuft deshalb auch beim Passen nach vorn. Während der Ball fliegt, laufen Passgeber, Empfänger und alle freien Mitspieler Richtung gegnerische Mallinie: bis 4 m (55 % des eigenen Tempos über die Flugzeit), aber höchstens bis 2,5 m vor einen Gegner. Das gilt für beide Teams.
- Niemand läuft dabei vor den Ball (Abseits). Wer schon vor dem Ball steht, wartet. Der Pass bleibt relativ zum Passgeber seitlich oder nach hinten (Law 11), weil beide gleich weit nach vorn laufen.
- Für die Staffelung weichen freie Spieler, die schon hinter dem Ball stehen, höchstens 1 m zurück. Wer zu tief steht, schließt nach vorn auf.

## Laufwege: Backs weichen aus, Stürmer suchen den Kontakt

- Backs (Nr. 9 bis 15) versuchen, dem Kontakt aus dem Weg zu gehen: Beim Laufen wählen sie unter Laufwegen bis 6 m quer den mit dem größten Abstand zum nächsten Verteidiger (die Lücke). Ein weiter Querlauf kostet etwas, bei fast gleicher Lücke laufen sie lieber gerade. Das gilt für den Gast, den Autopiloten und für Heim-Backs, die nach einem Durchbruch selbstständig weiterlaufen.
- Stürmer suchen den Kontakt: Sie laufen den nächsten Verteidiger vor sich an (höchstens 4 m quer), sonst geradeaus.
- Im Kontakt wählen Gast-Backs den Side-Step, solange Durchbrechen nicht um mehr als 1 besser ist; Gast-Stürmer gehen mit Kraft hinein, außer der Side-Step ist um mehr als 1 besser. Der Autopilot nimmt bei Backs zu 70 % den Side-Step, bei Stürmern zu 80 % das Durchbrechen.

## Breite Hintermannschaft bei Standards

- Gedränge: Die 10 steht nah am Gedränge, 12 und 13 über die offene Seite verteilt (rund 36 % und 62 % des Raums bis zur Seitenlinie), ein Flügel 3 m vor der offenen Seitenlinie, der zweite Flügel auf der geschlossenen Seite, wenn dort mindestens 14 m Platz sind, sonst tief außen. So wird fast die ganze Feldbreite genutzt.
- Gasse: Die Hintermannschaft steht 10 m zurück (Law 18) und reicht bis 5 m vor die gegenüberliegende Seitenlinie.
- Die Verteidigung stellt sich ihren Gegenspielern 1 gegen 1 gegenüber. Dadurch werden auch ihre Abstände größer, und weil Verteidiger den Laufweg rechtzeitig erreichen müssen, entstehen eher Lücken.

## Durchbruch und Unterstützung am Ruck

- **Mitlaufen beim Durchbruch:** Bricht ein Gast-Spieler durch, laufen nicht nur die Stürmer und die 9 mit, sondern auch die Hintermannschaft. Sie formiert sich gestaffelt hinter dem Ball (Innenbacks etwa 6 bis 10 m, Flügel 9 m, Fullback 16 m dahinter), damit die nächste Phase dort weitergehen kann, wo der Durchbruch gestoppt wurde, und der Ball nicht weit nach hinten gespielt werden muss.
- **Tackling ohne Unterstützung (Law 14):** Der getackelte Spieler muss den Ball sofort loslassen. Nach dem Tackling gibt es einen Wettlauf um den Ball: Der Tackler braucht etwa 1 s zum Aufstehen, andere Verteidiger zusätzlich 0,5 s, um von ihrer Seite durch das Tor an den Ball zu kommen. Kommt der erste Mitspieler des Ballträgers mehr als 0,5 s später an als der erste Verteidiger, ist der Ball verloren: Der Verteidiger nimmt ihn auf, ohne dass sich ein Ruck bildet. Das gilt für beide Teams und wird mit den Zeiten angezeigt (z. B. „erster Helfer nach 1,9 s, Weiß nach 1 s“). In der Simulation passiert das etwa zweimal pro Spiel, meist nach einem langen Lauf, bei dem die Unterstützung nicht mitkommt.

## Scrum nach einem Fehler: Begründung

- Wie beim Penalty und Free Kick für Weiß zeigt das Spiel bei jedem Scrum nach einem Fehler erst an, wofür es das Scrum gibt, mit der Regel, und wartet auf „Verstanden, weiter“. Das gilt für beide Teams.
- Gründe: Knock-on (Law 11, mit Spieler, z. B. „Nr. 12 lässt den Pass von Nr. 10 fallen“), Vorpass (Law 11), gestoppter Maul, bei dem der Ball nicht herauskommt (Law 16: Scrum für das Team, das beim Entstehen des Mauls nicht den Ball hatte), schiefer Einwurf (Law 18), Restart-Fehler bei Kick-off oder Drop-out (Law 12), Ball im Malfeld tot (Law 21).
- Hat ein Team das Scrum selbst gewählt (Scrum statt Penalty, Scrum statt Drop-out, Scrum nach zu kurzem Kick-off), geht es ohne Rückfrage weiter. Im Liveticker und beim Simulieren bestätigt der Autopilot selbst.

## Liveticker (Textmodus)

- Statt selbst zu spielen kannst du ein Spiel im Liveticker verfolgen: im Aufstellungsbildschirm über „Liveticker“ oder mitten im Spiel über den Knopf „Liveticker“ oben. Der Autopilot trifft die Entscheidungen für Rot, die Engine würfelt wie sonst auch.
- Jede Szene wird kommentiert, mit Spielminute: Anpfiff und Wiederanstoß, Tries mit Torschütze und Spielstand, Erhöhungen, Straftritte mit Grund, Karten, Turnover, Linebreaks mit Raumgewinn, Kicks, Luftkämpfe, Scrum, Lineout, Maul, Knock-on, Vorpass, Wechsel, Halbzeit und Abpfiff. In ruhigen Phasen beschreibt der Reporter die Lage (Ballbesitz, Meter bis zur Mallinie).
- Ansicht „Text“ (Standard): Zusätzlich wird jeder Spielzug mit Namen beschrieben, z. B. „Seidel passt auf Frank. Frank (10) geht in den Kontakt, 4 m Raumgewinn, Byrne stoppt ihn.“ Dazu kommen Kommentare zur Leistung (★): Meilensteine wie 5, 10, 15 Tackles, 50 oder 100 erlaufene Meter, der 2. Ballgewinn oder schon der 3. Fehler, jeweils mit der aktuellen Note, außerdem „spielt überragend“ ab Note 8 und „kein guter Tag“ unter 4,5. Nach einem Viertel, zur Pause und nach drei Vierteln gibt es einen Formcheck mit dem stärksten und schwächsten Spieler je Team, nach dem Abpfiff den Spieler des Spiels. Die Ansicht „Highlights“ blendet die einzelnen Spielzüge aus und zeigt nur die großen Szenen und die Leistungskommentare. Der Liveticker füllt die ganze Seite. Oben stehen immer Spielstand und Spielzeit, darunter vier aufklappbare Reiter: „Spielsteuerung“ (Ballposition, Pause, Tempo, Text/Highlights, Taktik & Wechsel, Selbst spielen, Zum Abpfiff simulieren), „Livekommentar“, „Aufstellung & Noten“ und „Statistik“. Ein Tipp auf eine Überschrift klappt diesen Reiter auf und die anderen automatisch zu; der offene Reiter nimmt die ganze restliche Höhe ein, von den anderen bleiben nur die Überschriften sichtbar.
- Oben stehen Spielstand und Minute, darunter ein Spielfeld-Streifen mit der Position des Balls (Rahmenfarbe = Team im Ballbesitz). Rechts (auf dem Smartphone darunter) steht die Aufstellung beider Teams mit der Note neben jedem Namen; ausgewechselte Spieler stehen mit „⇄ raus“ und ihrer Note darunter, Spieler auf der Strafbank mit 🟨 oder 🟥. Antippen eines Spielers zeigt, woraus sich seine Note zusammensetzt (z. B. „Tackles 9 (+1,6)“). Der Reiter „Statistik“ zeigt Ballbesitz, Territorium, Linebreaks und Tackles.

## Spielerbewertung (Noten im Spiel)

- Jeder Spieler startet mit der Note 6,0 (Skala 1,0 bis 10,0, eine Nachkommastelle, wie in bekannten Sport-Apps). Wer noch nichts gemacht hat, steht mit „–“ da.
- Gezählt werden je Spieler: Ballträger im Kontakt, erlaufene Meter mit Ball, Linebreaks, ausgespielte Gegner, Pässe, Offloads, Tries, Try-Vorlagen (letzter Pass vor dem Try), Tackles, verpasste Tackles, Ballgewinne (Ruck, Abfangen, im Tackling entrissen), Handlingfehler (Knock-on, Pass kommt nicht an, Ball nicht gesichert), verursachte Penaltys, Karten, Kicks (präzise oder verzogen), Torkicks, gefangene hohe Bälle, Luftkämpfe, Lineout-Bälle und geklaute Einwürfe sowie gewonnene und verlorene Scrums (für die Stürmer 1 bis 8).
- Für alle gleich: Try +0,9, Vorlage +0,45, Linebreak +0,3, ausgespielter Gegner +0,12, Ballgewinn +0,45, Offload +0,2, Handlingfehler −0,4, Penalty −0,4, Gelbe Karte −1, Rote Karte −2,5, Torkick +0,25 (vergeben −0,2).
- Positionsabhängig (je Aktion; Meter je 10 m):

| Position | Kontakt | Meter | Tackle | verpasst | Pass | präziser / verzogener Kick | Besonderes |
|---|---|---|---|---|---|---|---|
| Erste Reihe (1–3) | +0,12 | +0,2 | +0,12 | −0,25 | +0,02 | +0,05 / −0,2 | Scrum gewonnen +0,06, verloren −0,08 |
| Zweite Reihe (4–5) | +0,1 | +0,15 | +0,15 | −0,25 | +0,02 | +0,05 / −0,2 | Lineout-Ball +0,25, geklaut +0,5, Scrum +0,03 / −0,04 |
| Dritte Reihe (6–8) | +0,12 | +0,15 | +0,18 | −0,35 | +0,02 | +0,05 / −0,2 | Ballgewinn +0,6, Lineout-Ball +0,2 |
| Gedrängehalb (9) | +0,05 | +0,1 | +0,1 | −0,3 | +0,03 | +0,06 / −0,12 | |
| Verbinder (10) | +0,05 | +0,1 | +0,1 | −0,3 | +0,04 | +0,08 / −0,12 | Torkick +0,3 |
| Innen (12–13) | +0,1 | +0,12 | +0,12 | −0,35 | +0,03 | +0,06 / −0,12 | Offload +0,25 |
| Außen und Schluss (11, 14, 15) | +0,08 | +0,12 | +0,08 | −0,4 | +0,02 | +0,05 / −0,15 | Hoher Ball gefangen +0,2, Luftkampf +0,3 |

- Aus der Summe S wird die Note mit abnehmendem Zuwachs: 6 + 4 × tanh(S / 7) nach oben, 6 + 5 × tanh(S / 7) nach unten. S = 2 ergibt etwa 7,1, S = 5 etwa 8,5, S = −2 etwa 4,6. Eine 10 oder eine 1 gibt es nur bei außergewöhnlichen Spielen.
- Bei einem Wechsel nimmt der ausgewechselte Spieler seine Zahlen mit, der Eingewechselte startet bei null.
- Das Statistikboard nach dem Abpfiff zeigt die drei besten Noten je Team.
- Steuerung: Pause, Tempo (langsam, normal, schnell), „Taktik & Wechsel“ (Taktik und Auswechslungen wie im Spiel, der Ticker pausiert so lange), „Selbst spielen“ (zurück zur Match-Ansicht) und „Zum Abpfiff simulieren“. Nach dem Abpfiff kommt wie gewohnt das Statistikboard.

## Kontakt: Durchbrechen oder kontrolliert zu Boden

- **Durchbrechen** (auch nach einem Crash-Ball, dann +0,5): Chance auf einen Durchbruch, aber ein kleines Risiko. Wird der Ballträger gestoppt, verliert er den Ball in 6 % der Fälle im Tackling, bei einem klar verlorenen Duell (3 oder mehr Punkte Unterschied) in 14 %. Dann gibt es je zur Hälfte einen Knock-on (Scrum für den Gegner) oder der Tackler reißt ihm den Ball aus den Händen (Turnover).
- **Kontrolliert zu Boden:** keine Chance auf einen Durchbruch, dafür kein Risiko, den Ball im Tackling zu verlieren. Der Ball wird sauber präsentiert (+1 im Ruck).

## Grafik-Ticker

- Der Liveticker hat neben der Textansicht eine eigene grafische Ansicht: über „Grafik-Ticker“ in der Spielvorschau, in der Aufstellung oder oben im Spiel, oder im Liveticker über „Grafik ansehen“.
- Der Autopilot spielt weiter wie im Textmodus, aber auf dem Spielfeld mit allen Animationen. Würfelfenster werden übersprungen. Unter dem Feld stehen nur die letzten drei Highlights (Versuche, Punkte, Karten, Strafen, Linebreaks, Wechsel), keine Beschreibung der einzelnen Spielzüge. Standardsituationen (Scrum, Lineout, Penalty, Kicks, Karten) erscheinen als Einblendung oben auf dem Spielfeld, Versuche und Punkte erst nach der Animation. Dazu Pause, Tempo, „Textansicht“, „Taktik & Wechsel“ und „Zum Abpfiff simulieren“.
- Das Tempo wählst du über Pfeile: ein Pfeil langsam, zwei normal, drei schnell. Im Grafik-Ticker laufen die Animationen bei „schnell“ doppelt so schnell.
- Die Aktionsknöpfe für Spielzüge erscheinen erst nach einem Klick auf „Selbst spielen“. Bis dahin lassen sich keine Spieler anklicken.

## Trikots und Vereinsfarben

- Im Ligaspiel tragen beide Teams ihre Vereinsfarbe aus der Tabelle (z. B. Rot, Blau, Gold, Marine). Spielfeld, Anzeigetafel, Ticker und Statistik zeigen diese Farben, und alle Texte nennen die Teams nach ihrem Trikot („Ballbesitz Blau“).
- Sind die Farben zu ähnlich (gewichteter RGB-Abstand unter 200, etwa Rot gegen Bordeaux, Braun, Orange oder Pink), spielt die Gastmannschaft der Ansetzung im weißen Ausweichtrikot. So sind die Teams immer zu unterscheiden.
- Freundschaftsspiele bleiben bei Rot gegen Weiß.

## Liga, Kalender und Spielplan

Vorbild ist die französische Top 14.

- **Teams:** 14 erfundene Vereine, jeder mit Stadion, Kapazität, Vereinsfarbe und einer Stärke von −6 bis +8. Im Spiel wirkt die Stärke mit dem Faktor 0,35 auf die Bewertungen, weil schon wenige Punkte viel ausmachen.
- **Kader:** Jeder Verein hat bis zu 40 Spieler. Das sind 15 Starter, 8 Bankspieler (5 Stürmer, 3 Backs) und 17 Ergänzungsspieler, oft junge Talente.
- **Gehalt:** Jeder Spieler hat ein Jahresgehalt in Tausend Euro. Es steigt quadratisch mit der Qualität, Stammspieler und erfahrene Spieler bekommen mehr. Die Gehaltssumme eines Kaders liegt bei etwa 8 bis 12 Mio. € und ist die Grundlage für die spätere Finanzplanung.
- **Aufstellung:** 23 der 40 Spieler bilden den Spieltagskader. „Beste Aufstellung“ wählt je Position den stärksten fitten Spieler mit passender Stammposition. Die Bereiche Aufstellung (Forwards und Backs), Bank und Tribüne lassen sich einzeln auf- und zuklappen, jeweils mit Anzahl und durchschnittlicher Stärke. Neben jedem Spieler stehen die Gesamtspielstärke (Durchschnitt aller Werte mit Trainingsstand, als Ampel) und daneben die Form.
- **Spielplan:** Hin- und Rückrunde nach dem Kreisverfahren, 26 Spieltage, meist samstags. Sechs Wochenenden sind spielfrei (Europapokal, Länderspiele). Heim- und Auswärtsspiele wechseln sich ab, höchstens drei in Folge.
- **Punkte:** Sieg 4, Remis 2, Niederlage 0. Offensivbonus (+1) für einen Sieg mit mindestens 3 Versuchen mehr als der Gegner, Defensivbonus (+1) für eine Niederlage mit höchstens 5 Punkten. Rangfolge nach Punkten, dann Punktdifferenz, dann Versuchen.
- **Play-offs:** Barrage (3. gegen 6., 4. gegen 5., jeweils beim besser Platzierten), Halbfinale (1. und 2. gegen die Barrage-Sieger, Heimrecht für die Ersten) und Finale auf neutralem Platz. Bei Gleichstand gewinnt im K.-o.-Spiel das Team mit mehr Versuchen, sonst das Heimteam. Das ist eine vereinfachte Regel statt einer Verlängerung. Platz 13 geht in die Relegation, Platz 14 steigt ab.
- **Kalender:** „Woche starten“ geht Tag für Tag bis Sonntag, mit etwa 0,65 s pro Tag. An jedem Tag mit eingetragenen Einheiten wird trainiert (Standard Montag bis Freitag, morgens und abends), sonntags kommt der Wochenbericht. Bei besonderen Ereignissen und am Spieltag hält der Kalender an. „Stopp“ hält ihn jederzeit an, „Nächster Tag“ geht einen einzelnen Tag weiter.
- **Spieltag:** Das eigene Spiel wird gespielt, im Liveticker verfolgt oder komplett simuliert. Erst danach geht der Kalender weiter. Die übrigen Spiele des Tages werden dann kurz berechnet:
  - Die Versuche sind Poisson-verteilt nach dem Stärkeunterschied (+0,2 Versuche je Bewertungspunkt) und dem Heimvorteil (1,5 Punkte).
  - 72 % der Versuche werden erhöht, dazu kommen Straftritte.
  - Im Schnitt fallen etwa 5,2 Versuche und 47 Punkte pro Spiel, die Heimteams gewinnen rund zwei Drittel.
- **Ligaspiel in der Engine:** Der Gegner spielt mit seiner besten Aufstellung. Die Zuschauer kommen aus dem Stadion des Heimteams: 85 % Heimfans und 7 % Gästefans, im Finale 80.000 Plätze mit je 45 % Fans.

## Spielvorschau

Vor dem Spiel zeigt die Vorschau:
- Stadion und Kapazität.
- Tabellenplatz, Punkte und Form (die letzten 5 Spiele) beider Teams.
- Mannschaftsstärke gesamt, für Sturm, Backs und Bank.
- Saisonwerte: Punkte, Gegenpunkte und Versuche pro Spiel.
- Players to watch: den besten Versuchesammler, den besten Kicker und die besten Spieler (je Position einer). Jeder bekommt eine eigene Beschreibung wie im Stadionheft, zusammengesetzt aus seiner Rolle („Turm in der Lineout“, „Dirigent mit der Nummer 10“), seinem auffälligsten Wert („sein Side-Step lässt Verteidiger ins Leere greifen“), dazu passend eine Besonderheit, das Alter oder die Form. Darunter stehen Stärke und Form. Beim eigenen Team kommen Spieler mit besonderen Umständen dazu.
- Duelle in dieser Saison.
- Kurze Fakten, etwa Serien oder Heimstärke.
- Eine Prognose aus Stärke und Heimvorteil.

Stehen Verletzte in der Startformation, bietet die Vorschau an, die beste Aufstellung zu übernehmen.

## Besondere Ereignisse

Angelehnt an „Anstoß 3“: An jedem Tag passiert mit 9 % Wahrscheinlichkeit einem eigenen Spieler etwas Besonderes, und der Kalender hält an.

- **Wirkung:**
  - Moral wirkt im Spiel mit ±0,3 Bewertungspunkten je Punkt auf alle Werte.
  - Konzentration senkt Passen, Fangen, Ballsicherheit und Kicktechnik um 0,6 je Punkt.
  - Frische ändert sich sofort.
  - Moral und Konzentration wirken für einige Tage.
- **Beispiele:**
  - Nachwuchs: Moral +6 bis +9, Konzentration −3 bis −6, Frische −10 bis −18 % wegen kurzer Nächte. In zwei Varianten schläft das Baby gut, oder der Vater ist mit den Gedanken woanders.
  - Hochzeit, Geburtstagsfeier, Umzug, Erkältung, Lob oder Kritik in der Presse, Nominierung für die Nationalmannschaft.
  - Streit im Training (zwei Spieler), Trauerfall, Werbevertrag, Schulbesuch, Prüfungsstress.
  - Kleine Missgeschicke zu Hause und Grippe: Der Spieler fällt 1 bis 3 Wochen aus.
- **Verletzungen im Training:** Das Grundrisiko je harter Einheit ist 0,3 %. Mit 40 Spielern gibt es etwa eine Verletzung alle ein bis zwei Wochen. Auch sie halten den Kalender an.

## Startbildschirm, Spielstände und neue Spielmodi

Der Startbildschirm bietet die klassische Auswahl: **Neues Spiel**, **Spiel laden** und **Einstellungen**. Läuft bereits eine Saison, erscheint zusätzlich **Weiterspielen**. Im Spiel öffnet der Knopf ☰ in der Navigation das Hauptmenü, dort kann jederzeit in einen von fünf Speicherplätzen gespeichert werden.

**Automatisches Speichern** lässt sich in den Einstellungen ein- und ausschalten. Der Zyklus ist wählbar: täglich, wöchentlich, monatlich oder nach jedem Ligaspiel. Das automatische Speichern belegt einen eigenen Platz ("Autosave") und überschreibt keinen manuellen Spielstand.

**Neues Spiel** kennt zwei Modi:

- *Verein übernehmen*: Land und Liga wählen, dann einen bestehenden Verein mit seiner Stärke aus der Liste übernehmen.
- *Verein gründen*: Name, Stadt, Vereinsfarbe und Land festlegen. Der neue Verein startet in der untersten Liga dieses Landes, mit etwas schwächerem Kader und kleinerem Stadion als die Konkurrenz.

Verfügbare Länder und Ligen:

| Land | Liga 1 | Liga 2 | Liga 3 |
|---|---|---|---|
| Frankreich | Élite 1 (14) | Élite 2 (14) | Nationale 3 (12) |
| Deutschland | Rugby-Bundesliga (12) | 2. Rugby-Bundesliga (10) | Regionalliga (10) |
| England | Premier Division (12) | Championship (12) | National One (14) |

Jede Liga spielt Hin- und Rückrunde, die letzten zwei Plätze sind Abstiegsplätze. Auf- und Abstieg zwischen den Ligen folgen in einer späteren Ausbaustufe.

Solange die Demo läuft, startet das Spiel wie gewohnt direkt mit RC Rheintal. Der Startbildschirm lässt sich in der Demo mit dem Zusatz `?start` an der Adresse aufrufen.

## Mentale Werte: Disziplin, Spielübersicht, Kreativität

Jeder Spieler hat drei zusätzliche Bewertungen (1–100). Sie erscheinen in der Spielerkarte, im Spielervergleich und fließen in die Gesamtstärke ein.

**Disziplin** bestimmt, wie oft ein Spieler technische Verstöße begeht. Bei Disziplin 59 (Profi-Durchschnitt) gilt die bisherige Grundchance, bei 99 halbiert sie sich, bei 19 steigt sie um die Hälfte. Das wirkt auf:

- Hände im Ruck und Abseits am Ruck (Law 15): zählt der Schnitt der Spieler bis 6 m am Ruck, und der Schuldige ist meist der Undisziplinierteste von ihnen.
- Erschöpfte Stürmer, die nicht hinter die Abseitslinie zurückkommen.
- Hohe Tacklings und die Karte dafür (Law 9).
- Die 10-m-Regel beim Kick-off und beim Kick im offenen Spiel (Law 10.4).
- Flanker, die sich zu früh aus dem Scrum lösen (Law 19).

**Spielübersicht** entscheidet, ob ein Spieler freie Räume und offene Lücken überhaupt sieht. Wer das Spiel gut liest, bezieht Verteidiger weiter voraus in seinen Laufweg ein (6 bis 24 m) und sucht breiter nach einer Lücke (2,5 bis 9 m seitlich). Stürmer mit Spielübersicht ab 70 laufen in eine offene Lücke, statt den Kontakt zu suchen. Im Autopiloten findet ein Passgeber mit viel Übersicht öfter den Mitspieler mit dem meisten Raum.

**Kreativität** bestimmt, was der Spieler aus der gesehenen Chance macht. Kreative Spieler laufen schräg in die Lücke, statt gerade in den nächsten Verteidiger, und versuchen im Kontakt öfter einen Offload. Mit wenig Kreativität trifft der Laufweg die Lücke nur ungenau.

Trainiert werden die mentalen Werte nebenbei: Disziplin im Standardtraining, Spielübersicht und Kreativität im Set-Play-Training, gezielt auch als Schwerpunkt im Einzeltraining.

## Schwache Hand und schwacher Fuß trainieren

Im Einzeltraining gibt es die Programme **Schwache Hand** und **Schwacher Fuß**. Jede Einheit gleicht die schwache Seite um bis zu 1 Prozentpunkt an (junge, frische Spieler schneller, ältere langsamer). Der Malus für Pässe und Kicks zur schwachen Seite sinkt im gleichen Verhältnis; bei 100 % gilt der Spieler als beidhändig bzw. beidfüßig. Der Fortschritt steht in der Aufstellung und in der Spielerkarte, z. B. „Rechtshänder (links 40 %)“.

## Kickspiel und Spielintelligenz

Beide Teams entscheiden nach Feldzone, Taktik, Spielstand und freiem Raum, ob und wie sie kicken (gilt für den Gast immer, für dein Team, wenn du simulierst oder zuschaust):

| Zone | Verhalten |
|---|---|
| Eigene 22 | Befreien, meist direkt ins Aus (Raumgewinn nur aus der eigenen 22, Law 18), sonst Box-Kick oder langer Kick |
| Eigene Hälfte | Kicks für den Raumgewinn: lang ins Feld oder Box-Kick zum Erobern. Nach vielen Phasen ohne Raumgewinn steigt die Kick-Lust |
| Gegnerische Hälfte | Geduldig Phasen spielen. Gekickt wird nur taktisch: Chip, Grubber oder langer Kick, wenn das Hinterfeld offen ist (kein Verteidiger 12 m hinter dem Ball) |
| Gegnerische 22 | Fast nie, denn ein sauber gefangener Kick erlaubt dort eine Mark (Law 17). Höchstens Grubber oder Cross-Kick auf den freien Flügel |

Lange Kicks und Box-Kicks aus dem Spiel zielen deshalb immer vor die gegnerische 22.

**Taktik:** Unter Taktik stellst du *Kickspiel* (Raumgewinn, ausgewogen, Ballbesitz) und *Risiko* (sicher, normal, mutig) ein. Mutige Teams versuchen mehr Offloads, kicken öfter in freien Raum und gehen nahe am Malfeld mit dem Straftritt lieber in die Lineout. Jeder Gegner hat einen eigenen, festen Stil.

**Spielstand und Restzeit:** In den letzten 15 % der Spielzeit behält ein zurückliegendes Team den Ball und kickt Straftritte bei mehr als 3 Punkten Rückstand ins Aus statt aufs Tor. Ein knapp führendes Team spielt sicher und sucht Raumgewinn.

**Feldposition in den Texten:** Zwischen Mittellinie und 22 wird ab der Mittellinie gezählt („12 m in der Hälfte von Rot“), innerhalb der 22 als Abstand zur Mallinie („8 m vor dem Malfeld von Rot“).

## Ruck: Tempo der Unterstützung und „Ball nicht freigegeben“

Am Ruck zählt, wer zuerst über dem Ball ist. Für jede Sekunde, die der erste Helfer vor (oder nach) dem ersten Verteidiger ankommt, gibt es +1,2 (bzw. −1,2) im Ruck-Duell, höchstens ±2. Wer seine Unterstützer nah am Ballträger hat, sichert den Ball also deutlich leichter.

**Ball nicht freigegeben (Law 14):** Ist ein Verteidiger auf den Beinen vor den Helfern über dem Ball, muss der Getackelte den Ball sofort freigeben. Je länger seine Helfer brauchen (bis 0,5 s, danach ist der Ball ohnehin verloren), desto öfter hält er ihn zu lange fest: bis zu 35 %, mal Disziplin-Faktor, gegen einen Ballräuber (Jackal) das 1,5-Fache. Das gibt einen Straftritt für die Verteidigung.

## Kicks: Mark-Risiko, Befreiungskicks, Spiel breit machen

- **Mark-Risiko:** Kurz vor der gegnerischen 22 und in ihr wird kein hoher Kick gespielt, den der Gegner sauber fangen und mit einer Mark beantworten könnte (Law 17). Ausnahmen: ein Jäger (schneller Flügel, Center oder Schlussmann) steht für einen Box- oder Cross-Kick bereit, oder das Hinterfeld ist offen. Sonst wählt das Team den flachen Grubber.
- **Befreiungskicks:** Aus der eigenen 22 gehen rund 80 % der Kicks direkt ins Aus, und zwar weit ins Publikum (mehr als 4 m hinter die Seitenlinie). Dann gibt es keinen schnellen Einwurf, das Spiel beruhigt sich und ein Konter wird verhindert.
- **Spiel breit machen und Pop-Pass:** Steht die Abwehr eng (weniger als 40 m breit), zieht der Gegner das Spiel öfter in die Breite. Klafft zwischen zwei Verteidigern eine Lücke von mindestens 9 m, schickt der Spielmacher je nach Spielübersicht einen Läufer mit einem Pop-Pass nach innen hinein. Der Läufer zielt dann in die Lücke, auch wenn er Stürmer ist.

## Vollbild der grafischen Anzeige

Der Knopf mit den vier Ecken unten rechts im Spielfeld schaltet das Vollbild ein und aus (auch mit Esc). Das Spielfeld passt sich automatisch an die Bildschirmgröße an. Auf dem Handy dreht die Anzeige nach Möglichkeit ins Querformat, die Steuerung steht dann als schmale Spalte rechts neben dem Feld; im Hochformat steht sie darunter. Erlaubt der Browser kein echtes Vollbild (etwa in einem eingebetteten Fenster), füllt das Spielfeld das ganze Fenster.

## Spielerdetails

Jeder Spieler hat eine eigene Detailseite mit fünf Reitern. Du erreichst sie über den Kader (Spieler anklicken, „Spielerdetails ▸“ oder „Vertrag ▸“) oder über einen Namen im Finanzbereich. Oben bleibt die Navigation mit dem Hauptmenü ☰, mit ‹ › blätterst du durch den Kader, „←“ führt zurück zur Seite, von der du kamst.

- **Übersicht:** Position, Alter, Größe, Gewicht, Stärke, Form, Marktwert, Gehalt, Vertragsende. Ein Hinweis erscheint, wenn der Vertrag ausläuft oder der Spieler gelistet ist.
- **Werte:** alle Bewertungen mit Trainingsstand, starke Hand und Fuß, Talent, Pass- und Kickweite.
- **Form & Fitness:** Form, Frische, Kondition, Konstitution, Verletzung, besondere Ereignisse, Versuche und Punkte der Saison.
- **Vertrag:** Gehalt, Laufzeit, im Verein seit, Ausstiegsklausel, Verlängerung verhandeln, Transfer- und Leihliste.
- **Vereinshistorie:** frühere Vereine mit Zeitraum, Spielen und Versuchen, Leihstationen markiert.

## Finanzbereich

Unter „Finanzen“ in der Navigation (auch erreichbar aus dem Kader und den Spielerdetails):

- **Übersicht:** Kontostand, Transferbudget, Gehaltsbudget und dessen Auslastung, Prognose für die Saison (Zuschauer, Sponsoren, TV-Gelder gegen Gehälter, Staff und Betrieb), letzte Vorgänge.
- **Verträge:** alle Spieler mit Gehalt, Vertragsende und Marktwert, sortierbar. Auslaufende Verträge stehen oben und sind markiert.
- **Transferliste** und **Leihen:** Spieler aufnehmen oder herunternehmen; angezeigt wird, wie viele Vereine sie beobachten.
- **Kaderplanung:** je Positionsgruppe Anzahl, Durchschnittsalter, Durchschnittsstärke und auslaufende Verträge.

**Vertragsverlängerung:** Der Spieler fordert ein Gehalt nach seiner aktuellen Stärke, sein Alter und seiner Form (ältere Spieler wollen für lange Verträge mehr). Ab der Forderung unterschreibt er, bis 10 % darunter nur, wenn er dem Verein verbunden ist. Ab 34 Jahren unterschreibt niemand mehr als zwei Jahre. Die Summe der Gehälter darf das Gehaltsbudget nicht übersteigen.

**Marktwert:** steigt mit der Stärke, ist bei jungen Spielern höher und bei älteren niedriger; ein auslaufender Vertrag drückt ihn stark, weil der Spieler im Sommer ablösefrei gehen kann.

Noch nicht enthalten: Angebote anderer Vereine, Ablöseverhandlungen, Leihverträge mit Laufzeit, Neuverpflichtungen und das Ende auslaufender Verträge beim Saisonwechsel.

## Ligen weltweit und Spielervielfalt

- 16 Länder: die Top 15 der Weltrangliste der Männer (Stand Dezember 2026: Neuseeland, Frankreich, Irland, Südafrika, Schottland, England, Australien, Argentinien, Wales, Fidschi, Japan, Italien, Georgien, USA, Samoa) und Deutschland.
- Jedes Land hat ein bis drei Spielklassen mit eigener Größe, Stärke, Stadiongröße, TV-Geldern und Ticketpreis. Alle Vereine und Spieler sind erfunden, die Ligen tragen eigene Namen.
- Jeder Spieler hat eine Nationalität. Etwa vier von fünf Spielern kommen aus dem Land der Liga, die übrigen sind Legionäre, meist von den Pazifikinseln (Fidschi, Samoa, Tonga), aus Südafrika, Neuseeland und Argentinien.

## Transfers und Leihen

- **Transferfenster:** Sommer (Saisonbeginn bis 30. September) und Winter (Januar). Außerhalb davon gibt es keine Angebote und keine Wechsel; vereinslose Spieler dürfen jederzeit unterschreiben.
- **Angebote anderer Vereine:** Spieler auf der Transfer- oder Leihliste bekommen im Fenster Angebote, sehr wertvolle Spieler gelegentlich auch ungefragt. Ein Angebot gilt fünf Tage. Annehmen, ablehnen oder nachverhandeln: Liegt die Forderung im Rahmen des Vereins, gilt sie; sonst bessert er einmal nach (letztes Angebot) und zieht bei einer weiteren Forderung zurück. Die Hälfte jeder Ablöse geht ins Transferbudget.
- **Ausstiegsklausel:** Zahlt ein Verein die festgeschriebene Summe (selten), geht der Spieler sofort.
- **Leihen:** Der aufnehmende Verein zahlt einen Anteil am Gehalt, die Leihe endet Ende Januar oder Ende Mai. Der Spieler kehrt mit seinem Trainingsstand zurück. Eingeliehene Spieler (bis 23 Jahre oder Ergänzungsspieler) kosten nur den eigenen Gehaltsanteil, der abgebende Verein verlangt mindestens 40 bis 80 %.
- **Transfermarkt:** Jede Woche rund 60 Spieler von Vereinen aus aller Welt (auch aus der eigenen Liga) und vereinslose Spieler, filterbar nach Position, Nationalität, Liga-Land, Ablöse und Leihe. Ablöseverhandlung über höchstens drei Runden, ein zu niedriges Gebot (unter der Hälfte) beendet sie sofort. Der Spieler fordert etwas mehr Gehalt als bei einer Verlängerung, deutlich mehr, wenn er stärker ist als das eigene Team. Geprüft werden Transferbudget, Kontostand, Gehaltsbudget und die Kadergröße (höchstens 45, mindestens 23).
- **Wechsel unter anderen Vereinen:** Im Fenster wechseln jede Woche einige Spieler zwischen anderen Vereinen, auch innerhalb der eigenen Liga (Transfernews).
- **Kader folgen den Wechseln:** Wer von einem Ligarivalen gekauft wird, fehlt dort; ein an einen Rivalen verkaufter Spieler steht in dessen Kader und spielt gegen den alten Verein. Das gilt für Tabelle, Vorschau und Spiel.
- **Vorverträge:** Ab Januar kann ein Spieler mit auslaufendem Vertrag bei einem anderen Verein unterschreiben (weniger loyale Spieler eher). Dann ist keine Verlängerung mehr möglich, er geht im Sommer ablösefrei. Am 1. März erinnert der Kalender an alle auslaufenden Verträge.

## Saisonwechsel

- Die neue Saison beginnt ein Jahr später (Termine und Pausen verschieben sich mit).
- Alle Leihen enden, Verträge, die am 30. Juni ausliefen, und Spieler mit Vorvertrag verlassen den Verein.
- Saisonbilanz: Einnahmen minus Gehälter, Staff und Betrieb gehen aufs Konto. Neues Transferbudget: Grundbetrag nach den Einnahmen plus ein Viertel des Überschusses plus die Hälfte des nicht ausgegebenen Budgets.
- Fehlen danach Spieler für einen Spieltagskader (23), rücken die besten Jugendspieler auf.

## Jugend (U20) und Akademie

- Die Jugend hat bis zu 24 Spieler von 16 bis 19 Jahren. Sie werden jede Woche besser, Richtung ihres verdeckten Potenzials, schneller in einer besseren Akademie.
- Das Potenzial wird in Sternen geschätzt; je besser die Akademie, desto genauer.
- **Hochziehen:** erster Profivertrag über drei Jahre, das Talent bleibt im Trainingsstand erhalten.
- **Talentsuche:** Talente anderer Akademien weltweit gegen Ausbildungsentschädigung abwerben. Kommt die eigene Akademie nicht an ihre heran, wechselt nur jedes dritte.
- **Akademie ausbauen:** Stufen 1 bis 5 (250 bis 1.500 T€). Der neue Jahrgang zur neuen Saison hat 3 plus Stufe Talente. Wer 20 wird und nicht hochgezogen ist, verlässt den Verein.

## Moral

- Jeder eigene Spieler hat eine Moral von 0 bis 100 (60 normal), angezeigt als Gesicht in der Aufstellung und im Reiter „Moral“ der Spielerdetails mit allen Einflüssen.
- Jeden Sonntag bewegt sie sich um gut ein Drittel Richtung Zielwert (Musterprofis langsamer). Einflüsse:
  - **Spielzeit gemessen an der Rolle:** Stammspieler (Bester seiner Stammposition) auf der Bank −12, gesetzt +4; Rotationsspieler mit Einsätzen +3, ohne −5; Ergänzungsspieler, der seine Chance bekommt, +6.
  - **Vertrag:** unterbezahlt −8, gut bezahlt +4, langer Vertrag +2, auslaufender Vertrag ab Januar −4, seit vier Jahren im Verein +3, Leihspieler will sich empfehlen +3.
  - **Transfer- und Leihliste:** −10 bzw. −4 (junge Spieler freuen sich auf Spielpraxis +2).
  - **Mannschaft:** neu im Verein +6 (sechs Wochen), einziger Landsmann −3 (am Anfang −6), viele Landsleute +2, ein oder zwei Führungsspieler +2, drei oder mehr −2, Diven im Kader bis −4, Teamplayer bis +3, mehrere Wechselwillige −3.
  - **Erfolg und Persönliches:** letzte fünf Spiele bis ±10, Topform +3, Formtief −3, verletzt −6.
- Diven nehmen Negatives doppelt so schwer, Teamplayer halb so schwer.
- **Wirkung:** im Spiel auf alle Werte (wie Ereignisse, etwa ±3 Bewertungspunkte), im Training bis 10 % weniger Zuwachs, bei Verhandlungen höhere Forderungen. Unter 25 lehnt ein Spieler jede Verlängerung ab und äußert einen Wechselwunsch (andere Vereine bieten dann eher). Sehr zufriedene Spieler unterschreiben etwas unter ihrer Forderung.
- **Gespräche** (höchstens alle zwei Wochen): Loben (wirkt bei guter Form), Kritisieren (stachelt Kämpfer und Musterprofis an, steigert ihre Form, kränkt Diven), Einsatz versprechen (sofort besser, aber in drei Spielen mindestens 40 Minuten, sonst −20), Perspektive aufzeigen (wirkt bei jungen Spielern).

## Neue Stärken und Schwächen

- Widersprüchliche Paare kommen nie zusammen vor (zum Beispiel Nervenstarker Kicker und Nervenschwach, Sichere und Unsichere Hände, Dauerläufer und Konditionsschwach, Führungsstärke und Egoist oder Diva).
- Stärken: Tackle-Maschine (+0,5 Tackling), Haken-Schläger (+0,75 Side-Step), Kick-Taktiker (+0,5 taktische Kicks), Big-Game-Spieler (+0,5 in knappen Schlussphasen), Gedrängespezialist (+0,3 je Spieler der ersten Reihe im Scrum, höchstens +0,6), Eisenhart (40 % weniger Verletzungen), Musterprofi (+15 % Training, stabile Moral), Teamplayer (gelassen, gute Stimmung), Ruhepol (seltener Täter bei Fouls und Karten).
- Schwächen: Kickschwach (−0,5 Kicks), Verletzungsanfällig (+50 % Verletzungen), Trainingsfaul (−20 % Training), Diva (empfindlich, Unruhe im Team).

## Aufstellung: Schnellauswahl

- „Beste Aufstellung nach“ Stärke, Frische, Form oder Moral: je Position der beste fitte Spieler nach diesem Merkmal, bei Gleichstand der stärkere, dazu eine ausgewogene Bank.

## Spielversion und Testversion

- **Spielversion:** feste Seite zum Spielen, startet im Hauptmenü und speichert unter eigenen Schlüsseln. Sie wird nur aktualisiert, wenn der Stand aus der Testversion freigegeben wird („live schalten“).
- **Testversion (Demo):** hier landen neue Änderungen zuerst. Sie hat einen eigenen Speicher, damit Tests den echten Spielstand nie verändern. Beim ersten Start übernimmt sie einmalig einen vorhandenen Stand.
- **Spielstand als Datei:** Im Hauptmenü lässt sich der laufende Stand herunterladen oder kopieren und in der anderen Version aus einer Datei oder eingefügtem Text laden.


## 3D-Ansicht

- **Penalty zur Seitenlinie:** Auch der Kick to Touch des Gasts ist zu sehen: Der Kicker geht an die Marke, der Ball fliegt etwa 25 m nach vorn über die Seitenlinie, dann folgt die Lineout mit eigenem Einwurf (Law 20).

- **Try in 3D:** Jeder Versuch wird aufgezeichnet (auch im Textticker). Der Knopf „🎥 Try in 3D“ auf dem Spielfeld und im Liveticker zeigt die letzten rund 15 Sekunden vor dem Ablegen im 3D-Stadion, die letzten 2,6 Sekunden in Zeitlupe. Kameras: TV (Haupttribüne), Hinter dem Ball, Hinter dem Mal, Frei drehen. Tempo ½×, 1×, 2×, mit Zeitleiste zum Spulen. Bei mehreren Versuchen lässt sich jeder einzeln auswählen.
- **Ganzes Spiel in 3D:** Der Knopf „3D“ in der Zoomleiste zeigt das laufende Spiel im Stadion statt in der Draufsicht, mit denselben Kameras. Zum Planen eigener Spielzüge zurück auf „2D“ schalten.
- **Zeitversetzt im Grafik-Ticker:** Im Grafik-Ticker mit 3D rechnet der Autopilot jeweils bis zur nächsten Standardsituation (Scrum, Lineout, Penalty, Karte, Punkte, Pfiff) voraus, höchstens eine Spielminute. Die 3D-Ansicht spielt diese Szenen dann ohne Pausen ab: Die Laufwege gehen über die Zuggrenzen hinweg flüssig ineinander über, Neuaufstellungen laufen die Spieler als eigenen Weg. Kommentar, Spielstand und Uhr erscheinen erst, wenn die Szene gezeigt wird. Schaltet man zurück auf 2D oder übernimmt selbst, wird das bereits Berechnete sofort angezeigt.
- **Spieloffizielle (Law 6):** Der Schiedsrichter hält sich nah am Ball, etwa 3 m hinter dem Ball auf der Seite des angreifenden Teams und 5 m seitlich zur Feldmitte (an der Lineout 7 m im Feld), so sieht er Ruck, Scrum und Abseitslinie von der Seite. Er läuft höchstens 7,5 m/s und kommt nach langen Kicks etwas später an. In 3D stehen dazu zwei Assistenten mit Fahne knapp außerhalb der Seitenlinien: Der auf der Ballseite folgt dem Ball, der andere hält die Höhe der hintersten Abwehr; beide bleiben zwischen den Mallinien. In 2D ist nur der Schiedsrichter zu sehen (Kreis „SR“). Die Trikotfarbe wird so gewählt, dass sie sich von beiden Teams unterscheidet.
- **Publikum in 3D:** Die Tribünen füllen sich nach der echten Zuschauerzahl im Verhältnis zur Stadiongröße, Gästefans sitzen als Block in der Kurve, die meisten Fans tragen Vereinsfarben. Oben links steht die Zahl der Zuschauer und die Auslastung. Spruchbänder der Heim- und Gästefans hängen an den Rängen.
- Grafikstil: Anime-Look mit Cel-Shading (harte Licht- und Schattenstufen), schwarzen Konturen, Figuren mit Haaren und Augen, Laufzyklus mit Kniebeuge und gegengleichem Armschwung.
- Das Stadion: Spielfeld mit allen Linien nach Law 1, Malstangen 5,6 m breit mit Querlatte auf 3 m, Tribünen mit Publikum in den Vereinsfarben. Die 3D-Grafik wird erst beim ersten Öffnen geladen.


## Jahresplan und Sponsoren

Umgesetzt in `packages/shared/src/league/planner.ts` und `sponsors.ts`, Oberfläche „Jahresplan“ und Finanzen › Sponsoren.

- **Trainingslager:** Inland (Sportschule, keine Reisetage, 18 T€/Tag, Faktor 1,1), Warmwetter Algarve (je 1 Reisetag, 32 T€/Tag, Faktor 1,15), Höhentraining Tirol (je 1 Reisetag, 38 T€/Tag, Faktor 1,12, Kondition ×1,35), Übersee Stellenbosch (je 2 Reisetage, 60 T€/Tag, Faktor 1,2, Jetlag −8 % Frische). 4, 7 oder 10 Lagertage. Kosten in Liga 2 ×0,7, darunter ×0,45. Reisetage: kein Training, Frische −4. Je Lagertag Mannschaftsgefühl +1,2 bis +2,6. Ereignisse: Heimweh (Moral −8, Konzentration −2 für eine Woche; junge und ausländische Spieler, ab Tag 4 und in Übersee häufiger), Zoff im Zimmer (10 %), gelungener Teamabend (15 %), Lagerkoller ab Tag 6.
- **Vereinsereignisse:** Fanclubtreffen, Tag der offenen Tür, Autogrammstunde, Benefizaktion, Mannschaftsabend, Weihnachtsfeier (nur November/Dezember), Sponsorenabend (Angebote 60 Tage +5 %). Wirkung auf Mannschaftsgefühl, Popularität, Stimmung und Frische.
- **Regeln:** nur ab morgen, nicht an eigenen Spieltagen (auch nicht An- und Abreise), keine Überschneidung, bis Saisonende. Kosten am ersten Tag. Absage bis 7 Tage vorher kostenlos, danach 50 %.
- **Mannschaftsgefühl** 1–100: Moralfaktor (Wert − 50)/6, sinkt sonntags um 1 zur Mitte. **Popularität** 1–100: Startwert aus Stadion und Liga, +1 je Sieg, −0,5 je Niederlage, langsam zurück zum Startwert.
- **Sponsoren:** Flächen Hauptsponsor (40 % des Sponsorentopfs), Ausrüster 15 %, Ärmel 10 %, Rücken/Hose 10 %, Bande 25 %, Stadionname 20 % zusätzlich. Topf = Kapazität × 0,35 + TV × 0,5. Faktoren: Popularität (0,7 + 0,6 × Pop/100), Tabellenplatz (1,15 bis 0,85), Stadion gegenüber dem Ligaschnitt (Exponent je Fläche 0,1 bis 0,8), Sponsorenabend. Drei Angebote je Anfrage (alle 14 Tage, 14 Tage gültig): 78 bis 108 % des Werts, 1 bis 3 Saisons, teils mit Siegprämie und dafür niedrigerem Fixum. Verdeckte Grenze 104 bis 120 %: Forderung bis dahin wird angenommen, darüber kommt ein letztes Angebot, ein zweites Pokern (oder über 135 %) beendet die Gespräche. Freie Flächen bringen über kleine Partner 20 bis 40 % (Stadionname nichts). Auslaufende Flächen bekommen Anschlussverträge ab der nächsten Saison.

## Fähigkeiten passend zu Position und Werten

`traitFits` in `packages/shared/src/traits.ts`: Box-Kick-Spezialist nur Gedrängehalb (Kicken ab 40) oder Verbinder (ab 55); Nervenstarker Kicker nur Hintermannschaft mit Kicken ab 55 und Kicktechnik ab 45; Kick-Taktiker 9, 10, 12, 13, 15 mit Kicken ab 50; Kickschwach nur Hintermannschaft; Lineout-Springer nur 4 bis 8 ab 1,88 m; Gedrängespezialist nur Erste Reihe; Ballräuber 2, 6, 7, 8, 12, 13 mit Tackletechnik ab 50; Sichere Hände Fangen ab 50; Unsichere Hände Fangen bis 70; Abrissbirne Stürmer, Center und Außen mit Kraft ab 50; Offload-Künstler Passen ab 40; Tackle-Maschine Tackletechnik ab 50; Tackleschwäche bis 70; Haken-Schläger Hintermannschaft, 7 und 8 mit Side-Step ab 50. Neue Spieler bekommen nur passende Fähigkeiten; unpassende in alten Spielständen (Kader, Jugend) werden beim Laden durch eine passende derselben Art ersetzt.

## Saisonstart, Transfers, Stadion, Fanartikel und Mitarbeiter

- **Saisonstart:** Jede Saison (auch ein neues Spiel) beginnt am 1. August mitten in der Sommerpause. Bis zum ersten Spieltag Anfang September bleibt Zeit für Vorbereitung, Trainingslager und Transfers.
- **Transfers in zwei Schritten:** Zuerst einigt man sich mit dem Spieler über Laufzeit und Gehalt (nach vier Absagen bricht er ab). Erst danach verhandelt sein Verein über die Ablöse (drei Runden). Vereinslose unterschreiben direkt.
- **Auslaufende Verträge:** Läuft der Vertrag eines Spielers aus, zieht sein Verein mit einem eigenen Gehaltsangebot nach; man muss es überbieten, die Ablöse ist dafür deutlich niedriger. Von Januar bis Mai wird daraus ein ablösefreier Vorvertrag, der Spieler kommt am 1. Juli. Umgekehrt bieten andere Vereine eigenen Spielern mit auslaufendem Vertrag Geld; man darf eine Woche lang nachziehen (mindestens gleich viel bieten), sonst unterschreibt er dort.
- **Stadion:** Tribünen (mehr Plätze, im 3D-Stadion mehr Ränge), Gastronomie, Anzeigetafel, Ordner, Parkplätze, Dach, Flutlicht und Fanshop. Jede Stufe kostet Bau, Bauzeit und Betrieb und erhöht die Anziehungskraft. Zuschauer = Nachfrage (Stadiongröße der Region, Popularität, Anziehungskraft) × Preiswirkung, höchstens die Plätze. Billigere Karten füllen das Stadion, bringen aber weniger je Platz.
- **Fanartikel:** Sortiment, Preise und Lager selbst steuern, Ware mit Mengenrabatt bestellen. Verkauft wird wöchentlich im Fanshop (vor allem in Heimspielwochen) und optional online (Einrichtung, Gebühren, Versand). Trikots gelten eine Saison.
- **Mitarbeiterstab:** Cheftrainer, Co-Trainer, Sturm- und Hintermannschaftstrainer, Athletiktrainer, Videoanalyst, Mannschaftsarzt, Physiotherapeut und Sportpsychologe. Kompetenz 50 ist neutral; Boni bzw. Abzüge auf Trainingseffizienz je Bereich, Verletzungsrisiko, Verletzungsdauer, Regeneration und Moral. Fehlende Pflichtstellen kosten Leistung, Entlassungen eine Abfindung.
- **Stadion-Neubau:** Das Fundament (Vereinsstadion, Modernes Stadion, Großes Stadion, Arena) begrenzt, wie weit Tribünen und Einrichtungen ausgebaut werden können. Ein Neubau auf einem höheren Fundament bringt deutlich mehr Plätze, mehr Anziehungskraft und schaltet weitere Stufen frei (z. B. Gastronomie bis Premium-Restaurant). Er dauert 40 bis 70 Wochen, gespielt wird solange im alten Stadion. Die Fans der Region bleiben dieselben: Ein großes Stadion füllt sich erst mit Popularität und Erfolg.
- **Verschiedene Einheiten am Tag:** Die Blöcke des Wochenplans verteilen sich reihum auf die Trainingszeiten, so dass morgens und abends verschiedene Inhalte trainiert werden. Jede Tageszeit kann im Trainingsplan zusätzlich selbst belegt werden („nach Plan“ oder ein bestimmter Bereich).

## Statistik und Vereinsgeschichte

- Der Reiter „Statistik“ zeigt vom ersten Tag an die Geschichte seit 2001/02: Meister und Rekordmeister jeder Liga, die Sieger der Vereinspokale, die Titel des eigenen Vereins, die ewigen Try-Scorer und den Direktvergleich mit jedem Gegner der Liga.
- Die Geschichte vor Spielbeginn ist erfunden, aber immer gleich (abhängig von der Stärke der Vereine). Bei den Länderturnieren stehen bis 2025 die echten Sieger: Weltmeisterschaft seit 1987, Six Nations seit 2000 (mit Grand Slams), Rugby-Europameisterschaft seit 2017.
- Jede gespielte Saison wird beim Saisonwechsel eingetragen: Meister, eigener Platz, Pokal- und Turniersieger, eigene Spiele (für den Direktvergleich) und die Versuche der eigenen Spieler (für die ewigen Try-Scorer).

## Internationale Wettbewerbe

- Vereinspokale: Europapokal (24 Erstligisten aus Frankreich, England, Irland, Wales, Schottland und Italien), Euro-Challenge (die nächsten 24, dazu Georgien) und Super Rugby (Neuseeland, Australien, Fidschi, Japan).
- Startplätze: In der ersten Saison nach Vereinsstärke, danach nach der Abschlusstabelle der eigenen Liga (Meister zuerst).
- Ablauf: Gruppen zu sechs (gesetzt nach Stärke), vier Gruppenspiele an den ligafreien Wochenenden im Dezember und Januar. Die beiden Besten jeder Gruppe (Super Rugby: die vier Besten) spielen Viertelfinale, Halbfinale und Finale (Februar und März).
- Gruppenpunkte wie in der Liga: Sieg 4, Remis 2, Offensivbonus bei mindestens drei Versuchen mehr, Defensivbonus bei höchstens fünf Punkten Rückstand. K.-o.-Spiele werden bei Gleichstand entschieden (Versuche, dann Heimrecht).
- Eigene Pokalspiele stehen im Kalender und werden wie Ligaspiele gespielt oder simuliert; alle anderen Spiele werden kurz berechnet.
- Länderturniere: Six Nations jedes Jahr im Februar und März (fünf Spieltage, Grand Slam bei fünf Siegen), Rugby-Europameisterschaft (zwei Gruppen zu vier, Halbfinale, Finale), Weltmeisterschaft 2027, 2031 … mit 24 Mannschaften (sechs Gruppen zu vier, die beiden Besten und die vier besten Dritten im Achtelfinale).

## Managerprofil und Karriere

- Zu Beginn legst du ein Profil an: Name, Alter, Herkunft, Werdegang (gibt die Grundwerte) und 20 freie Punkte (je Kompetenz höchstens 10).
- Kompetenzen 1–100: Trainingslehre (Trainingsgewinn in allen Bereichen), Taktik (Standards, Spielzüge, Pod-Play), Menschenführung (Moral), Nachwuchsförderung (Entwicklung der Akademie), Verhandlungsgeschick (Ablösen, Gehaltsforderungen, eigenes Gehalt), Athletik und Medizin (Kondition, Kraft, Schnelligkeit, Verletzungsrisiko, Erholung), Öffentlichkeitsarbeit (Popularität des Vereins, eigene Bekanntheit). 50 ist neutral.
- Erfahrung: Trainingstage, eigene Spiele und die Arbeit mit der Jugend steigern die Werte langsam, je höher der Wert, desto langsamer. Eine Kompetenz, die sechs Wochen nicht genutzt wird, lässt langsam nach (nicht unter 20).
- Lehrgänge im Reiter „Karriere“ kosten Privatgeld und dauern einige Tage; währenddessen leitet der Co-Trainer das Training (5 % schwächer). Die Trainerlizenzen bauen aufeinander auf (C, B, A, Master Coach).
- Gehalt: Brutto zu Lasten des Vereins am Monatsersten, netto 60 % auf dein Privatkonto.

## Echte Karriere

- Nach dem Profil kommen Angebote von Vereinen, deren Anspruch zum Profilwert passt (Kompetenzen, Bekanntheit, Titel, Siegquote). Ein Neuling landet meist in einer zweiten Liga oder bei einem kleinen Erstligisten.
- Verhandlung: Grundgehalt, Laufzeit (1–4 Jahre) und Prämien für Meisterschaft, Pokalsieg und Saisonziel. Der Verein rechnet die Prämien nach Wahrscheinlichkeit ein; Verhandlungsgeschick erhöht seine Schmerzgrenze. Höchstens drei Runden, dann zieht er zurück.
- Präsidium: Jeder Verein hat einen Schwerpunkt (sportlicher Erfolg, wirtschaftliche Solidität oder eigene Talente) und ein Saisonziel nach seiner Stärke in der Liga. Das Vertrauen (0–100) nähert sich jede Woche der Zufriedenheit: sportlich nach Tabellenplatz und Form, wirtschaftlich nach dem Kontostand gegenüber dem Saisonbeginn. Ein wirtschaftlich orientierter Verein verzeiht eine sportliche Durststrecke, wenn die Kasse stimmt.
- Unter 40 Vertrauen gibt es eine Warnung, unter 25 nach mindestens sechs Ligaspielen die Entlassung. Danach geht es erst weiter, wenn du ein Angebot annimmst; der neue Verein startet am selben Tag (seine bisherigen Spiele werden kurz berechnet).
- Saisonende: Prämien werden ausgezahlt, die Bekanntheit steigt mit Titeln und erreichten Zielen. Läuft der Vertrag aus, verlängert das Präsidium bei gutem Vertrauen um zwei Jahre, sonst bist du frei und bekommst neue Angebote. Starke Manager bekommen auch während der Saison Angebote größerer Vereine.

## Erfolgsprämien in Spielerverträgen

- Bei Vertragsgesprächen (Transfermarkt und Verlängerung) kannst du eine Siegprämie (je Sieg) und eine Titelprämie (je Meisterschaft oder Vereinspokal) anbieten.
- Der Spieler rechnet die Prämien mit etwa neun Siegen pro Saison und 30 % der Titelprämie an; so lässt sich Grundgehalt sparen. Prämien zählen nicht zum Gehaltsbudget, sondern werden bei Erfolg vom Konto bezahlt: Siegprämien nach jedem eigenen Sieg, Titelprämien beim Saisonwechsel.

## Eigene Kader importieren

- Alle Spieler und Vereine im Spiel sind erfunden. Unter „Eigene Kader importieren“ im Hauptmenü lässt sich eine eigene Datei laden (JSON oder CSV); sie bleibt im Browser und wird nicht mit dem Spiel verteilt.
- Die Vorlage einer Liga enthält alle Vereine mit Kader. Je Spieler: Name, Position (1–15 oder Positionsname), Alter, Nation, Stärke (20–99, Durchschnitt der Bewertungen). Je Verein optional ein neuer Name und ein Kürzel.
- Der Import gilt für Gegner, Transfermarkt und neue Spiele. Der Kader des laufenden eigenen Vereins bleibt unverändert. Vereine mit weniger als 30 Spielern werden mit erfundenen Spielern aufgefüllt, höchstens 45 werden übernommen.

## Spiele auf dem Vereinsgelände (Stadion → Spiele)

Drei kleine Arcade-Spiele, deren Umfang sich nach dem Ausbau im Hauptspiel richtet. Eine Schicht dauert 90 Sekunden (Parkplatz: mehr mit Verbesserungen). Taler gibt es nur im jeweiligen Spiel, für Verbesserungen wie schnellere Schuhe, größere Tabletts oder Aushilfen. Der Verein bekommt Popularität: je Spiel höchstens +1 pro Woche, volle Punkte bei guter Leistung.

- **Stadion-Imbiss** (Gastronomie): Essen an den Stationen holen und an der Theke ausgeben. Stufe 1 Pommes und Bratwurst, 2 Burger, 3 Pizza, 4 Getränke, 5 Steak; mehr Ausgabefenster mit jeder Stufe.
- **Festzelt** (neue Einrichtung „Festplatz“ auf dem Vereinsgelände, 3 Stufen): Als Kellnerin Maßkrüge an der Schänke holen und an die Tische bringen. 4, 8 bzw. 12 Tische, ab Stufe 2 Brezn, ab Stufe 3 Hendl.
- **Parkplatz-Chaos** (Parkplätze und Anreise): Autos antippen, die in Pfeilrichtung frei herausfahren können. Blockierte Autos stoßen an und kosten 2 Sekunden. Jeder Platz ist lösbar. Größere Plätze und Shuttlebusse mit höheren Stufen.

## Hinweise

Flaggen im Spiel: Twemoji von Twitter, Lizenz CC-BY 4.0 (https://github.com/twitter/twemoji), als Schrift aus dem Paket country-flag-emoji-polyfill.

### Nachtrag: Gesamtstärke nach Position, Stadien und feste Pokale im Import

- Die Gesamtstärke eines Spielers gewichtet die Werte nach seiner Position (beim Prop zählen Kraft, Tackle und Ballsicherheit viel, Kicken kaum). Stärke wächst vor allem in diesen Werten; Tempo steigt höchstens um 8 Punkte über den Positionswert.
- Kader-Import: optional `stadion`, `stadt` und `plaetze` (500 bis 100.000) je Verein, gilt für neue Spielstände. `wettbewerb` („Europapokal“, „Euro-Challenge“ oder „Super Rugby“) setzt einen Verein fest in diesen Pokal.
- Der Pazifik-Pokal heißt jetzt Super Rugby. Die Statistik öffnet mit dem Pokal, in dem der eigene Verein spielt.

### Nachtrag: Trainingszeiten

- Über „Trainingstage“ (1 bis 7) und „Einheiten pro Tag“ (1 bis 3) entsteht der Wochenplan, also bis zu 21 Einheiten. In einer Woche mit Spiel wird am Spieltag nicht trainiert (höchstens 6 Tage).
- Ein Klick auf ein Feld öffnet die Auswahl: nach Plan, ein Bereich fest, leichte Einheit oder keine Einheit.
- Eigene Verteilung: so viele Einheiten wie im Wochenplan (bis 21). Weniger verteilte wiederholen sich reihum.

### Nachtrag: Editormodus

- Startmenü „Editor: Spieler bearbeiten“ (nicht im laufenden Spiel): Spieler eines beliebigen Vereins bearbeiten (Name, Position, Nation, Alter, Größe, Gewicht, starke Hand und starker Fuß, alle Bewertungen, Kondition und Konstitution) oder neu anlegen.
- Jede Position hat eine Voreinstellung der Werte (typischer Profi der Rückennummer, ohne Streuung). Beim Anlegen gilt sie sofort, beim Bearbeiten per Knopf. Die Abweichung davon wird je Wert angezeigt.
- Gespeichert wird in den eigenen Kaderdaten (wie ein Import, genaue Werte statt Stärke). Das gilt für Gegner, Transfermarkt und neue Spiele. Höchstens 45, mindestens 30 Spieler je Verein.

### Nachtrag: Varianz der Spielerwerte

- Jeder Spieler hat ein persönliches Profil: Sein Anteil an der Stärke je Wert schwankt zwischen 0,45 und 1,55 des Positionsschnitts. Das Grundprofil der Position ist etwas abgemildert, und über 76 steigen Werte nur noch gebremst (weiche Obergrenze), 99 erreicht kaum jemand.
- Größe und Gewicht streuen stärker (±6 cm, ±8 kg um den Positionsschnitt).
- Alter: aus der Kaderdatei (für bekannte Spieler aus dem Geburtsjahr), sonst ein festes, zufälliges Alter je Spieler (18 bis 35, meist Mitte 20, Ergänzungsspieler jünger).
- Die Stärke in der Kaderansicht ist jetzt wie überall nach Position gewichtet.

### Nachtrag: Stadiontypen

| Typ | Plätze | Tribüne je Seite |
|---|---|---|
| Sportplatz | bis 2.500 (4 offene Kurven à 500 Stehplätze, Stehplatzwall +500) | keine |
| Kleines Stadion | bis 10.000 | 2.500 |
| Mittleres Stadion | bis 30.000 | 7.500 |
| Großes Stadion | bis 50.000 | 12.500 |
| Modernes Stadion | bis 70.000 | 17.500 |
| Arena | bis 90.000 | 22.500 |

- Jede der vier Seiten (Haupttribüne West, Gegentribüne Ost, Nord, Süd) hat entweder eine Tribüne oder ist eine offene Kurve mit 500 Stehplätzen.
- Der Startausbau richtet sich nach der echten Stadiongröße (z. B. Eden Park mit 50.000: Großes Stadion, vier Tribünen, Gastronomie, Videowand, VIP-Logen). Die echte Platzzahl bleibt erhalten.
- Ein Neubau als größerer Typ baut die Tribünen größer neu (mindestens zwei und so viele, dass das Stadion größer wird als der kleinere Typ).
- VIP-Logen ab dem großen Stadion (20, 40, 70 Logen; je Loge und Heimspiel 0,8 T€ beim Standardpreis 20 €). Vereinsheim auf dem Vereinsgelände: VIP-Raum (3 T€) und Bankettsaal (8 T€) je Heimspiel.
- Alte Spielstände werden mit gleicher Platzzahl umgerechnet; vorhandener Ausbau bleibt, soweit der Typ ihn erlaubt.

### Nachtrag: Talent als Maximalstärke

- Talent ist die Gesamtstärke, die ein Spieler höchstens erreichen kann: kein Talent bis 40, wenig bis 50, etwas bis 60, einiges bis 70, viel bis 80, großes bis 90, Megatalent bis 100 (farbig von Grau bis Violett-Gold).
- „Luft“ erscheint nur noch, wenn Potenzial offen ist: wenig (ab +2), etwas (ab +5), viel (ab +10).
- Kaderdatei und Editor: Feld „talent“ (40–100). Fehlt es, schätzt das Spiel das Talent aus Alter und Namen.
- Der eigene Verein übernimmt jetzt auch das Alter aus der Kaderdatei.

### Nachtrag: Editor für Vereine, eigener Verein

- Der Editor im Startmenü hat zwei Bereiche: „Verein“ (Name, Kürzel, Stadt, Stadion, Plätze, Vereinsfarbe, fester Wettbewerb) und „Spieler“.
- „Eigenen Verein gründen“: Erst wählst du die Mannschaft der untersten Liga, die dein Verein ersetzt. Danach geht es direkt in den Editor für Verein und Kader, dann weiter zum Managerprofil.

## Nachtrag: Vereins- und Spielerübersicht, Scouting

- Ein Klick auf einen Vereinsnamen oder ein Wappen (Tabelle, Spielplan, Kalender, Spielvorschau, Statistik, Transfermarkt) öffnet die Vereinsübersicht: Teamwerte, Spielstil, Players to watch, Historie (Titel, Direktvergleich, Legenden) und Kader. Steht ein Spiel gegen diesen Verein an, erscheint oben der Vergleich wie in der Spielvorschau.
- Ein Klick auf einen Spieler öffnet die Spielerübersicht mit Werten, Besonderheiten, Saisonstatistik und Aktionen (Scout ansetzen, Transfermarkt). Eigene Spieler öffnen die Spielerseite mit Gespräch, Vertrag und Verlängerung.
- Werte fremder Spieler und Vereine sind geschätzt: Ohne Kenntnis ist die Spanne 15 Punkte breit, der echte Wert liegt sicher darin. Mit wachsender Kenntnis schrumpft die Spanne bis auf den exakten Wert.
- Scout (Mitarbeiter, Gehalt 0,8): Spielbeobachtung eines Vereins steigert die Vereinskenntnis pro Woche um 25 % plus bis 30 % je nach Können, Spielerfokus steigert die Spielerkenntnis um 35 % plus bis 40 %, der Verein selbst wird dabei nur um 5 bis 10 % genauer. Der Spielstil wird ab 25 %, Besonderheiten eines Spielers ab 50 % Kenntnis sichtbar. Spielerkenntnis ist mindestens 60 % der Vereinskenntnis.

## Nachtrag: Deutsche Ligen nach Rugby Deutschland

- 1. Rugby-Bundesliga: 10 Vereine, Hin- und Rückrunde (18 Spieltage). Platz 1 und 2 spielen das Finale um die Deutsche Meisterschaft (Heimrecht der Erste). Platz 9 muss in die Relegation, Platz 10 steigt ab.
- 2. Rugby-Bundesliga: 16 Plätze in den Staffeln Nord/Ost und Süd/West zu je 8 Vereinen, Hin- und Rückrunde in der Staffel (14 Spieltage). Danach Aufstiegs-Halbfinale über Kreuz (Erster gegen Zweiten der anderen Staffel, Heimrecht der Staffelsieger) und Aufstiegsfinale. Der Sieger darf in die Relegation um die 1. Liga, die Letzten jeder Staffel steigen ab.
- Die Regionalliga bleibt eine Staffel mit 10 Vereinen und dem gewohnten Modus.
- Gilt für neue Spielstände und ab der nächsten Saison. Alte Spielstände behalten ihre Vereine; die früheren Plätze 11 und 12 der 1. Liga gibt es für sie weiter.

## Nachtrag: Nebenpositionen, Marktwert, Kader sortieren

- Jeder Spieler hat eine Stammposition und bis zu drei Nebenpositionen. Schwesterpositionen (beide Locks, beide Flügel) zählen wie die Stammposition.
- Auf einer Nebenposition verlieren die Fertigkeiten (Side-Step, Tackling, Passen, Kicken, Technik, Ballsicherheit, Fangen, Spielübersicht) 4 Punkte, auf einer fremden Position 12 Punkte. Tempo, Kraft, Disziplin, Kreativität, Größe und Gewicht bleiben.
- Typische Nebenpositionen ohne Angabe: Props wechseln die Seite, Flanker ab 1,94 m und Nummer 8 ab 1,95 m spielen Lock, Center tauschen oft untereinander, Verbinder auch Innencenter oder Schlussmann, Flügel und Schlussmann untereinander. In der Kaderdatei und im Editor lassen sie sich frei setzen („nebenposition“: Zahl, Name oder Liste).
- Marktwert in T€ aus Stärke, Alter, Form und Restvertrag; ab Stärke 75 steigt er deutlich steiler (Weltklasse). Bei fremden Spielern erscheint er als Spanne passend zur Scouting-Kenntnis.
- Kaderseite: Tribüne und „Ganzer Kader“ lassen sich nach Position, Form, Vertragsdauer und Stärke sortieren.
- Meldungen zu eigenen Spielern (Angebote, Klauseln, Vorverträge, Verletzungen) führen direkt zu Spielerdetails, Vertrag und Angebot.

## Nachtrag: Sondertraining

- Zusätzlich zum Vereinstraining bekommen bis zu 8 Spieler 1 bis 3 Zusatzeinheiten pro Woche (Spielerseite, Reiter „Sondertraining“). Je Einheit 3 T€ und etwa 4 % Frische, abgerechnet am Sonntag; kleines Verletzungsrisiko (0,2 % je Einheit).
- Ziele: neue Spezialität (passend zu Position und Werten, höchstens drei Stärken, Führungsstärke und Eisenhart nicht trainierbar), Schwäche abtrainieren (Kopfsachen wie Hitzkopf oder Diva dauern länger), einzelner Wert, schwache Hand oder schwacher Fuß.
- Fortschritt je Einheit: Spezialität 6 %, Schwäche 5 % (Kopfsache 3,5 %), schwache Seite 5 %, mal Alter (bis 21: 1,3, ab 33: 0,5), Moral, Trainingsfleiß (Musterprofi, Trainingsfaul) und Trainer im Stab (Sturm- oder Hintermannschaftstrainer, Athletiktrainer für Kraft, Tempo und Kondition, Sportpsychologe für Kopfsachen: bis +30 %). Ein junger Spieler braucht mit zwei Einheiten etwa sechs bis acht Wochen für eine Spezialität.
- Verletzte Spieler pausieren. Ist das Ziel erreicht, gibt es eine Meldung und +4 Moral.

## Nachtrag: Freundschaftsspiele und Turniere (Jahresplan)

- Neuer Reiter „Spiele und Turniere“ im Jahresplan. Zu Pflichtspielen bleibt mindestens ein Tag Abstand.
- Freundschaftsspiel (Heim oder auswärts) gegen einen Verein des eigenen Landes nach Wahl: ein echtes Spiel im Kalender (Vorschau, live oder simuliert), zählt nicht für Tabelle und Form. Heim: Zuschauereinnahmen, Kosten 2 T€. Auswärts: 3 T€ Antrittsgeld, 4 T€ Reisekosten. Mannschaftsgefühl +1.
- Vorbereitungsturnier ausrichten (vier Teams, ein Tag): Eintritt und Catering 22 T€, Kosten 12 T€, Popularität +3, Frische −14 bei den Teilnehmern.
- Einladungsturnier (15er, sechs Teams): Preisgeld 10/5/2 T€ für die ersten drei.
- Nur im Sommer (Juni bis August, außerhalb der normalen Saison): nationale 7er-Meisterschaft (in Deutschland „Deutsche 7er-Meisterschaft“, zwölf Vereine, zwei Tage, Preisgeld 12/6/3 T€, Tempo der zwölf Spieler zählt) und Spaß-7er-Turnier (Beach- oder Festivalturnier: Frische −18, aber Moral +7 für zwei Wochen und Mannschaftsgefühl +5).
- Teilnehmer: die besten (bei 7ern die schnellsten) fitten Spieler oder die Ergänzungsspieler, um Stammkräfte zu schonen. Turniertage ersetzen das Vereinstraining. Platzierung aus der eigenen Stärke gegen die erste Liga des Landes, mit etwas Glück; Sieger bekommen Extra-Moral und Teamgeist. Beträge in tieferen Ligen kleiner (70 % bzw. 45 %).

## Nachtrag: Versuche in 3D und freie Läufe

- Nach jedem Versuch startet die 3D-Wiederholung von selbst (im eigenen Spiel und im Grafik-Ticker; im reinen Textticker bleibt der Knopf). In der Wiederholung lässt sich „Automatisch“ abschalten, die Einstellung bleibt gespeichert.
- Ablegen in 3D: Der Ballträger hechtet ins Malfeld, der Körper liegt waagerecht in der Luft, die Arme strecken den Ball voraus und drücken ihn auf den Boden (Law 21, Ablegen mit Druck nach unten). Der Sprung läuft in Zeitlupe.
- Freier Lauf: Hat der Ballträger keinen Gegner mehr im Laufweg, der ihn angreifen kann, läuft er weiter, bis ein solcher Gegner neu auf 5 m herankommt (vorher 3 m), notfalls bis zum Try. Verfolger hinter ihm, die langsamer sind, zählen nicht.

## Nachtrag: Menüführung (UX-Überarbeitung)

- Statt zwölf gleichrangiger Knöpfe gibt es fünf Bereiche nach Aufgaben, darunter die Unterpunkte des aktiven Bereichs:
  - **Saison:** Kalender, Jahresplan, Spielplan, Tabelle, Statistik
  - **Mannschaft:** Kader, Training, Jugend
  - **Transfers:** Angebote, Transfermarkt, Transferliste, Leihen, Verträge, Kaderplanung (bisher Reiter unter Finanzen)
  - **Verein:** Finanzen, Sponsoren, Stadion, Mitarbeiter
  - **Karriere**
- Ein Bereich merkt sich den zuletzt besuchten Unterpunkt. Offene Angebote stehen als Zahl an Transfers und Angebote. Der Spieltag-Knopf bleibt immer sichtbar.
- Am Handy liegen die Bereiche als feste Leiste unten (Daumenreichweite), oben stehen der Bereichsname, die Unterpunkte zum Wischen und der Spieltag. Das Menü braucht damit etwa 100 statt 165 Pixel Höhe.
- Am Computer wechseln die Tasten 1 bis 5 den Bereich, S öffnet den Spieltag.
- Jede neue Seite beginnt oben. Spielerseiten zeigen den Bereich, aus dem man kam.
- **Spielvorschau:** Eine klare Hauptaktion „Selbst spielen ▸“, darunter „oder zuschauen“ mit Grafik-Ticker, Liveticker und Simulieren. Die Unterzeile der Saison zeigt „Spielvorschau“ als aktiven Punkt.
- **Spielansicht:** Am Handy ohne Seitentitel, Spielstand oben und vier Knöpfe in einer Reihe (Taktik, Ticker, Zuschauen, Verlassen). Das Spielfeld beginnt dadurch etwa 150 Pixel weiter oben.
- **Liveticker:** Pause, Tempo und „Selbst spielen“ stehen immer sichtbar unter dem Spielstand. Unter „Spielsteuerung“ bleiben Ansicht, Grafik, 3D-Wiederholung, Taktik und Simulieren bis zum Abpfiff.

## Nachtrag: Spielertrainer

- Im Managerprofil gibt es die Rolle „Spielertrainer“ (neben „Manager an der Seitenlinie“). Man wählt eine Position und eine Nebenposition.
- Der Spielertrainer kommt mit Namen und Herkunft des Managers in den Kader und ersetzt den schwächsten Spieler (Kader, Trainingsstand, Vertrag).
- Alter: so alt wie der älteste Spieler des Kaders, mindestens 30 und höchstens 38 Jahre. Das Managerprofil übernimmt dieses Alter.
- Stärke: in den besten 10 % der Mannschaft und auf seiner Position mindestens so gut wie der dortige Stammspieler, aber immer mindestens einen Punkt schwächer als der beste Spieler des Kaders.
- Werte: zu etwa 78 % nach den besten Spielern seiner Position, zu 22 % nach der Nebenposition, dazu etwas mehr Spielverständnis und Disziplin und etwas weniger Tempo (Erfahrung). Eigenschaften: Führungsstärke und Musterprofi.
- Die Managerkompetenzen bleiben unverändert. Er bekommt kein Spielergehalt, kann nicht verkauft, verliehen oder verlängert werden, bekommt keine Angebote und äußert keinen Wechselwunsch. In der Karriere kommt er beim neuen Verein wieder in den Kader (Werte neu nach dem dortigen Kader).

## Nachtrag: Ausbruch der Nr. 8, Schlussmann, gestoppter Maul

- **8 bricht aus (Spielzug am Ruck):** Hat die 9 den Ball am Ruck und steht die Nr. 8 hinten am Ruck (als Letzte gebunden oder frei bis 5 m vom Ball), bietet die Aktionsleiste „8 bricht aus“ an. Die 8 nimmt auf und läuft schräg zur Seite mit weniger Verteidigern, die 9 löst sich und rückt außen als Anspielstation heraus. So entsteht ein 2 gegen 1 gegen den ballnächsten Verteidiger (meist den Flanker).
  - **Pass auf die 9:** Die 8 bindet den Verteidiger und spielt im letzten Moment ab. Probe: Passen der 8 + 1 (Überzahl) + Set-Play-Training gegen die Abwehr. Gelingt sie, ist der Verteidiger ausgespielt und die 9 läuft in die Lücke.
  - **Dummy, geht selbst:** Die 8 täuscht den Pass auf die 9 an. Probe: Side-Step der 8 + 1 + Set-Play-Training. Gelingt sie, geht der Verteidiger auf die 9 und die 8 bricht durch.
- **Schlussmann:** Ist die Linie durchbrochen (kein Mitspieler mehr zwischen Ball und eigener Mallinie) oder kommt der Läufer auf 25 m heran, rückt die 15 auf den Ballträger auf und versucht zu tackeln. Vorher hält er etwa 20 m Tiefe, aber nie im eigenen Malfeld. Bisher wich er bei Durchbrüchen nahe der Mallinie ins Malfeld zurück.
- **Gestoppter Maul (Law 16):** Kommt ein Maul zum Stehen, ruft der Schiedsrichter „Use it“. In 75 bis 92 % der Fälle kommt der Ball noch heraus und es geht weiter (Play on). Je mehr Verteidiger binden und je klarer das Duell verloren ging, desto eher wird der Ball festgehalten. Dann gibt es Scrum für das Team, das beim Entstehen des Mauls nicht im Ballbesitz war. Bisher gab es bei jedem gestoppten Maul sofort Scrum.

- **Verkettung am Scrum und Ruck (Nachtrag):** Klickt man die 9 an, kommt zuerst Schritt 1: „8 bricht links aus, Pass auf die 9“, „8 bricht rechts aus, Pass auf die 9“, „8 bricht links aus, Dummy und selbst“, „8 bricht rechts aus, Dummy und selbst“, am Ruck auch Pick & Go, oder „9 spielt den Ball ▸“. Links und rechts gelten in Laufrichtung. Erst mit „9 spielt den Ball“ erscheinen die gewohnten Aktionen der 9 (Pass, Box-Kick, Spielzüge, Pods). Am Scrum (Law 19) nimmt die 8 den Ball am Fuß des Scrums auf, die Flanker lösen sich und verteidigen gegen 8 und 9. „Scrum schieben“ bleibt in Schritt 1 verfügbar.

## Nachtrag: Volle Vornamen, Blitz-Vorauswahl, Ausbruch der 8 nur am Scrum

- Erfundene Spieler tragen jetzt den ausgeschriebenen Vornamen („Jonas Brandt“ statt „J. Brandt“). Werte, Alter und Eigenschaften hängen weiter an der alten Kurzform, bestehende Vereine behalten also ihre Spieler.
- Abwehr am Ruck: Die Blitz-Einstellung aus der Taktik ist in der Auswahl vorbelegt und mit „(Taktik)“ markiert. Sie gilt erst, wenn du wählst, wie viele Spieler in den Ruck gehen. Blitz (Ball) ist nur vorbelegt, wenn ein Verteidiger den ersten Pass erreichen kann.
- Der Ausbruch der Nr. 8 (links oder rechts, Pass auf die 9 oder Dummy) gibt es nur am Scrum, wo der Ball am Fuß der gebundenen 8 liegt (Law 19). Am Ruck wie zuvor: Pick & Go des letzten gebundenen Spielers oder die 9 spielt den Ball.
- Box-Kick: Erster Jäger ist ein Flügel, dazu der nächstschnellste Spieler. Fullback und der andere Flügel bleiben tief und decken den Raum. Mit dem Kick ist der Ruck vorbei (Law 15): Er löst sich auf, die 9 läuft hinterher und stellt die Spieler aus dem Ruck wieder onside (Law 10.7), sie rücken mit der Jagdlinie auf.
- Durchbruch: Stehen höchstens noch zwei Verteidiger vor dem Ballträger, passt der Autopilot nicht mehr weit zurück (höchstens 3 m), sondern läuft weiter und nimmt im Zweifel den Tackle. Die überlaufenen Verteidiger müssen erst hinter die Abseitslinie zurück (Law 15).
- Rückraum: Der Schlussmann bleibt in normalen Phasen tief und rückt erst auf, wenn die Linie durchbrochen ist oder der Läufer auf 12 m herankommt.

## Nachtrag: Spielertrainer ist Cheftrainer

- Mit der Option Spielertrainer bist du automatisch auch Cheftrainer im Mitarbeiterstab. Ein bisheriger Cheftrainer geht. Die Stelle kostet kein zusätzliches Gehalt, sie lässt sich weder neu besetzen noch kündigen.
- Kompetenz als Cheftrainer: (2 × Trainingslehre + Taktik + Führung) / 4 aus deinem Managerprofil. Sie wächst mit deinen Kompetenzen mit.

## Nachtrag: Aufstellung, Vorlagen, Talent, Stab bei Neugründung

- Die eigene Aufstellung bleibt erhalten. Ändert sich der Kader (Verkauf, Leihe, Spielertrainer), werden nur die Lücken gefüllt. Vor dem Spiel ersetzt „Verletzte ersetzen“ nur die verletzten Starter.
- Vorlagen: Aufstellungen lassen sich unter einem Namen speichern (bis zu 12, z. B. Stammformation, Nachwuchs, Potenzial). Beim Laden bleibt jeder auf seinem Platz, der noch im Kader und fit ist.
- Die Schnellansicht der Aufstellung zeigt das Talent (Maximalstärke).
- Neu gegründeter Verein: Der Mitarbeiterstab ist anfangs leer, alle Stellen müssen erst besetzt werden. Ein Spielertrainer ist trotzdem Cheftrainer.

## Nachtrag: Erfahrung und Kapitän

- Erfahrung: Jede gespielte Minute zählt. Stufen: Neuling (0), Etabliert (ab 1.600 Minuten, etwa 20 volle Spiele, +1), Erfahren (4.000, +2), Routinier (8.000, +3), Veteran (12.000, +4). Der Bonus gilt für alle Werte außer Tempo und Kraft, in Anzeige, Aufstellung und Spiel. Trainiert wird weiter der Grundwert. Zu Spielbeginn ist die Erfahrung aus dem Alter geschätzt.
- Kapitän: Die Mannschaft wählt ihn nach Führungsstärke, Erfahrung, Disziplin, Übersicht und Alter. Setzt der Trainer einen anderen ein, sinkt die Moral (alle −8, der Gewählte −15, nur beim ersten Bruch mit der Wahl). Zurück zur Wahl der Mannschaft: +3 für alle. Verlässt der Kapitän den Verein, wählt die Mannschaft neu.
- Kapitänswahl vor jeder Saison: Die Mannschaft wählt neu, Wiederwahl ist möglich. Ein vom Trainer eingesetzter Kapitän verliert das Amt an die Wahl der Mannschaft.

## Nachtrag: Einwurf-Vorteil im Scrum

- Law 19: Die einwerfende Mannschaft gibt mit ihrer 9 das Timing vor, wirft gerade ein und hat den Tunnel auf der eigenen Seite. Ihr Bonus im Scrum-Duell steigt von +1 auf +3. Bei gleich starken Packungen gewinnt sie jetzt rund 85 bis 95 % ihrer Scrums (vorher etwa 70 %).
- Einbrechen (Strafe) und Schieben richten sich weiter nur nach der Überlegenheit der Packungen, ohne den Einwurf-Bonus.

## Nachtrag: Ausbruch aus dem Maul

- Law 16: Steht der eigene Maul (nach mindestens einem Schub), kann der Ball nach hinten durchgereicht werden. Der letzte gebundene Spieler bricht wie die Nr. 8 im Scrum links oder rechts aus.
- Der zweitletzte, ebenfalls hinten gebundene Spieler löst sich mit ihm als Anspielstation. Wie bei der 8 gibt es Pass oder Dummy, der Verteidiger muss raten.
- Alle übrigen Spieler im Maul, auch die bindenden Gegner, fehlen in dieser Phase.
- Der Autopilot nutzt den Ausbruch gelegentlich (etwa jedes fünfte Mal bei stehendem Maul).

## Nachtrag: Kick-Minispiel, Loop mit Raumgewinn, Mallinie als Abseitslinie

- Kick-Minispiel (selbst gespielt): Bei Penalty aufs Tor und Conversion schwenkt ein Pfeil von links nach rechts und zurück. Antippen oder Leertaste stoppt ihn. Je besser die Kicktechnik, desto langsamer schwenkt er (etwa 0,55 s bis 1,45 s je Schwenk). Je weiter weg, desto stärker wirkt eine Abweichung. Seitenwind versetzt den Ball seitlich, Gegenwind kostet Reichweite. Ein kleiner Rest Streuung bleibt, je weniger Kicktechnik, desto mehr. Im Zuschauen und im Ticker würfelt die Engine wie bisher.
- Loop: Die übrigen Angreifer laufen während des Spielzugs weiter an, die Abwehr rückt auf und geht in Laufrichtung mit. B zieht nach innen. Fällt die Abwehr darauf herein, gehen ihre Verteidiger mit nach innen, außen davon öffnet sich die Lücke für A. Rückt ein Verteidiger von außen ein, um sie zu schließen, steht ganz außen ein Angreifer frei (Überzahl).
- Law 15: Liegt der letzte Fuß von Ruck oder Maul auf oder hinter der Mallinie, ist die Mallinie die Abseitslinie. Die Verteidiger weichen deshalb nie ins eigene Malfeld zurück, auch nicht beim Mitlaufen, als Deckung oder wenn ein Maul oder Scrum sie zurückschiebt.

## Nachtrag: Wechsel, Rückennummern, Kabine, Blitz lesen, Wiederholung

- Wechselbildschirm: Neben jedem Spieler stehen seine Frische und seine bisherige Note. Unter 70 % Frische werden alle Werte schwächer.
- Positionstausch: Zwei eigene Spieler auf dem Feld können die Positionen tauschen. Das zählt nicht als Wechsel und gilt beim nächsten toten Ball.
- Rückennummern: Ein Einwechselspieler behält seine Nummer, die 19 für die 5 bleibt auf dem Feld die 19. Beim Positionstausch wandert die Nummer mit dem Spieler.
- Kabine zur Halbzeit: Taktik, Wechsel und Positionstausch sind möglich, dazu die Halbzeitansprache (Ruhig analysieren, Loben, Mehr fordern, Anstacheln, Wutrede). Passt sie zum Spielstand, gibt es +0,5 Moral auf alle Proben der zweiten Halbzeit, sonst −0,5 oder keine Wirkung.
- Blitz ist eine Taktik und wird nicht mehr als Ereignis eingeblendet. Blitzt Heim oft (ab dem dritten Mal im Spiel), liest der Gegner das und kickt öfter mit Chip oder Grubber in den Raum hinter der vorschießenden Linie, seine Jäger laufen hinterher.
- 3D-Wiederholung: Sie kommt nach dem Try und vor der Conversion und schließt sich am Ende von selbst.

## Nachtrag: Interviews und Pressespiegel

- Vor und nach jedem Pflichtspiel gibt es ein Interview. Meist fragt der Reporter den Manager: Du beantwortest zwei Fragen mit je drei bis vier Antworten. Die Antworten wirken auf Popularität, Medienklima, deine Bekanntheit und die Stimmung im Team.
- Manchmal (etwa jedes dritte Mal) spricht stattdessen ein Spieler. Was er sagt, hängt von seiner Stimmung ab (zufrieden, unzufrieden, provokant) und wirkt genauso. Was gesagt wurde, erfährst du erst aus dem Pressespiegel.
- Pressespiegel: Jeden Sonntag erscheinen die Spielberichte der Woche und alle Interviews. Das Medienklima (1 bis 100, 50 neutral) hebt oder senkt jede Woche die Popularität und beruhigt sich langsam wieder.

## Nachtrag: Getrenntes Training, Feierbilder

- Getrenntes Training: Sind Cheftrainer und Co-Trainer eingestellt, kann jede Trainingseinheit für Sturm (Nr. 1 bis 8) und Hintermannschaft (Nr. 9 bis 15) einen eigenen Schwerpunkt bekommen. Ein Sturmtrainer gibt den getrennten Einheiten des Sturms +5 % bis +16 % (je nach Kompetenz), ein Hintermannschaftstrainer ebenso der Hintermannschaft.
- Feierbilder: Meisterschaft, Pokalsieg und Aufstieg zeigen ein Bild mit jubelnden Fans, Pokal, Konfetti und Feuerwerk. Beim Abstieg stehen weinende Fans im Regen.
- Einzelgespräche: neu sind Aufbauen (hilft bei Formtief, Verletzung oder schlechter Stimmung), Anspornen (Kämpfer und Musterprofis legen in der Form zu, wer schon am Boden ist, fühlt sich unter Druck gesetzt), Vertrauen aussprechen (bestärkt Stammspieler) und Sorgen anhören (sehr wirksam bei schlechter Stimmung oder Wechselgedanken).

## Nachtrag: Spielerereignisse mit Logik

- Jedes Ereignis kann Bedingungen haben (Stärke auf der Position, Form, Alter, Spielklasse, Stammplatz, Herkunft, Disziplin). Es werden nur Ereignisse gewürfelt, die zum Spieler passen.
- Nominierung für die Nationalmannschaft: Form ab 55, Alter 19 bis 34 und Stärke ab 72 (1. Liga), 78 (2. Liga), 84 (3. Liga), 88 (darunter). U20-Nominierung: bis 20 Jahre, 18 Punkte unter dieser Schwelle.
- Lob in der Presse nur für Stammspieler mit Form ab 58, Kritik nur bei Form bis 45. Werbevertrag und Talkshow nur für starke Stammspieler. Hochzeit und Nachwuchs ab 22 Jahren.
- Positive Ereignisse wirken länger: Lob 14 bis 21 Tage, Nominierung 21 bis 30, Werbevertrag 21 bis 28.
- Neue Ereignisse: Spieler des Monats, eigener Fanclub, Talkshow-Auftritt, Ärger in den sozialen Netzwerken, nachts erwischt (nur bei schwacher Disziplin), Heimweh und Besuch aus der Heimat (nur ausländische Spieler), Mentor (erfahrener Spieler ab 29 mit einem jungen bis 22), neues Auto, Benefizaktion, Kampfansage (Ergänzungsspieler).

## Nachtrag: Ansprachen vor und nach dem Spiel

- Vor jedem Spiel (nach dem Interview) und nach dem Abpfiff (vor dem Interview) geht es in die Kabine. Zur Wahl stehen vier Ansprachen in verschiedenen Tonlagen, dazu „Nichts sagen“.
- Der Vorrat umfasst rund 30 Ansprachen vor und 25 nach dem Spiel in zwölf Tonlagen (ruhig, taktisch, emotional, fordernd, lobend, vertrauensvoll, locker, stolz, respektvoll, Druck, Geschichte, laut). Manche gibt es nur in passenden Lagen, etwa bei Serien, Unentschieden, Überraschungssiegen oder Tabellenplatz.
- Lage: Favorit oder Außenseiter (Prognose), Heim oder Auswärts, wichtiges Spiel (Pokal, Play-offs), Serie, letztes Ergebnis, Tabellenspitze oder -ende, Stimmung im Kader, nach dem Spiel das Ergebnis.
- Wirkung: Moral der ganzen Mannschaft von −4 bis +4, vor dem Spiel für den Spieltag, danach für eine Woche.
- Gegen Wiederholungen: Die zehn zuletzt gehaltenen Ansprachen werden nicht vorgeschlagen. Derselbe Ton in den letzten drei Ansprachen schwächt die Wirkung (je Wiederholung −0,6 Passung).

## Nachtrag: Pressespiegel als Zeitung

- Der Pressespiegel am Sonntag erscheint als Zeitungsseite der „Rugby Rundschau“ (öffnet sich direkt, später über „Zeitung aufschlagen“ in den Nachrichten).
- Inhalt: Schlagzeile und Unterzeile, Spielbericht zu jedem eigenen Spiel der Woche (Ergebnis, Versuche, Versuchleger und bester Punktesammler, Bonuspunkte, Stimmung, Tabellenplatz), Interview-Auszüge des Trainers mit hervorgehobenem Zitat, Stimmen aus der Kabine (Spielerinterviews), Nachrichten aus dem Kader (Spielerereignisse der Woche), Liga-Rundschau mit den anderen Ergebnissen, Tabellenausschnitt, Kommentar je nach Medienklima, Kurzmeldungen und Zahl der Woche.
- Für den Spielbericht merkt sich jedes eigene Spiel seine Punktesammler.

## Nachtrag: Kick-Jagd, Penalty, Aufsprung, Zielbreite

- Jagdlinie nach einem Kick aus dem Spiel: Die übrigen Spieler des kickenden Teams fächern sich quer über das Feld auf, rund um den Landepunkt und bis zur nahen Seitenlinie (Außenbahn ist immer besetzt). Sie laufen weiter, während der Fänger den Ball sichert (0,5 s). Der erste Tackler gegen den Fänger eines Kicks hat mit Anlauf +1,5.
- Penalty: Die Angreifer stehen hinter der Marke. Die Verteidigung geht 10 m zurück, der Fullback steht tief, die Flügel decken die Seitenlinien. Nach einem Penalty ins Aus wird die Lineout gebildet, ein schneller Einwurf ist nicht möglich.
- Aufsprung: Die Rollweite nach vorn ergibt sich aus der waagerechten Geschwindigkeit beim Aufkommen (Kickweite durch Flugzeit). Flache Kicks und Grubber rollen weit, hohe Kicks bleiben fast liegen. Zur Seite verspringt der Ball nur kurz, zurück höchstens 2,5 m.
- Kick-Minispiel: Das Ziel zwischen den Stangen ist so breit, wie der Kicker es aus seinem Winkel sieht (5,6 m mal Kosinus des Winkels). Von der Seite wird es deutlich schmaler. Angezeigt werden Winkel und Zielbereich.

## Nachtrag: Textticker grobkörniger

- Passketten erscheinen als ein Satz: wer den Ball verteilt (Hintermannschaft, Sturm, mehrere Stationen) und wo er landet (Flügel, Mitte, Verbinder, Schlussmann). Was der Empfänger danach macht, hängt als Nebensatz daran, etwa „…und landet auf dem Flügel bei X, der nach 10 m zu Fall gebracht wird“. Mehrere durchbrochene Tackles eines Spielers stehen in einem Satz.
