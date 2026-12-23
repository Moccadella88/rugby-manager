import { useState } from 'react';
import { RuleError, autoLineup, createClub, createManager, addPlayerCoach, defaultSalary, startGame, startStation, takeJob, type Club, type MgrInput, type MgrOffer, type NewGame, type Season } from '@rugby/shared';
import { App } from '../App.tsx';
import { StartScreen } from './StartScreen.tsx';
import { applySnapshot, hasCurrent, importText, loadFrom, loadSettings, saveSettings, saveTo, type Settings, type SlotId } from './storage.ts';

/** Demo: wie gewohnt direkt in die Saison (Startbildschirm mit ?start oder über das Menü ☰) */
const DEMO = !!import.meta.env.VITE_DEMO && !import.meta.env.VITE_PLAY && !new URLSearchParams(location.search).has('start');

/**
 * Einstieg: Startbildschirm (Neues Spiel, Spiel laden, Einstellungen) und das laufende Spiel.
 * Neues Spiel und Laden schreiben den laufenden Stand; das Spiel wird dann neu aufgebaut.
 */
export function Root() {
  const [screen, setScreen] = useState<'menu' | 'game'>(DEMO ? 'game' : 'menu');
  const [inGame, setInGame] = useState(DEMO);
  const [gameKey, setGameKey] = useState(0);
  const [settings, setSettingsState] = useState<Settings>(loadSettings);
  const setSettings = (s: Settings) => { setSettingsState(s); saveSettings(s); };
  const enter = () => { setGameKey(k => k + 1); setInGame(true); setScreen('game'); };

  const onNew = (ng: NewGame, mi: MgrInput): string | null => {
    try {
      const seed = Math.floor(Math.random() * 2 ** 31);
      const { season, squad } = startGame(ng, seed);
      // Spielertrainer: ersetzt den schwächsten Spieler (ohne Auswahl bleibt der Kader unverändert)
      const club: Club = addPlayerCoach({ ...createClub(squad, seed), mgr: startStation({ ...createManager(mi, season.date), salary: defaultSalary(season) }, season) });
      if (!applySnapshot({ season, club, lineup: autoLineup(club.squad), minutes: 20 })) return 'Der Speicher des Browsers ist voll. Lösche alte Spielstände.';
      enter();
      return null;
    } catch (e) { return e instanceof RuleError ? e.message : 'Das Spiel konnte nicht angelegt werden.'; }
  };
  /** Echte Karriere: Profil anlegen und beim gewählten Verein unterschreiben */
  const onCareer = (mi: MgrInput, o: MgrOffer): string | null => {
    try {
      const seed = Math.floor(Math.random() * 2 ** 31);
      const { season, club } = takeJob(createManager(mi, '2026-07-20'), o, null, seed);
      return switchTo(season, club);
    } catch (e) { return e instanceof RuleError ? e.message : 'Das Spiel konnte nicht angelegt werden.'; }
  };
  /** Vereinswechsel (echte Karriere): neuer Stand, Spiel neu aufbauen */
  const switchTo = (season: Season, club: Club): string | null => {
    if (!applySnapshot({ season, club, lineup: autoLineup(club.squad), minutes: 20 })) return 'Der Speicher des Browsers ist voll. Lösche alte Spielstände.';
    enter();
    return null;
  };
  const onLoad = (slot: SlotId): string | null => { if (!loadFrom(slot)) return 'Dieser Spielstand ließ sich nicht laden.'; enter(); return null; };
  const onSave = (slot: SlotId): string | null => (saveTo(slot) ? null : 'Speichern fehlgeschlagen: Der Speicher des Browsers ist voll.');
  const onImport = (text: string): string | null => { const err = importText(text); if (err) return err; enter(); return null; };

  if (screen === 'menu') {
    return <StartScreen inGame={inGame} hasCurrent={hasCurrent()} settings={settings} onSettings={setSettings}
      onContinue={() => { if (inGame) setScreen('game'); else enter(); }} onNew={onNew} onCareer={onCareer} onLoad={onLoad} onSave={onSave} onImport={onImport} />;
  }
  return <App key={gameKey} settings={settings} onMenu={() => setScreen('menu')} onSwitch={(s, c) => { switchTo(s, c); }} />;
}
