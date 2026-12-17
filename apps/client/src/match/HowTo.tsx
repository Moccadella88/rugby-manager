const RULES = [
  'Rote Spieler anklicken. Shift-Klick oder einen Rahmen ziehen wählt mehrere.',
  'In der Aktionsleiste unter dem Feld eine Aktion wählen, dann das Ziel anklicken. Der gelbe Kreis zeigt die Reichweite.',
  '„Zug ausführen“ oder Enter: Der Server würfelt, der Gegner reagiert, Duelle entscheidet W6 + Spielerwert.',
  'Laufen nach echter Geschwindigkeit: Ein Verteidiger stellt nur, wenn er einen Punkt des Laufwegs früher erreicht. Sonst läuft der Spieler durch.',
  'Kontakt (rot markierter Verteidiger): Durchbrechen, Side-Step, Offload bis 6 m, kontrolliert zu Boden (+1 im Ruck) oder Passen.',
  'Pässe nur seitlich oder nach hinten. Passweite = 12 m + 5 × Passen + 2 × Kraft. Pass in den Lauf: Empfänger einen Laufweg geben.',
  'Wind versetzt jeden Kick (bei 30 km/h auf 40 m etwa 10 m). Ziele entsprechend vor.',
  'Knock-on: Gedränge für den Gegner. Ball im Aus: Gasse. Mark in der eigenen 22: Freitritt.',
  'Straftritt: Seitenlinie (eigener Einwurf), Tor (3), Antippen oder Gedränge. Fouls bringen eventuell Gelb (6 Phasen) und Vorteil.',
];

export function HowTo() {
  return (
    <div className="panel how">
      <h2>So funktioniert's</h2>
      <ol>{RULES.map(r => <li key={r}>{r}</li>)}</ol>
    </div>
  );
}
