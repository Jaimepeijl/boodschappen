import { aCatalog, aList, anItem, JAIME, TestApp } from '../testing';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const OFFER = 'Zet WaterPeijl op je beginscherm';
const CLOSE = 'Niet meer tonen';

function phone(userAgent: string, { touch = 5, standalone = false } = {}): void {
  for (const [key, value] of Object.entries({ userAgent, maxTouchPoints: touch, standalone }))
    Object.defineProperty(navigator, key, { value, configurable: true });
}

const openList = () => TestApp.openLists([aList('7', [anItem('1', 'Melk')])], aCatalog());

describe('Op het beginscherm van een iPhone', () => {
  afterEach(() => {
    for (const key of ['userAgent', 'maxTouchPoints', 'standalone'])
      Reflect.deleteProperty(navigator, key);
  });

  it('legt vanaf de lijst alle stappen uit', async () => {
    phone(IPHONE);
    const app = await openList();
    expect(app.page.querySelector('app-install-steps')).toBeNull();
    await app.click(OFFER);
    expect(app.page.querySelectorAll('app-install-steps li')).toHaveLength(5);
    expect(app.text).toContain('Tik op Zet op beginscherm.');
  });

  it('blijft weg na het sluiten, maar staat nog bij je instellingen', async () => {
    phone(IPHONE);
    let app = await openList();
    await app.click(CLOSE);
    expect(app.findButton(OFFER)).toBeUndefined();
    app = await TestApp.open('/lijsten', JAIME, { keep: true });
    expect(app.findButton(OFFER)).toBeUndefined();
    app = await TestApp.open('/instellingen', JAIME, { keep: true });
    expect(app.page.querySelector('app-install-steps')).not.toBeNull();
  });

  it('herkent een iPad, die zich een Mac noemt', async () => {
    phone(MAC);
    expect((await openList()).findButton(OFFER)).toBeDefined();
  });

  it.each([
    ['op een Mac', MAC, { touch: 0 }],
    ['in de geïnstalleerde app', IPHONE, { standalone: true }],
  ])('is er niet %s', async (_, userAgent, options) => {
    phone(userAgent, options);
    expect((await openList()).findButton(OFFER)).toBeUndefined();
  });
});
