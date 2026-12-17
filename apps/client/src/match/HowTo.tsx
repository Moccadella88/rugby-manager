const RULES = [
  'Rote Spieler anklicken. Shift-Klick oder einen Rahmen ziehen wählt mehrere.',
  'In der Aktionsleiste unter dem Feld eine Aktion wählen, dann das Ziel anklicken. Der gelbe Kreis zeigt die Reichweite.',
  '„Zug ausführen“ oder Enter: Der Server würfelt, der Gegner reagiert, Duelle entscheidet W6 + Spielerwert.',
  'Laufen nach echter Geschwindigkeit: Ein Verteidiger stellt nur, wenn er einen Punkt des Laufwegs früher erreicht. Sonst läuft der Spieler durch und automatisch weiter, bis ein Gegner auf 3 m herankommt oder ihn stellt.',
  'Kontakt (rot markierter Verteidiger): Durchbrechen, Side-Step, Offload bis 6 m, kontrolliert zu Boden (+1 im Ruck) oder Passen.',
  'Pässe nur seitlich oder nach hinten. Passweite = 12 m + 5 × Passen + 2 × Kraft. Pass in den Lauf: Empfänger einen Laufweg geben.',
  'Wind versetzt jeden Kick (bei 30 km/h auf 40 m etwa 10 m). Ziele entsprechend vor.',
  'Knock-on: Scrum für den Gegner. Ball im Aus: Lineout. Mark in der eigenen 22: Free Kick.',
  'Abwehr: Tackelt dein Spieler, entscheidest du, wie viele Spieler in den Ruck gehen (beim Maul: wie viele Stürmer binden). Mehr Spieler erhöhen die Chance auf Ballgewinn, fehlen aber in der nächsten Abwehrlinie.',
  'Spielzüge: Loop (z. B. 10-12-10) und Crosslauf mit Ball, Dummy oder Dummy mit Pass nach außen. Nach einem Ruck: Pod-Spielzüge (Crash, Pop-Pass, hinter den Pod).',
  'Penalty: Seitenlinie (eigener Einwurf), Tor (3), Antippen oder Scrum. Fouls bringen eventuell Gelb (6 Phasen) und Vorteil.',
];

export function HowTo() {
  return (
    <div className="panel how">
      <h2>So funktioniert's</h2>
      <ol>{RULES.map(r => <li key={r}>{r}</li>)}</ol>
    </div>
  );
}
