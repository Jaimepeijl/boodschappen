import { categorize, parse } from './match';

/** From the family's old shopping app, with the spelling corrected. */
const NAMES: Record<string, string> = {
  'groente-fruit':
    'Aardappelen, Aardbeien, Appels, Avocado, Bananen, Basilicum, Blauwe bessen, Bloemkool, Bosui, Broccoli, Champignons, Citroen, Courgette, Druiven, Gember, Knoflook, Komkommer, Limoen, Mandarijnen, Mango, Paprika, Peren, Prei, Sinaasappelen, Sla, Spinazie, Tomaten, Uien, Wortelen, Zoete aardappelen',
  bakkerij: 'Brood, Croissants, Pizzadeeg, Wraps',
  'vlees-vis': 'Garnalen, Gehakt, Kip, Spek, Tonijn, Vis, Zalm',
  'zuivel-eieren': 'Boter, Eieren, Griekse yoghurt, Melk, Kwark, Room, Yoghurt, Zure room',
  'kaas-vleeswaren':
    'Feta, Geraspte kaas, Ham, Hummus, Mozzarella, Parmezaanse kaas, Roomkaas, Salami',
  'ontbijt-beleg': 'Ahornsiroop, Chiazaad, Hagelslag, Havermout, Honing, Jam, Pindakaas',
  'pasta-rijst': 'Couscous, Kokosmelk, Noedels, Pasta, Rijst, Sojasaus',
  'conserven-sauzen':
    'Azijn, Bloem, Bouillon, Cacao, Ketchup, Mayonaise, Olijfolie, Olijven, Suiker, Tomatensaus, Vanille-extract, Zout',
  snacks: 'Chips, Chocolade, Koekjes',
  dranken: 'Bier, Koffiebonen, Thee',
  diepvries: 'IJs',
  huishouden: 'Afwasmiddel, Bakpapier, Vaatwastabletten, Wc-papier, Wasmiddel',
  verzorging: 'Shampoo, Tandenstokers, Tandpasta',
  baby: 'Luiers',
  huisdier: 'Kattenvoer, Vogelvoer',
};

/**
 * Written before the catalogue. Never add one of these texts to it because it fails here: add the
 * general product that is missing.
 */
const AS_PEOPLE_TYPE: Record<string, string> = {
  'groente-fruit':
    "2 rode paprika's, trostomaten, 1 kg kruimige aardappels, bosje radijs, snoeptomaatjes, baby spinazie, ijsbergsla, winterpeen",
  bakkerij: 'roggebrood, half volkoren, 4 kaiserbroodjes, krentenbollen',
  'vlees-vis': '500g rundergehakt, kipfilet, gerookte zalm, 2 biefstukken, verse worst, kibbeling',
  'zuivel-eieren':
    'halfvolle melk, 12 scharreleieren, Optimel aardbei, slagroom, vanillevla, magere kwark',
  'kaas-vleeswaren': 'plakjes jong belegen, rookvlees, brie',
  'ontbijt-beleg': 'Calvé pindakaas, vruchtenhagel, cruesli, appelstroop',
  'pasta-rijst': 'penne, basmatirijst, taco schelpen, volkoren spaghetti',
  'conserven-sauzen': '2 blikken tomatenblokjes, zonnebloemolie, kikkererwten',
  snacks: 'paprikachips, dropjes, stroopwafels',
  dranken: 'krat Hertog Jan, sinaasappelsap, filterkoffie',
  diepvries: 'diepvriespizza, waterijsjes',
  huishouden: 'vuilniszakken, keukenpapier, wc-eend',
  verzorging: 'paracetamol, deo',
  baby: 'billendoekjes',
  huisdier: 'kattengrit',
};

function mistakes(sample: Record<string, string>): { total: number; wrong: string[] } {
  const all = Object.entries(sample).flatMap(([category, products]) =>
    products.split(', ').map((product) => ({ category, product })),
  );
  const wrong = all
    .map((one) => ({ ...one, found: categorize(parse(one.product).name).category }))
    .filter((one) => one.found !== one.category)
    .map((one) => `${one.product}: ${one.found} in plaats van ${one.category}`);
  return { total: all.length, wrong };
}

describe('Steekproef van gewone boodschappen', () => {
  for (const [name, sample, size] of [
    ['namen', NAMES, 100],
    ['zoals je ze typt', AS_PEOPLE_TYPE, 53],
  ] as const) {
    it(`zet minstens 90% goed: ${name}`, () => {
      const { total, wrong } = mistakes(sample);
      expect(total).toBe(size);
      if (wrong.length) console.warn(`${total - wrong.length} van ${total} goed.`, wrong);
      expect(wrong.length, wrong.join('\n')).toBeLessThanOrEqual(total / 10);
    });
  }
});
