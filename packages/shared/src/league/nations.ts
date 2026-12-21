/**
 * Rugby-Nationen der Welt: Namen und Flaggen für die Nationalität der Spieler, dazu Namenslisten,
 * Städte und Vereinsnamen für die erzeugten Ligen. Alle Vereine und Spieler sind erfunden.
 */

export type NatId =
  | 'fr' | 'de' | 'en' | 'nz' | 'za' | 'ie' | 'sc' | 'au' | 'ar' | 'wa' | 'fj' | 'jp' | 'it' | 'ge' | 'us' | 'ws' | 'to';

export const NATIONS: Record<NatId, { name: string; flag: string }> = {
  fr: { name: 'Frankreich', flag: '🇫🇷' },
  de: { name: 'Deutschland', flag: '🇩🇪' },
  en: { name: 'England', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿' },
  nz: { name: 'Neuseeland', flag: '🇳🇿' },
  za: { name: 'Südafrika', flag: '🇿🇦' },
  ie: { name: 'Irland', flag: '🇮🇪' },
  sc: { name: 'Schottland', flag: '🏴󠁧󠁢󠁳󠁣󠁴󠁿' },
  au: { name: 'Australien', flag: '🇦🇺' },
  ar: { name: 'Argentinien', flag: '🇦🇷' },
  wa: { name: 'Wales', flag: '🏴󠁧󠁢󠁷󠁬󠁳󠁿' },
  fj: { name: 'Fidschi', flag: '🇫🇯' },
  jp: { name: 'Japan', flag: '🇯🇵' },
  it: { name: 'Italien', flag: '🇮🇹' },
  ge: { name: 'Georgien', flag: '🇬🇪' },
  us: { name: 'USA', flag: '🇺🇸' },
  ws: { name: 'Samoa', flag: '🇼🇸' },
  to: { name: 'Tonga', flag: '🇹🇴' },
};

export const isNat = (x: unknown): x is NatId => typeof x === 'string' && x in NATIONS;
export const natName = (x: string | undefined): string => (x && isNat(x) ? NATIONS[x].name : 'unbekannt');
export const natFlag = (x: string | undefined): string => (x && isNat(x) ? NATIONS[x].flag : '');

/** Namen der Spieler aus den neuen Rugby-Nationen (Frankreich, Deutschland, England stehen in teams.ts) */
export const NAMES: Record<Exclude<NatId, 'fr' | 'de' | 'en'>, { first: string[]; last: string[] }> = {
  nz: { first: ['Beauden', 'Ardie', 'Sam', 'Jordie', 'Codie', 'Tupou', 'Rieko', 'Dane', 'Brodie', 'Aaron', 'Damian', 'Caleb', 'Hoskins', 'Tamaiti', 'Akira', 'Wiremu', 'Tane', 'Rua', 'Mitchell', 'Quinn'],
        last: ['Te Kani', 'Ngata', 'Parata', 'Whaanga', 'Tamatea', 'Harwood', 'McAllister', 'Kerei', 'Rangi', 'Tuhoe', 'Fletcher', 'Whitelock', 'Henare', 'Pomare', 'Wairua', 'Sinclair', 'Tipene', 'Paewai', 'Matene', 'Ellison'] },
  za: { first: ['Siya', 'Eben', 'Pieter', 'Handré', 'Cheslin', 'Damian', 'Willie', 'Lukhanyo', 'Franco', 'Duane', 'Thabo', 'Sibusiso', 'Jaco', 'Ruan', 'Kwagga', 'Bongi', 'Makazole', 'Johan', 'Ox', 'Elton'],
        last: ['Van der Merwe', 'Botha', 'Steyn', 'Nel', 'Kruger', 'Coetzee', 'Mbatha', 'Ndlovu', 'Dlamini', 'Venter', 'Jacobs', 'Malherbe', 'Vermeulen', 'Mtshali', 'Fourie', 'Le Roux', 'Swart', 'Mokoena', 'Pienaar', 'Grobler'] },
  ie: { first: ['Conor', 'Cian', 'Tadhg', 'Garry', 'Jamison', 'Dan', 'Hugo', 'Caelan', 'Ronan', 'Peter', 'Josh', 'Mack', 'Oisín', 'Darragh', 'Fionn', 'Eoin', 'Ciarán', 'Seán', 'Brian', 'Paddy'],
        last: ["O'Brien", 'Murphy', 'Kelly', 'Byrne', 'Ryan', "O'Sullivan", 'Doyle', 'McCarthy', 'Walsh', 'Kearney', 'Furlong', 'Ringrose', 'Healy', 'Henderson', 'Sheehan', 'Conan', 'Keenan', 'Lowe', 'Baird', 'Gibson'] },
  sc: { first: ['Finn', 'Stuart', 'Duhan', 'Blair', 'Rory', 'Hamish', 'Ali', 'Grant', 'Zander', 'Pierre', 'Jamie', 'Fraser', 'Ewan', 'Callum', 'Angus', 'Lewis', 'Murray', 'Gregor', 'Kyle', 'Iain'],
        last: ['MacDonald', 'Hogg', 'Russell', 'Gray', 'Kinghorn', 'Darge', 'Ritchie', 'Cherry', 'Fagerson', 'Skinner', 'Horne', 'McInally', 'Sutherland', 'Graham', 'Tuipulotu', 'Steyn', 'McKenzie', 'Crosbie', 'Ashman', 'Watson'] },
  au: { first: ['Michael', 'Will', 'Tate', 'Jordan', 'Nick', 'Allan', 'Taniela', 'Rob', 'Len', 'Jake', 'Fraser', 'Harry', 'Max', 'Ned', 'Tom', 'Dylan', 'Kurtley', 'Lachlan', 'Bailey', 'Angus'],
        last: ['Hooper', 'Skelton', 'McDermott', 'Petaia', 'Frost', 'Wilson', 'Kellaway', 'Gordon', 'Ikitau', 'Valetini', 'Leota', 'Slipper', 'Arnold', 'Hanigan', 'Banks', 'Pollard', 'Bell', 'Swinton', 'Lynagh', 'Carter'] },
  ar: { first: ['Julián', 'Pablo', 'Santiago', 'Tomás', 'Marcos', 'Juan Cruz', 'Facundo', 'Matías', 'Emiliano', 'Agustín', 'Gonzalo', 'Nicolás', 'Lucio', 'Mateo', 'Ignacio', 'Rodrigo', 'Bautista', 'Thomas', 'Joel', 'Francisco'],
        last: ['Montoya', 'Matera', 'Kremer', 'Chocobares', 'Gallo', 'Isa', 'Carreras', 'Moroni', 'Boffelli', 'Bertranou', 'Sclavi', 'Alemanno', 'Oviedo', 'Petti', 'Rubiolo', 'González', 'Fernández', 'Cubelli', 'Mallía', 'Albornoz'] },
  wa: { first: ['Dafydd', 'Rhys', 'Gareth', 'Taulupe', 'Aaron', 'Jac', 'Tomos', 'Gethin', 'Ioan', 'Owain', 'Iwan', 'Elis', 'Huw', 'Cai', 'Morgan', 'Ellis', 'Taine', 'Josh', 'Leigh', 'Wyn'],
        last: ['Jones', 'Williams', 'Davies', 'Evans', 'Thomas', 'Roberts', 'Lewis', 'Morgan', 'Griffiths', 'Rees', 'Jenkins', 'Owens', 'Halfpenny', 'Biggar', 'Tipuric', 'Lydiate', 'Wainwright', 'Llewellyn', 'Pugh', 'Vaughan'] },
  fj: { first: ['Semi', 'Josua', 'Waisea', 'Viliame', 'Leone', 'Levani', 'Sireli', 'Jiuta', 'Mesake', 'Peceli', 'Eroni', 'Isoa', 'Ratu', 'Simione', 'Kitione', 'Tevita', 'Vinaya', 'Napolioni', 'Josaia', 'Albert'],
        last: ['Radradra', 'Tuisova', 'Nayacalevu', 'Mata', 'Nakarawa', 'Botia', 'Wainiqolo', 'Ravai', 'Naholo', 'Tagicakibau', 'Volavola', 'Matavesi', 'Habosi', 'Kuruvoli', 'Tamanivalu', 'Drasavu', 'Vunisa', 'Nasilasila', 'Doge', 'Waqa'] },
  jp: { first: ['Kotaro', 'Shota', 'Yutaka', 'Ryoto', 'Kazuki', 'Naoto', 'Takuya', 'Shinobu', 'Kenki', 'Yu', 'Keita', 'Daiki', 'Ryuji', 'Tatsuya', 'Shuhei', 'Hiroki', 'Kenta', 'Masato', 'Yoshitaka', 'Seunghyuk'],
        last: ['Matsushima', 'Himeno', 'Nagare', 'Tamura', 'Inagaki', 'Fukuoka', 'Horie', 'Nakamura', 'Saito', 'Sakate', 'Yamanaka', 'Tanaka', 'Kubo', 'Watanabe', 'Shimizu', 'Ishida', 'Okada', 'Maruyama', 'Hayashi', 'Kato'] },
  it: { first: ['Michele', 'Ange', 'Paolo', 'Tommaso', 'Lorenzo', 'Federico', 'Monty', 'Juan Ignacio', 'Danilo', 'Sebastian', 'Niccolò', 'Giacomo', 'Matteo', 'Alessandro', 'Luca', 'Simone', 'Marco', 'Andrea', 'Edoardo', 'Riccardo'],
        last: ['Lamaro', 'Capuozzo', 'Garbisi', 'Menoncello', 'Brex', 'Ruzza', 'Ioane', 'Negri', 'Fischetti', 'Cannone', 'Zuliani', 'Nicotera', 'Ferrari', 'Allan', 'Varney', 'Riccioni', 'Vintcent', 'Pani', 'Gesi', 'Morisi'] },
  ge: { first: ['Vasil', 'Shalva', 'Beka', 'Davit', 'Giorgi', 'Luka', 'Lasha', 'Mikheil', 'Tengiz', 'Sandro', 'Tornike', 'Otar', 'Levan', 'Merab', 'Akaki', 'Gela', 'Irakli', 'Nika', 'Zurab', 'Guram'],
        last: ['Lobzhanidze', 'Matkava', 'Gorgadze', 'Niniashvili', 'Kveseladze', 'Abuladze', 'Mamukashvili', 'Zamtaradze', 'Kakovin', 'Saghinadze', 'Jalagonia', 'Tsutskiridze', 'Sharikadze', 'Gogichashvili', 'Chachanidze', 'Aprasidze', 'Todua', 'Tapladze', 'Kerdikoshvili', 'Modebadze'] },
  us: { first: ['Tyler', 'Cody', 'Christian', 'Mason', 'Hunter', 'AJ', 'Bryce', 'Nate', 'Ryan', 'Chase', 'Luke', 'Dylan', 'Marcus', 'Brendan', 'Riley', 'Cam', 'Jason', 'Wyatt', 'Owen', 'Jake'],
        last: ['Smith', 'Johnson', 'Brown', 'Miller', 'Taylor', 'Anderson', 'Thomas', 'Jackson', 'White', 'Harris', 'Martin', 'Thompson', 'Garcia', 'Clark', 'Lewis', 'Robinson', 'Walker', 'Young', 'Allen', 'Wright'] },
  ws: { first: ['Tusi', 'Seilala', 'Ah See', 'Theo', 'Michael', 'Ulupano', 'Jordan', 'Duncan', 'Neria', 'Melani', 'Afaesetiti', 'Tumua', 'Fritz', 'Steven', 'Henry', 'Danny', 'Taleni', 'Brian', 'Lalomilo', 'Alapati'],
        last: ['Pisi', 'Mapusua', 'Tuala', 'Leiataua', 'Alaalatoa', 'Seiuli', 'Taula', 'Paia’aua', 'Leaupepe', 'Lam', 'Fonotia', 'Sopoaga', 'Tuilagi', 'Leota', 'Fosi', 'Taeao', 'Amosa', 'Lealaiauloto', 'Faasalele', 'Iona'] },
  to: { first: ['Siale', 'Tevita', 'Viliami', 'Sione', 'Salesi', 'Siosaia', 'Kurt', 'Telusa', 'Malakai', 'Halani', 'Taniela', 'Paea', 'Latu', 'Vaea', 'Ben', 'Solomone', 'Pita', 'Uasi', 'Fine', 'Ofa'],
        last: ['Piutau', 'Fifita', 'Taufa', 'Moala', 'Tupou', 'Vainikolo', 'Kata', 'Veainu', 'Havili', 'Halaifonua', 'Fonua', 'Lolohea', 'Hingano', 'Kapeli', 'Maafu', 'Faleafa', 'Tuipulotu', 'Aho', 'Funaki', 'Ma’afu'] },
};

/** Städte und Vereinsnamen der neuen Länder (erfunden) */
export const CITIES: Record<string, { a: string[]; b: string[] }> = {
  nz: { a: ['Kaiwaka', 'Ōrewa', 'Taupo', 'Rotomere', 'Whanga', 'Manu', 'Kapiti', 'Tauranga', 'Pukeko', 'Mata', 'Wai', 'Rangi', 'Harbour', 'Southland', 'Ōtaki', 'Kauri'], b: ['', ' Bay', 'ora', ' Plains', 'kino', 'rua', ' Coast', 'iti', ' Valley', 'nui'] },
  za: { a: ['Bloem', 'Kroon', 'Wit', 'Rooi', 'Kaap', 'Stellen', 'Mossel', 'Kwa', 'Umhlanga', 'Pieters', 'Vaal', 'Karoo', 'Hout', 'Groot', 'Klein', 'Hoog'], b: ['fontein', 'stad', 'berg', 'dorp', 'bosch', 'veld', 'kloof', 'baai', 'rivier', 'kop'] },
  ie: { a: ['Bally', 'Kil', 'Dun', 'Clon', 'Rath', 'Carrick', 'Glen', 'Inish', 'Kin', 'Lis', 'Ard', 'Bal'], b: ['more', 'kenny', 'garvan', 'mel', 'farnham', 'dare', 'gall', 'brack', 'sale', 'loe'] },
  sc: { a: ['Glen', 'Kirk', 'Inver', 'Strath', 'Aber', 'Dun', 'Fal', 'Mel', 'Bal', 'Auchter'], b: ['ross', 'caldy', 'ness', 'more', 'deen', 'blane', 'kirk', 'rose', 'loch', 'muir'] },
  au: { a: ['Coral', 'Wattle', 'Red', 'Sun', 'Gold', 'Eucalypt', 'Bondi', 'Swan', 'Murray', 'Hunter', 'Blue', 'Silver'], b: ['ville', ' Heights', ' Coast', ' Creek', 'dale', ' Bay', 'field', ' Point', 'wood', ' River'] },
  ar: { a: ['San ', 'Villa ', 'Puerto ', 'Río ', 'Santa ', 'Monte ', 'Ciudad ', 'Bahía '], b: ['Tandil', 'Mercedes', 'Rosario', 'Alegre', 'Paraná', 'Blanca', 'Luján', 'Carmen', 'Rafael', 'Lucía', 'Grande', 'Hermoso'] },
  wa: { a: ['Aber', 'Llan', 'Pont', 'Caer', 'Bryn', 'Pen', 'Cwm', 'Tre', 'Mer', 'Ystrad'], b: ['dare', 'elli', 'ypridd', 'narfon', 'mawr', 'arth', 'bran', 'gynlais', 'thyr', 'fawr'] },
  fj: { a: ['Nadi', 'Lautoka', 'Ba', 'Nausori', 'Savu', 'Levu', 'Rewa', 'Tavua', 'Sigatoka', 'Labasa'], b: ['', ' Town', ' Coast', ' Delta', ' Highlands'] },
  jp: { a: ['Higashi', 'Nishi', 'Kita', 'Minami', 'Shin', 'Naka', 'Taka', 'Yama', 'Kawa', 'Hama'], b: ['hara', 'saki', 'oka', 'mura', 'shima', 'zawa', 'gawa', 'yama', 'mori', 'ura'] },
  it: { a: ['Monte', 'Castel', 'Borgo', 'Villa', 'Porto', 'Sasso', 'Rocca', 'Val'], b: ['lago', 'franco', 'rosso', 'vento', 'chiaro', 'alto', 'fiore', 'marino', 'verde', 'sereno'] },
  ge: { a: ['Kuta', 'Batu', 'Zugdi', 'Gori', 'Tela', 'Mtskhe', 'Ozur', 'Sena', 'Khashu', 'Rusta'], b: ['isi', 'mi', 'eti', 'vi', 'ta', 'geti', 'shi', 'ki', 'ri', 'na'] },
  us: { a: ['Spring', 'Mill', 'Clear', 'Cedar', 'Oak', 'Lake', 'Bay', 'Red', 'Iron', 'Liberty'], b: ['field', ' City', 'ville', 'port', ' Falls', ' Springs', 'town', ' Harbor', 'wood', ' Ridge'] },
  ws: { a: ['Apia', 'Upolu', 'Savai', 'Falea', 'Leulu', 'Mulifanua', 'Vaimoso', 'Lotofaga'], b: ['', ' East', ' West', ' Valley', ' Coast'] },
};

export const CLUBS: Record<string, ((c: string) => string)[]> = {
  nz: [c => `${c} Stags`, c => `${c} Hawks`, c => `${c} RFC`, c => `${c} Tui`, c => `${c} Kahu`, c => `${c} Steelers`],
  za: [c => `${c} Bulle`, c => `${c} Leeus`, c => `${c} RK`, c => `${c} Valke`, c => `${c} Jakkals`, c => `${c} Pumas`],
  ie: [c => `${c} RFC`, c => `${c} Shamrocks`, c => `${c} Harps`, c => `${c} Rovers`, c => `${c} Clan`],
  sc: [c => `${c} RFC`, c => `${c} Thistles`, c => `${c} Clansmen`, c => `${c} Accies`, c => `${c} Warriors`],
  au: [c => `${c} Rays`, c => `${c} Dingoes`, c => `${c} RUFC`, c => `${c} Waratahs`, c => `${c} Barracudas`, c => `${c} Magpies`],
  ar: [c => `Club ${c}`, c => `Atlético ${c}`, c => `${c} RC`, c => `Universitario ${c}`, c => `Deportivo ${c}`],
  wa: [c => `${c} RFC`, c => `${c} Dragons`, c => `${c} Scarlets`, c => `${c} Ospreys`, c => `${c} Quins`],
  fj: [c => `${c} RU`, c => `${c} Warriors`, c => `${c} Sharks`, c => `${c} Drua`],
  jp: [c => `${c} Thunders`, c => `${c} Blue Revs`, c => `${c} Sungoliath`, c => `${c} Steelers`, c => `${c} Brave`],
  it: [c => `Rugby ${c}`, c => `${c} Rugby`, c => `CUS ${c}`, c => `Amatori ${c}`, c => `Fiamme ${c}`],
  ge: [c => `${c} RC`, c => `${c} Bears`, c => `Lelo ${c}`, c => `Locomotive ${c}`],
  us: [c => `${c} Rebels`, c => `${c} Legion`, c => `${c} Gilgronis`, c => `${c} Anthem`, c => `${c} Free Jacks`],
  ws: [c => `${c} RU`, c => `${c} Marist`, c => `${c} Vaiala`, c => `${c} Moata’a`],
};

/**
 * Wohin Spieler aus dem Ausland in einer Liga meist kommen (Gewichte): Pazifikinseln, Südafrika
 * und Argentinien stellen viele Profis in Europa und Japan.
 */
export const FOREIGN: [NatId, number][] = [['fj', 5], ['ws', 3], ['to', 3], ['za', 5], ['nz', 4], ['ar', 3], ['au', 3], ['ge', 2], ['ie', 1], ['sc', 1], ['wa', 1], ['en', 2], ['fr', 1], ['it', 1], ['jp', 1], ['us', 1], ['de', 1]];
