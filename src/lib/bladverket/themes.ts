// Themes: the colours, the picture at the top, the words in the word problems and the secret words.
// A theme changes only words and looks – every number on a sheet is still made by the template's code.

export interface Noun { sg: string; pl: string }
export interface Groups { box: Noun; thing: Noun }
export interface ShopItem { name: string; def: string }

export interface Theme {
  id: string;
  name: string;
  /** colour print: strong lines and headings, a pale fill, a middle tone for shading, an accent */
  colors: { main: string; soft: string; mid: string; accent: string };
  /** things to count in word problems (numbers ≥ 2, so always the plural) */
  things: Noun[];
  /** boxes with things in them: multiplication and division */
  groups: Groups[];
  /** things to buy: "en glass" (indefinite) and "glassen" (definite) */
  shop: ShopItem[];
  /** where the story happens */
  places: string[];
  /** the bar chart: a caption and five labels */
  chart: { caption: string; labels: string[]; unit: Noun };
  /** the secret words (capitals, Swedish letters allowed) */
  words: string[];
}

export const NAMES = ['Alva', 'Noah', 'Saga', 'Elias', 'Maja', 'Omar', 'Ella', 'Leo', 'Nora', 'Liam', 'Selma', 'Adam', 'Ines', 'Melvin', 'Ebba', 'Yusuf', 'Wilma', 'Hugo', 'Ali', 'Tyra'];

const n = (sg: string, pl: string): Noun => ({ sg, pl });

export const THEMES: Theme[] = [
  {
    id: 'enkel', name: 'Enkel',
    colors: { main: '#2f5d86', soft: '#eef3f8', mid: '#a9c1d9', accent: '#e07a3f' },
    things: [n('penna', 'pennor'), n('kula', 'kulor'), n('äpple', 'äpplen'), n('bok', 'böcker'), n('sudd', 'suddgummin')],
    groups: [
      { box: n('låda', 'lådor'), thing: n('penna', 'pennor') },
      { box: n('hylla', 'hyllor'), thing: n('bok', 'böcker') },
      { box: n('skål', 'skålar'), thing: n('äpple', 'äpplen') },
    ],
    shop: [
      { name: 'en penna', def: 'pennan' }, { name: 'ett block', def: 'blocket' }, { name: 'en linjal', def: 'linjalen' },
      { name: 'ett äpple', def: 'äpplet' }, { name: 'en bok', def: 'boken' }, { name: 'en ryggsäck', def: 'ryggsäcken' },
    ],
    places: ['i klassrummet', 'på skolgården', 'i biblioteket'],
    chart: { caption: 'Klassens favoritfrukt', labels: ['Äpple', 'Banan', 'Päron', 'Melon', 'Plommon'], unit: n('elev', 'elever') },
    words: ['BRA', 'KANON', 'TOPPEN', 'SUPER', 'LYSANDE', 'STJÄRNA', 'FANTASTISKT'],
  },
  {
    id: 'rymd', name: 'Rymden',
    colors: { main: '#3d3f9f', soft: '#eef0fd', mid: '#b3b6f2', accent: '#e9a21c' },
    things: [n('månsten', 'månstenar'), n('stjärna', 'stjärnor'), n('komet', 'kometer'), n('robot', 'robotar'), n('satellit', 'satelliter')],
    groups: [
      { box: n('raket', 'raketer'), thing: n('astronaut', 'astronauter') },
      { box: n('rymdkapsel', 'rymdkapslar'), thing: n('robot', 'robotar') },
      { box: n('låda', 'lådor'), thing: n('månsten', 'månstenar') },
    ],
    shop: [
      { name: 'en rymdglass', def: 'rymdglassen' }, { name: 'ett stjärnkort', def: 'stjärnkortet' }, { name: 'en raketballong', def: 'raketballongen' },
      { name: 'en stjärnlampa', def: 'stjärnlampan' }, { name: 'ett månpussel', def: 'månpusslet' }, { name: 'en teleskopkikare', def: 'kikaren' },
    ],
    places: ['på månen', 'i rymdstationen', 'på Mars'],
    chart: { caption: 'Klassens favoritplanet', labels: ['Mars', 'Jupiter', 'Saturnus', 'Venus', 'Neptunus'], unit: n('elev', 'elever') },
    words: ['UFO', 'MÅNE', 'RAKET', 'PLANET', 'RYMDEN', 'SATURNUS', 'KOMET', 'STJÄRNOR', 'ASTRONAUT', 'MÅNLANDNING'],
  },
  {
    id: 'skog', name: 'Skogen',
    colors: { main: '#2e6a3b', soft: '#edf6e8', mid: '#b2d6a3', accent: '#9c6434' },
    things: [n('kotte', 'kottar'), n('svamp', 'svampar'), n('ekollon', 'ekollon'), n('pinne', 'pinnar'), n('löv', 'löv')],
    groups: [
      { box: n('korg', 'korgar'), thing: n('svamp', 'svampar') },
      { box: n('bo', 'bon'), thing: n('fågelunge', 'fågelungar') },
      { box: n('hög', 'högar'), thing: n('kotte', 'kottar') },
    ],
    shop: [
      { name: 'en ficklampa', def: 'ficklampan' }, { name: 'en termos', def: 'termosen' }, { name: 'en fågelholk', def: 'fågelholken' },
      { name: 'en kåsa', def: 'kåsan' }, { name: 'en svampkniv', def: 'svampkniven' }, { name: 'en kompass', def: 'kompassen' },
    ],
    places: ['i skogen', 'vid stubben', 'på stigen'],
    chart: { caption: 'Djur vi såg i skogen', labels: ['Ekorre', 'Hare', 'Rådjur', 'Räv', 'Älg'], unit: n('djur', 'djur') },
    words: ['ÄLG', 'KOTTE', 'MOSSA', 'GRANEN', 'EKORRE', 'BLÅBÄR', 'SVAMPAR', 'LINGONRIS', 'KANTARELL', 'MYRSTACKEN'],
  },
  {
    id: 'hav', name: 'Havet',
    colors: { main: '#0b6c88', soft: '#e6f5f9', mid: '#9fd6e5', accent: '#ec7256' },
    things: [n('snäcka', 'snäckor'), n('fisk', 'fiskar'), n('krabba', 'krabbor'), n('sjöstjärna', 'sjöstjärnor'), n('sten', 'stenar')],
    groups: [
      { box: n('hink', 'hinkar'), thing: n('snäcka', 'snäckor') },
      { box: n('båt', 'båtar'), thing: n('fiskare', 'fiskare') },
      { box: n('nät', 'nät'), thing: n('fisk', 'fiskar') },
    ],
    shop: [
      { name: 'en badboll', def: 'badbollen' }, { name: 'ett cyklop', def: 'cyklopet' }, { name: 'en håv', def: 'håven' },
      { name: 'en hink', def: 'hinken' }, { name: 'en snorkel', def: 'snorkeln' }, { name: 'en glass', def: 'glassen' },
    ],
    places: ['på stranden', 'vid bryggan', 'i båten'],
    chart: { caption: 'Fiskar i nätet', labels: ['Torsk', 'Abborre', 'Gädda', 'Makrill', 'Sill'], unit: n('fisk', 'fiskar') },
    words: ['VAL', 'MANET', 'KRABBA', 'DELFIN', 'FYRTORN', 'SNÄCKOR', 'SJÖSTJÄRNA', 'SJÖHÄST', 'BLÄCKFISK'],
  },
  {
    id: 'fotboll', name: 'Fotboll',
    colors: { main: '#b63a2c', soft: '#fdeeeb', mid: '#f1ada4', accent: '#2f8a52' },
    things: [n('boll', 'bollar'), n('kon', 'koner'), n('tröja', 'tröjor'), n('mål', 'mål'), n('vattenflaska', 'vattenflaskor')],
    groups: [
      { box: n('lag', 'lag'), thing: n('spelare', 'spelare') },
      { box: n('nät', 'nät'), thing: n('boll', 'bollar') },
      { box: n('väska', 'väskor'), thing: n('tröja', 'tröjor') },
    ],
    shop: [
      { name: 'en fotboll', def: 'fotbollen' }, { name: 'ett par strumpor', def: 'strumporna' }, { name: 'en matchtröja', def: 'matchtröjan' },
      { name: 'ett par benskydd', def: 'benskydden' }, { name: 'en vattenflaska', def: 'vattenflaskan' }, { name: 'en keps', def: 'kepsen' },
    ],
    places: ['på planen', 'i omklädningsrummet', 'på läktaren'],
    chart: { caption: 'Mål i cupen', labels: ['Blå', 'Röda', 'Gula', 'Gröna', 'Vita'], unit: n('mål', 'mål') },
    words: ['MÅL', 'HÖRNA', 'STRAFF', 'DOMARE', 'FOTBOLL', 'PASSNING', 'MÅLVAKT', 'LÄKTAREN', 'FRISPARK'],
  },
  {
    id: 'godis', name: 'Godisbutiken',
    colors: { main: '#a8336f', soft: '#fcedf5', mid: '#f1b3d4', accent: '#e8a020' },
    things: [n('kola', 'kolor'), n('karamell', 'karameller'), n('klubba', 'klubbor'), n('geléhallon', 'geléhallon'), n('polkagris', 'polkagrisar')],
    groups: [
      { box: n('påse', 'påsar'), thing: n('karamell', 'karameller') },
      { box: n('burk', 'burkar'), thing: n('klubba', 'klubbor') },
      { box: n('ask', 'askar'), thing: n('kola', 'kolor') },
    ],
    shop: [
      { name: 'en klubba', def: 'klubban' }, { name: 'en påse kolor', def: 'kolapåsen' }, { name: 'en chokladkaka', def: 'chokladkakan' },
      { name: 'en polkagris', def: 'polkagrisen' }, { name: 'ett paket tuggummi', def: 'tuggummit' }, { name: 'en burk lakrits', def: 'lakritsburken' },
    ],
    places: ['i godisbutiken', 'vid kassan', 'vid godishyllan'],
    chart: { caption: 'Sålda påsar i godisbutiken', labels: ['Kola', 'Lakrits', 'Gelé', 'Skum', 'Choklad'], unit: n('påse', 'påsar') },
    words: ['NAM', 'KOLA', 'GODIS', 'LAKRITS', 'KARAMELL', 'POLKAGRIS', 'SKUMBANAN', 'CHOKLAD', 'GELÉHALLON'],
  },
];

export const themeById = (id: string | null | undefined): Theme => THEMES.find((t) => t.id === id) || THEMES[0];
