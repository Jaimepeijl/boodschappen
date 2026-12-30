import { CATEGORIES } from './categories';
import { ICONS } from './icons';
import { allProducts, categorize, matches, normalize, parse } from './match';

describe('Categorie bij een naam', () => {
  it.each([
    ['volkorenbrood', 'bakkerij'],
    ['Biologische halfvolle MELK', 'zuivel-eieren'],
    ['melk halfvol', 'zuivel-eieren'],
    ['AH halfvolle melk 1 liter', 'zuivel-eieren'],
    ['paprikachips', 'snacks'],
    ['chips paprika', 'snacks'],
    ['thee citroen', 'dranken'],
    ['appel sap', 'dranken'],
    ['pindakaas', 'ontbijt-beleg'],
    ['kokosmelk', 'pasta-rijst'],
    ['hondenbrokken', 'huisdier'],
    ['appelmoes', 'conserven-sauzen'],
    ['vaatwastabletten', 'huishouden'],
    ['prei', 'groente-fruit'],
    ['ei', 'zuivel-eieren'],
    ['creme fraiche', 'zuivel-eieren'],
    ['Crème fraîche', 'zuivel-eieren'],
    ['diepvries spinazie', 'diepvries'],
    ['zonnebrand crème', 'verzorging'],
    ['maple syrup', 'ontbijt-beleg'],
    ['schroevendraaier', 'overig'],
    ['', 'overig'],
    ['???', 'overig'],
  ])('%s → %s', (name, category) => {
    expect(categorize(name).category).toBe(category);
  });

  it('kiest een eigen icoon als dat er is', () => {
    expect(categorize('Bananen').icon).toBe('banana');
    expect(categorize('schroevendraaier').icon).toBeUndefined();
  });
});

describe('Hoeveelheid en naam', () => {
  it.each([
    ['2 pakken melk', '2 pakken', 'melk'],
    ['500g gehakt', '500 g', 'gehakt'],
    ['500 G gehakt', '500 g', 'gehakt'],
    ['2x cola', '2', 'cola'],
    ['2 x cola', '2', 'cola'],
    ['1,5 liter melk', '1,5 liter', 'melk'],
    ['½ watermeloen', '½', 'watermeloen'],
    ['12 eieren', '12', 'eieren'],
    ['1 grote ui', '1', 'grote ui'],
    ['2 x 500 g gehakt', '2 x 500 g', 'gehakt'],
    ['  3   blikken  tomaten ', '3 blikken', 'tomaten'],
  ])('%s', (text, quantity, name) => {
    expect(parse(text)).toEqual({ quantity, name });
  });

  it.each([
    'melk',
    '7up',
    '7 Up',
    '3 in 1 douchegel',
    '2 pakken',
    '500 g',
    '12',
    '0,0 bier',
    '4 kazen saus',
    '100% appelsap',
  ])('laat "%s" heel', (text) => {
    expect(parse(text)).toEqual({ name: text });
  });
});

describe('Suggesties uit de catalogus', () => {
  it('zoekt op het begin van de naam, dan op het begin van een woord', () => {
    expect(matches('me')[0]).toBe('Melk');
    expect(matches('bana')).toEqual(['Bananen', 'Bananenchips']);
    expect(matches('spagh')[0]).toBe('Spaghetti');
    expect(matches('ijsb')).toContain('IJsblokjes');
    const cheese = matches('kaas');
    expect(cheese[0]).toBe('Kaas');
    expect(cheese).toContain('Geraspte kaas');
  });

  it('vindt een product ook onder een andere naam en noemt het één keer', () => {
    expect(matches('maple')).toEqual(['Ahornsiroop']);
    expect(matches('banaan')).toEqual(['Bananen']);
    expect(matches('')).toEqual([]);
  });
});

describe('Catalogus', () => {
  it('heeft minstens 600 producten, met een bestaande categorie en een bestaand icoon', () => {
    const products = allProducts();
    expect(products.length).toBeGreaterThanOrEqual(600);
    for (const { names, category, icon } of products) {
      expect(
        CATEGORIES.map(({ id }) => id),
        names[0],
      ).toContain(category);
      if (icon) expect(Object.keys(ICONS), names[0]).toContain(icon);
      expect(names[0], names[0]).toMatch(/^[A-Z0-9]/);
    }
    for (const { icon } of CATEGORIES) expect(Object.keys(ICONS)).toContain(icon);
  });

  it('heeft elke naam één keer', () => {
    const names = allProducts().flatMap((product) => product.names.map(normalize));
    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
  });

  it('heeft 16 categorieën met Overig als laatste', () => {
    expect(CATEGORIES.length).toBe(16);
    expect(CATEGORIES.at(-1)?.id).toBe('overig');
  });
});

describe('Namen die op iets anders lijken', () => {
  it.each([
    ['frietjes', 'diepvries'],
    ['ovenfrietjes', 'diepvries'],
    ['twee broden', 'bakkerij'],
    ['spijkers', 'overig'],
    ['uienringen', 'diepvries'],
    ['huzarensalade', 'kaas-vleeswaren'],
    ['old amsterdam', 'kaas-vleeswaren'],
    ['roosvicee', 'dranken'],
    ['glansspoelmiddel', 'huishouden'],
    ['bak en braad', 'zuivel-eieren'],
  ])('%s', (name, category) => expect(categorize(name).category).toBe(category));

  it.each(['2 à 3 uien', '1 1/2 liter melk', '1 kg.'])('laat "%s" heel', (text) =>
    expect(parse(text)).toEqual({ name: text }),
  );
});
