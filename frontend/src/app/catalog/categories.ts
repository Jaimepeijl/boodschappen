export type CategoryId =
  | 'groente-fruit'
  | 'bakkerij'
  | 'vlees-vis'
  | 'zuivel-eieren'
  | 'kaas-vleeswaren'
  | 'ontbijt-beleg'
  | 'pasta-rijst'
  | 'conserven-sauzen'
  | 'snacks'
  | 'dranken'
  | 'diepvries'
  | 'huishouden'
  | 'verzorging'
  | 'baby'
  | 'huisdier'
  | 'overig';

export interface Category {
  id: string;
  name: string;
  icon: string;
}

/** The built-in categories for groceries, in the order in which they are shown. */
export const CATEGORIES: readonly (Category & { id: CategoryId })[] = [
  { id: 'groente-fruit', name: 'Groente & fruit', icon: 'broccoli' },
  { id: 'bakkerij', name: 'Bakkerij', icon: 'bread' },
  { id: 'vlees-vis', name: 'Vlees & vis', icon: 'cut-of-meat' },
  { id: 'zuivel-eieren', name: 'Zuivel & eieren', icon: 'glass-of-milk' },
  { id: 'kaas-vleeswaren', name: 'Kaas & vleeswaren', icon: 'cheese-wedge' },
  { id: 'ontbijt-beleg', name: 'Ontbijt & beleg', icon: 'honey-pot' },
  { id: 'pasta-rijst', name: 'Pasta, rijst & wereldkeuken', icon: 'spaghetti' },
  { id: 'conserven-sauzen', name: 'Conserven & sauzen', icon: 'canned-food' },
  { id: 'snacks', name: 'Snoep & snacks', icon: 'cookie' },
  { id: 'dranken', name: 'Dranken', icon: 'cup-with-straw' },
  { id: 'diepvries', name: 'Diepvries', icon: 'snowflake' },
  { id: 'huishouden', name: 'Huishouden', icon: 'broom' },
  { id: 'verzorging', name: 'Verzorging', icon: 'lotion-bottle' },
  { id: 'baby', name: 'Baby', icon: 'baby-bottle' },
  { id: 'huisdier', name: 'Huisdier', icon: 'paw-prints' },
  { id: 'overig', name: 'Overig', icon: 'shopping-cart' },
];
