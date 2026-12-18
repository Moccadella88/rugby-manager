# Rugby-Manager

Browserbasiertes Rugby-Managerspiel. Im Match steuert der Manager einzelne Spieler per Maus; Tacklings, Pässe, Kicks, Gedränge und Gassen werden mit Würfelproben (W6 + Spielerwert) nach den Laws of the Game von World Rugby entschieden.

Dieses Repository überführt den klickbaren Prototyp in ein echtes Projekt: Die Spielregeln laufen als eigene, getestete Engine, der Server würfelt, der Browser zeigt nur an.

## Stand

| Bereich | Stand |
| --- | --- |
| Match-Engine (`packages/shared`) | Fertig portiert, 85 Tests grün (76 Engine, 9 Training): Anstoß, Laufen nach echter Geschwindigkeit, Kontakt-Entscheidungen, Pass in den Lauf, Kicks mit Wind, Mark, Gasse, Gedränge, Straftritte, Vorteil, Gelbe Karte, Versuch mit Erhöhung |
| Server (`apps/server`) | Fastify + Socket.IO, Matches im Speicher, Server führt alle Befehle aus |
| Spielzüge und Pods | Loop (10-12-10), Crosslauf mit Dummy-Option, Pod-System 1-3-3-1 nach dem Ruck mit Crash, Pop-Pass und Pass hinter den Pod. Gelungene Täuschungen binden Verteidiger und geben +1 im nächsten Kontakt. Pods hängen später am Teamskill, in der Demo immer aktiv. Am Ruck gebundene Spieler (Ballträger, Tackler, Ruck-Spieler) fehlen in Pods und Abwehr |
| Lineout, Maul, Scrum | Lineout mit 4 oder 7 Spielern in Gruppen aus Fänger und zwei Liftern plus Schlussmann; Einwurf vorne, Mitte oder hinten, der Gegner rät, wo er hebt (−2 Timing). Nach gewonnener Gasse Maul (bis 3 Schübe) oder schnell zur 9. Scrum: der Ball kommt bei der Nr. 8 heraus |
| Werte 1–100 | Alle Spielerwerte und die Form auf einer Skala 1–100; die Engine rechnet daraus Boni mit einer Nachkommastelle |
| Spieluhr | Läuft nur bei Ball in Bewegung, 10 bis 80 Minuten (im Spielmenü), Halbzeit beim ersten toten Ball nach Ablauf mit Seitenwechsel, Abpfiff |
| Automatik | Spieler ohne Befehl laufen taktisch mit; Laufen ohne Ball zieht Verteidiger mit; nach dem Ruck laufeffiziente Neuformierung mit wechselnden Pods |
| Abwehr und Kick-off | Verteidigt Heim, wählt der Manager bei jedem Ruck des Gegners 0 bis 3 zusätzliche Spieler (mehr Turnover-Chance, aber Lücken in der nächsten Linie) und beim Driving Maul nach der Gasse 0 bis 6 Stürmer. Kick-off aufgeteilt (Stürmer auf einer Seite, Backs auf der anderen) oder gleichmäßig; die Fänger stehen ihrem Gegenüber gegenüber, die Stürmer in 2er-Pods |
| Gast-KI und Kicks | Der Gast wechselt zwischen Kicks (Seitenlinie, Box-Kick, Grubber, Raumkick), Angriffsphasen und Drop-Goals. Kicks in den freien Raum springen auf und rollen; Seitenaus, 22, 50:22 und Malfeld nach Law 18 und 21 |
| Training (`club.ts`, Seite „Training“) | Teampläne (Ausgewogen, Saisonvorbereitung, Spielvorbereitung, Regeneration, eigene Verteilung aus 5 Einheiten über 9 Bereiche inkl. Set-Plays und Pod-Play), Einzeltraining (Schwerpunkt oder Positionsprogramm, ersetzt 2 Einheiten), Alter, Kondition, Frische, Konstitution und verdecktes Talent (Anzeige „viel/etwas/kaum Luft“). Frische sinkt durch Training und Spiele (stärker bei schwacher Kondition), unter 70 % spielen Spieler schwächer. Verletzungen in Spiel und hartem Training, Verletzte dürfen nicht starten. Ohne Training bauen Werte langsam ab. Teamwerte Lineout-Abstimmung, Set-Plays und Pod-Play (1–100, 50 neutral) wirken im Spiel als Bonus oder Malus. Vereinsstand liegt im Browser (localStorage) |
| Coin Toss und Wind | Vor dem Anstoß Coin Toss (Law 12): Kick-off oder Seite wählen, der Gegner bekommt das andere. Wind dreht im Spiel leicht, Fans geben beiden Teams einen Moralbonus in jeder Probe (Heim +0,45, Gast +0,3 beim Freundschaftsspiel) |
| Größe und Gewicht | Je Spieler; Größe zählt für den Lineout-Springer, das Gesamtgewicht der Packung im Scrum |
| Spielmenü (`apps/client/src/lineup`) | Aufstellung vor dem Anstoß: 23er-Kader (15 Starter + 8 Ersatzspieler), zwei Spieler vergleichen (Werte und aktuelle Form) und beliebig tauschen, auch über Positionen und mit der Bank. Die Aufstellung wird im Browser gespeichert und vom Server geprüft |
| Client (`apps/client`) | React + PixiJS, spielt die Ereignisse der Engine als Animation ab |
| Managerteil | Datenmodell als Prisma-Entwurf; Seiten für Kader, Finanzen, Liga folgen |

Das vollständige Regelwerk mit Umsetzungsstand je Law steht in [docs/regelwerk.md](docs/regelwerk.md). Der ursprüngliche Prototyp liegt unter [docs/prototyp/index.html](docs/prototyp/index.html) und läuft direkt im Browser.

## Schnellstart

Voraussetzungen: Node.js 22.18 oder neuer, pnpm 9 (`corepack enable`), für die Datenbank später Docker.

```bash
pnpm install
pnpm dev            # Server auf :3001 und Client auf :5173
```

Dann http://localhost:5173 öffnen. Zuerst erscheint das Spielmenü mit der Aufstellung, „Zum Kick-off“ startet das Match. Ohne laufenden Server: http://localhost:5173/?lokal (die Engine läuft dann im Browser; mit `&seed=123` reproduzierbar).

Demo ohne Server (statische Seite, Engine im Browser): `pnpm --filter @rugby/client build:demo`, Ergebnis in `apps/client/dist-demo`.

Weitere Befehle:

```bash
pnpm test           # Engine-Tests (node:test, ohne Zusatzpakete)
pnpm typecheck      # TypeScript in allen Paketen
pnpm db:up          # PostgreSQL + Redis per Docker starten (für den Managerteil)
```

## Aufbau

```
packages/shared     Spielregeln und Match-Engine (rein, deterministisch, ohne Abhängigkeiten)
  src/match/engine.ts      Befehl rein → neuer Spielstand + Ereignisliste raus
  src/match/rules.ts       Regelprüfungen und Aktionsmenü (Client und Server identisch)
  src/match/plays.ts       Spielzüge (Loop, Crosslauf), Pod-System, Abwehr an Ruck und Maul: Regeln, Ziele, Freischaltung
  src/match/formations.ts  Aufstellungen: Ruck (mit gebundenen Spielern), Anstoß (aufgeteilt oder gleichmäßig), Gasse, Gedränge, Frei-/Straftritt, Erhöhung
  src/players.ts           Spielerwerte, Passweite, Kickweite, Beispielteams
  src/squad.ts             Kader (23 Spieler mit Form), Aufstellung prüfen, tauschen und in Matchspieler umwandeln
  src/wind.ts              Wind und Kick-Versatz
  test/                    Tests inklusive langer Zufallsspiele und Determinismus
apps/server         Fastify + Socket.IO; hält Matches, validiert Befehle, würfelt
  prisma/schema.prisma     Datenmodell Managerteil (Vereine, Spieler, Verträge, Ligen, Spielplan, Finanzen)
apps/client         React + Vite + PixiJS
  src/match/PitchRenderer.ts  Spielfeld, Spieler, Ball, Pfeile; spielt Ereignisse ab
  src/lineup/LineupView.tsx   Spielmenü: Aufstellung, Spielervergleich, Tauschen
  src/match/MatchView.tsx     Spielplanung: Auswahl, Befehle, Aktionsleiste, Würfelduelle, Spielbericht
docs/               Regelwerk und Prototyp
```

## So funktioniert ein Zug

1. Der Manager plant im Browser Befehle (`Order`): laufen, Side-Step, passen, kicken oder eine Kontakt-Aktion. Der Client prüft sie mit denselben Regeln wie der Server (`normalizeOrders`) und zeigt Fehler sofort an.
2. „Zug ausführen“ schickt `{ type: 'turn', orders }` an den Server.
3. Der Server ruft `applyCommand(state, command)` auf. Die Engine rechnet die ganze Phase durch, würfelt mit dem gespeicherten Zufallszustand und liefert den neuen Spielstand plus Ereignisse (`anim`, `hold`, `duel`, `log`, `banner`, `score`, `off`, `wait`).
4. Der Client spielt die Ereignisse der Reihe nach ab und übernimmt danach den Spielstand.

Weil der Zufall nur aus Seed und Befehlen entsteht, lässt sich jedes Match exakt nachspielen. Das Datenmodell speichert dafür Seed und Befehlsprotokoll je Spiel.

## Eine Regel hinzufügen

1. Regel im Regelwerk beschreiben (Würfelprobe, Werte, Gleichstand).
2. In `packages/shared/src/match/engine.ts` umsetzen; neue Aufstellungen in `formations.ts`, neue Befehle in `types.ts` und `rules.ts`.
3. Test in `packages/shared/test/` ergänzen und `pnpm test` laufen lassen.
4. Falls neue Aktionen dazukommen: `availableActions` liefert sie automatisch an die Aktionsleiste; in `MatchView.tsx` die Zielauswahl ergänzen.

## Fahrplan

1. Verteidigung wird spielbar (der Gast greift bereits selbst an, Heim verteidigt noch automatisch).
2. Try-Line-Drop-out, Ball gehalten im Malfeld.
3. Spieluhr, Rote Karte, Wechsel; Liga-Einstellung Profi oder Breitensport.
4. Managerteil: Konten, Verein, Kader und Aufstellung aus der Datenbank, Spielplan und Tabelle, Finanzen.
5. Spieltage automatisch simulieren (Redis + BullMQ), interaktive Spiele per Einladung.
6. Matches in PostgreSQL speichern (Seed + Befehlsprotokoll) statt im Speicher.

## Hinweis zur Entstehung

Engine, Server und Client wurden nach `pnpm install` geprüft: 85 Tests grün (Engine und Training), `pnpm typecheck` und `pnpm build` ohne Fehler, Server und Client starten mit `pnpm dev`, und ein Match lässt sich per Socket anlegen. Eine optionale `.env` (Vorlage: `.env.example`) wird vom Server selbst geladen.

## Begriffe

Positionen und Standardsituationen heißen im Spiel wie im internationalen Rugby: Loosehead Prop, Hooker, Tighthead Prop, Lock, Blindside und Openside Flanker, Number 8, Scrum-half, Fly-half, Left und Right Wing, Inside und Outside Centre, Fullback; Kick-off, Scrum, Lineout, Penalty, Free Kick, Conversion, Try. Alles andere ist deutsch.
