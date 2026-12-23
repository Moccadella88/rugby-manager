const RULES = [
  'Rote Spieler anklicken (Shift-Klick für mehrere). Befehle sind freiwillig: Wer keinen bekommt, läuft automatisch mit, Stürmer unterstützen, Backs halten Tiefe und Breite.',
  'Laufen ohne Ball: Ein Mitspieler, der in den Raum läuft, zieht einen Verteidiger mit und öffnet so Lücken für den Ballträger.',
  'In der Aktionsleiste unter dem Feld eine Aktion wählen, dann das Ziel anklicken. Beim Kick zeigt der gelbe Kreis die Reichweite, beim Laufen gibst du nur die Richtung vor.',
  '„Zug ausführen“ (rechts in der Aktionsleiste) oder Enter: Der Server würfelt, der Gegner reagiert, Duelle entscheidet W6 + Spielerwert.',
  'Laufen nach echter Geschwindigkeit: Ein Verteidiger stellt nur, wenn er einen Punkt des Laufwegs früher erreicht. Sonst läuft der Spieler durch und automatisch weiter, bis ein Gegner, der ihn noch angreifen kann, auf 5 m herankommt oder ihn stellt. Langsamere Verfolger von hinten halten ihn nicht auf.',
  'Kontakt (rot markierter Verteidiger): Durchbrechen, Side-Step, Offload bis 6 m, kontrolliert zu Boden (+1 im Ruck) oder Passen.',
  'Pässe nur seitlich oder nach hinten. Passweite = 12 m + 5 × Passen + 2 × Kraft. Pass in den Lauf: Empfänger einen Laufweg geben.',
  'Wind versetzt jeden Kick (bei 30 km/h auf 40 m etwa 10 m). Ziele entsprechend vor.',
  'Knock-on: Scrum für den Gegner, der Ball kommt hinten bei der Nr. 8 heraus. Mark in der eigenen 22: Free Kick.',
  'Lineout: 5er oder 8er (der Hooker als Einwerfer zählt mit; Gruppen aus Fänger und zwei Liftern plus Schlussmann), Einwurf vorne, Mitte oder hinten. Der Gegner rät, wo er hebt. Danach Maul bilden oder schnell zur Nr. 9. Nach einem Kick ins Aus geht auch ein schneller Einwurf, solange keine Lineout gebildet ist.',
  'Spieluhr (10 bis 80 Minuten, im Spielmenü wählbar): Sie läuft nur, während Ball und Spieler in Bewegung sind, und steht, solange du deinen Zug planst. Ist die Zeit um, endet die Halbzeit beim nächsten toten Ball, danach Seitenwechsel.',
  'Abwehr: Tackelt dein Spieler, entscheidest du, wie viele Spieler in den Ruck gehen (beim Maul: wie viele Stürmer binden). Mehr Spieler erhöhen die Chance auf Ballgewinn, fehlen aber in der nächsten Abwehrlinie.',
  'Abseits nach dem Kick (Law 10): Wer beim Kick vor dem eigenen Kicker steht, ist im Abseits (orange Ring). Er darf nicht zum Ball laufen, muss aus 10 m um den Fänger heraus und darf erst wieder tackeln, wenn der Kicker oder ein Mitspieler von hinten an ihm vorbeigelaufen ist. Laufen oder Passen des Fängers hebt das nicht auf, ein Kick des Gegners schon.',
  'Abseits: Nach langen Sequenzen bleibt manchmal ein müder Verteidiger im Abseits (orange Ring). Greift er ein, gibt es Vorteil, stoppt er den Angriff, gibt es Penalty.',
  'Spielzüge: Loop (z. B. 10-12-10) und Crosslauf mit Ball, Dummy oder Dummy mit Pass nach außen. Nach einem Ruck: Pod-Spielzüge (Crash, Pop-Pass, hinter den Pod mit Hinterlaufen).',
  'Penalty: Seitenlinie (eigener Einwurf), Tor (3), Antippen oder Scrum. Fouls bringen Vorteil, bis 30 m Raum erlaufen sind; verlierst du vorher den Ball (auch nach einem Kick), gibt es den Penalty. Der Grund steht im Protokoll. eine Gelbe Karte (6 Phasen) zeigt der Schiedsrichter erst bei der nächsten Unterbrechung.',
];

export function HowTo() {
  return (
    <div className="panel how">
      <h2>So funktioniert's</h2>
      <ol>{RULES.map(r => <li key={r}>{r}</li>)}</ol>
    </div>
  );
}
