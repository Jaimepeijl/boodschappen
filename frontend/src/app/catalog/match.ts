import type { CategoryId } from './categories';
import { PRODUCTS } from './products';

export interface Match {
  category: CategoryId;
  /** Without one the icon of the category is used. */
  icon?: string;
}

export interface Product extends Match {
  /** The first one is suggested; the others are only recognised. */
  names: string[];
  popular: boolean;
}

export interface Typed {
  quantity?: string;
  name: string;
}

const OTHER: Match = { category: 'overig' };
/** Shorter names say nothing inside a word: "ei" is not in "prei". */
const MIN_ENDING = 3;

/** Capitals, accents and punctuation make no difference. */
export const normalize = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9½¼¾]+/g, ' ')
    .trim();

const capital = (name: string) =>
  name.startsWith('ij') ? `IJ${name.slice(2)}` : name.charAt(0).toUpperCase() + name.slice(1);

const squash = (name: string) => normalize(name).replaceAll(' ', '');

let products: Product[] | undefined;
let byName: Map<string, Product> | undefined;

export function allProducts(): Product[] {
  return (products ??= Object.entries(PRODUCTS).flatMap(([category, text]) =>
    text
      .split('\n')
      .filter(Boolean)
      .flatMap((line) => {
        const [group, icon] = line.replace(/^\*/, '').split(' > ');
        return group.split(', ').map((names, i) => ({
          names: names.split('/').map((name, j) => (j ? name : capital(name))),
          category: category as CategoryId,
          popular: i === 0 && line.startsWith('*'),
          ...(icon && { icon }),
        }));
      }),
  ));
}

function known(): Map<string, Product> {
  if (!byName) {
    byName = new Map();
    // "wc papier" is also found as "wcpapier".
    for (const key of [squash, normalize]) {
      for (const product of allProducts()) {
        for (const name of product.names) byName.set(key(name), product);
      }
    }
  }
  return byName;
}

/** Whether the whole text is a product. */
const exact = (name: string) => known().get(normalize(name)) ?? known().get(squash(name));

/** The same text for every spelling of one product. */
export const productName = (name: string) => normalize(exact(name)?.names[0] ?? name);

/** The longest product with which this name ends: "volkorenbrood" is bread. */
function ending(name: string): Product | undefined {
  for (let i = 0; i < name.length; i++) {
    const startsWord = i === 0 || name[i - 1] === ' ';
    if (!startsWord && name.length - i < MIN_ENDING) return undefined;
    const product = known().get(name.slice(i));
    if (product) return product;
  }
  return undefined;
}

export function categorize(name: string): Match {
  const whole = exact(name);
  if (whole) return whole;
  const words = normalize(name).split(' ');
  // What comes after the product matters least: "melk halfvol", "melk 1 liter".
  for (let count = words.length; count > 0; count--) {
    const found = ending(words.slice(0, count).join(' '));
    if (!found) continue;
    // After another product, a fruit or vegetable is only its flavour: "chips paprika".
    const flavour = found.category === 'groente-fruit' && beginning(words.slice(0, count - 1));
    return flavour || found;
  }
  return OTHER;
}

function beginning(words: string[]): Product | undefined {
  for (let count = words.length; count > 0; count--) {
    const product = exact(words.slice(0, count).join(' '));
    if (product) return product;
  }
  return undefined;
}

const NUMBER = String.raw`(?:\d+(?:[.,]\d+)?[½¼¾]?|[½¼¾])`;
const UNIT = [
  'pakken|pakjes|pakje|pak|flessen|flesjes|flesje|fles|blikken|blikjes|blikje|blik',
  'zakken|zakjes|zakje|zak|dozen|doosjes|doosje|doos|potten|potjes|potje|pot|trossen|tros',
  'kratten|krat|rollen|rol|bossen|bosjes|bosje|bos|stuks|stuk|plakken|plakjes|plak|netten|netjes|netje|net',
  'bakken|bakjes|bakje|bak|kuipjes|kuipje|tubes|tube|kilo|kg|gram|gr|g|milliliter|ml|cl|dl|liter|ltr|l',
].join('|');
const TYPED = new RegExp(
  String.raw`^((?:\d+\s*[x×]\s*)?${NUMBER})(?:\s*[x×]|\s*(${UNIT})\.?)?\s+(.+)$`,
  'i',
);
/** Numbers that belong to the product: "3 in 1 douchegel", "4 kazen saus". */
const PART_OF_NAME = /^(in|granen|kazen|minuten|persoons|seizoenen|laags)\b/i;

/** Takes the quantity from the front: "2 pakken melk". */
export function parse(text: string): Typed {
  const name = text.trim().replace(/\s+/g, ' ');
  const [, count, unit, rest] = TYPED.exec(name) ?? [];
  if (
    !rest ||
    exact(name) ||
    !/\p{L}/u.test(rest) ||
    PART_OF_NAME.test(rest) ||
    // More than one number: "2 à 3 uien", "1 1/2 liter melk".
    /^(à|a|of|tot|-) *\d|^\d+\//.test(rest) ||
    new RegExp(`^(${UNIT})\\.?$`, 'i').test(rest) ||
    !/[1-9½¼¾]/.test(count)
  ) {
    return { name };
  }
  const amount = count.replace(/\s*[x×]\s*/i, ' x ');
  return { quantity: unit ? `${amount} ${unit.toLowerCase()}` : amount, name: rest };
}

/** How well a name fits what is typed: 0 for the beginning, 1 for a later word, 2 for not. */
export function rank(name: string, typed: string): 0 | 1 | 2 {
  const text = normalize(name);
  if (text.startsWith(typed)) return 0;
  return text.includes(` ${typed}`) ? 1 : 2;
}

/** Names from the catalogue, best first. */
export function matches(typed: string): string[] {
  const text = normalize(typed);
  if (!text) return [];
  return allProducts()
    .map((product) => {
      const [name, ...others] = product.names;
      const own = rank(name, text);
      const other = Math.min(...others.map((one) => rank(one, text) + 0.5));
      return { name, popular: product.popular, rank: Math.min(own, other) };
    })
    .filter((found) => found.rank < 2)
    .sort((a, b) => a.rank - b.rank || Number(b.popular) - Number(a.popular))
    .map(({ name }) => name);
}
