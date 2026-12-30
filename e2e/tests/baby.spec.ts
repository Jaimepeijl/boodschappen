import { expect, type Locator, type Page } from "@playwright/test";
import {
  createHousehold,
  createList,
  expectGoodPage,
  invite,
  join,
  login,
  newLink,
  request,
  test,
  unique,
  waitForServiceWorker,
} from "./helpers";

test.skip(
  !!process.env.BASE_URL,
  "Maakt alleen accounts op de lokale testserver",
);

const toggle = (page: Page) =>
  page.getByRole("navigation", { name: "Onderdeel" });
const half = (page: Page, name: "Boodschappen" | "Baby") =>
  toggle(page).getByRole("link", { name });
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const rows = (page: Page) => page.locator(".entry");

/** Logs in as a parent and turns the feature on. */
async function start(page: Page): Promise<void> {
  await login(page, createHousehold());
  await page.goto("/huishouden");
  await expect(toggle(page)).toBeHidden();
  await page.getByLabel("Baby bijhouden").tap();
  await page.getByLabel("Naam van de baby").fill("Emma");
  await button(page, "Beginnen").tap();
  await expect(toggle(page)).toBeVisible();
}

async function openBaby(page: Page): Promise<void> {
  await half(page, "Baby").tap();
  await expect(page.getByRole("heading", { name: "Emma" })).toBeVisible();
}

interface Entry {
  type: string;
  detail: string | null;
  startedAt: string;
  endedAt: string | null;
}
const onServer = async (page: Page): Promise<Entry[]> =>
  (await (await page.context().request.get("/api/baby")).json()).entries;
const kinds = async (page: Page) =>
  (await onServer(page)).map(({ type, detail }) => detail ?? type).sort();

const box = async (locator: Locator) => (await locator.boundingBox())!;

test("beide ouders zien wat er is bijgehouden", async ({ page, browser }) => {
  await start(page);
  const anna = await invite(page, browser, unique("anna"));
  await expect(
    anna.getByRole("navigation", { name: "Hoofdmenu" }),
  ).toBeVisible();
  await openBaby(anna);
  await openBaby(page);
  for (const [name, text] of [
    ["Borst links", "Borst links"],
    ["Borst rechts, volgende", "Borst rechts"],
    ["Fles", "Fles"],
    ["Luier nat", "Luier, nat"],
    ["Luier vies", "Luier, vies"],
    ["Luier allebei", "Luier, nat en vies"],
    ["Slaapt", "Slaapt"],
  ]) {
    await button(page, name).tap();
    await expect(
      rows(anna).filter({ hasText: new RegExp(`\\d\\s*${text}\\s*Jaime`) }),
    ).toBeVisible({ timeout: 2_000 });
  }
  await button(page, "Notitie schrijven").tap();
  await expect(page.getByRole("textbox", { name: "Notitie" })).toBeFocused();
  await page.getByRole("textbox", { name: "Notitie" }).fill("Vraag over huid");
  await button(page, "Sluiten").tap();
  await expect(anna.getByText("Vraag over huid")).toBeVisible({
    timeout: 2_000,
  });
  await button(anna, "Wakker").tap();
  await expect(button(page, "Slaapt")).toBeVisible({ timeout: 2_000 });
  await expect(rows(anna)).toHaveCount(8);

  // Only a manager turns it on or off.
  await anna.goto("/huishouden");
  await expect(anna.getByRole("heading", { name: "Babygezin" })).toBeVisible();
  await expect(anna.getByLabel("Baby bijhouden")).toBeHidden();
});

test("zonder verbinding bijhouden komt later precies één keer aan", async ({
  page,
  context,
}, info) => {
  await start(page);
  await openBaby(page);
  await waitForServiceWorker(page);
  await expect(page.getByRole("heading", { name: "Emma" })).toBeVisible();
  await context.setOffline(true);
  const before = Date.now();
  await button(page, "Borst links").tap();
  await button(page, "Luier nat").tap();
  await button(page, "Slaapt").tap();
  const after = Date.now();
  await expect(page.getByText("nog niet verstuurd")).toHaveCount(3);
  await half(page, "Boodschappen").tap();
  await expect(page.getByRole("heading", { name: "Lijsten" })).toBeVisible();
  await openBaby(page);
  let phone = page;
  // The simulated iPhone cannot reload without a connection.
  if (info.project.name !== "iphone") {
    phone = await context.newPage();
    await page.close();
    await phone.goto("/");
    await expect(phone).toHaveURL(/\/baby$/);
    await expect(rows(phone)).toHaveCount(3);
  }
  await phone.waitForTimeout(1_500);
  await context.setOffline(false);
  await expect(phone.getByText("nog niet verstuurd")).toHaveCount(0, {
    timeout: 40_000,
  });
  await expect.poll(() => kinds(phone)).toEqual(["LINKS", "NAT", "SLAAP"]);
  for (const { startedAt } of await onServer(phone)) {
    expect(Date.parse(startedAt)).toBeGreaterThanOrEqual(before);
    expect(Date.parse(startedAt)).toBeLessThanOrEqual(after);
  }
  await expect(rows(phone)).toHaveCount(3);
});

test("wisselen gaat naar de laatste lijst en blijft kloppen op elke pagina", async ({
  page,
}) => {
  await start(page);
  await expect(toggle(page).locator("[aria-current]")).toHaveCount(0);
  const id = await createList(page, unique("Week"));
  await expect(half(page, "Boodschappen")).toHaveAttribute(
    "aria-current",
    "true",
  );
  await openBaby(page);
  await expect(half(page, "Baby")).toHaveAttribute("aria-current", "true");
  await page.goto("/");
  await expect(page).toHaveURL(/\/baby$/);
  await half(page, "Boodschappen").tap();
  await expect(page).toHaveURL(new RegExp(`/lijsten/${id}$`));
  await expect(page.getByLabel("Wat heb je nodig?")).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(new RegExp(`/lijsten/${id}$`));
});

test("uitzetten verbergt alles en aanzetten brengt alles terug", async ({
  page,
}) => {
  await start(page);
  await openBaby(page);
  await button(page, "Luier vies").tap();
  await expect.poll(() => kinds(page)).toEqual(["VIES"]);
  await page.goto("/huishouden");
  await page.getByLabel("Baby bijhouden").tap();
  await expect(toggle(page)).toBeHidden();
  await page.goto("/baby");
  await expect(page).toHaveURL(/\/lijsten$/);
  await page.goto("/huishouden");
  await page.getByLabel("Baby bijhouden").tap();
  await openBaby(page);
  await expect(rows(page)).toHaveCount(1);
});

test("niets ligt over elkaar en alles is groot genoeg", async ({ page }) => {
  await start(page);
  await expectGoodPage(page);
  await openBaby(page);
  await expectGoodPage(page);
  for (const name of [
    "Luier nat",
    "Luier vies",
    "Luier allebei",
    "Borst links",
    "Fles",
  ])
    await button(page, name).tap();
  await expectGoodPage(page);
  const record = page.getByRole("region", { name: "Bijhouden" });
  for (const one of await record.getByRole("button").all())
    expect((await box(one)).height).toBeGreaterThanOrEqual(56);
  const wake = await box(button(page, "Slaapt"));
  const baby = await box(half(page, "Baby"));
  expect(baby.height).toBeGreaterThanOrEqual(48);
  expect(baby.y - (wake.y + wake.height)).toBeGreaterThanOrEqual(16);
  expect(baby.y + baby.height).toBeLessThanOrEqual(page.viewportSize()!.height);

  // The last row can be scrolled clear of the buttons.
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const last = await box(rows(page).last());
  expect(last.y + last.height).toBeLessThanOrEqual((await box(record)).y);

  await rows(page).last().tap();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expectGoodPage(page);
  await button(page, "Verwijderen").tap();
  await expect(page.getByRole("dialog")).toBeHidden();
  const toast = page.locator(".toast");
  await expect(toast).toBeVisible();
  const message = await box(toast);
  expect(message.y + message.height).toBeLessThanOrEqual((await box(record)).y);
  await toast.getByRole("button", { name: "Ongedaan maken" }).tap();
  await expect(rows(page)).toHaveCount(5);
});

test("met weinig hoogte blijft alleen de wisselknop staan", async ({
  page,
}) => {
  await start(page);
  await openBaby(page);
  await page.setViewportSize({ width: 640, height: 360 });
  const position = (selector: string) =>
    page.locator(selector).evaluate((e) => getComputedStyle(e).position);
  expect(await position(".record")).toBe("static");
  expect(await position("app-part-bar")).toBe("fixed");
  await button(page, "Notitie schrijven").scrollIntoViewIfNeeded();
  await button(page, "Notitie schrijven").tap();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("met heel grote tekst blijft alles bereikbaar", async ({
  page,
  context,
}, info) => {
  test.skip(
    info.project.name === "iphone",
    "Alleen Chrome kan de letters in een test groter zetten",
  );
  await start(page);
  await openBaby(page);
  await (
    await context.newCDPSession(page)
  ).send("Page.setFontSizes", { fontSizes: { standard: 32 } });
  await expect(page.locator(".record")).toHaveCSS("position", "static");
  await button(page, "Slaapt").tap();
  await expect(button(page, "Wakker")).toBeVisible();
  await expectGoodPage(page);
});

test("na scrollen is te zien wat je net hebt bijgehouden", async ({ page }) => {
  await start(page);
  await openBaby(page);
  for (const name of [
    "Luier nat",
    "Luier vies",
    "Luier allebei",
    "Borst links",
    "Fles",
    "Slaapt",
    "Wakker",
  ]) {
    await button(page, name).tap();
  }
  await page.setViewportSize({ width: 390, height: 660 });
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const recorded = page.getByRole("region", { name: "Net bijgehouden" });
  await expect(recorded).not.toBeInViewport();
  await button(page, "Luier nat").tap();
  await expect(recorded.getByText("Luier, nat")).toBeInViewport();
  await expect(
    recorded.getByRole("button", { name: "Ongedaan maken" }),
  ).toBeInViewport();
});

test("het overzicht toont een langere periode, ook op de telefoon van een ander", async ({ page, browser }) => {
  await start(page);
  const anna = await invite(page, browser, unique("anna"));
  const { baby } = await (await page.context().request.get("/api/baby")).json();
  const time = new Date();
  time.setDate(time.getDate() - 20);
  time.setHours(10, 15, 0, 0);
  const entry = { type: "LUIER", detail: "NAT", note: "Vraag over huid", startedAt: time.toISOString() };
  await request(page, "PUT", `/api/baby/${baby.id}/entries/${crypto.randomUUID()}`, entry);
  const day = (phone: Page) => phone.getByRole("button", { name: /1 luier/ });
  for (const phone of [page, anna]) {
    await openBaby(phone);
    await phone.getByRole("link", { name: "Overzicht" }).tap();
    await expect(phone.getByText("Niets bijgehouden in deze periode.")).toBeVisible();
    await button(phone, "1M (1 maand)").tap();
    await expect(phone.getByText("Vraag over huid")).toBeVisible();
  }
  await expectGoodPage(page);
  for (const phone of [page, anna]) await day(phone).tap();
  await rows(page).tap();
  await expectGoodPage(page);
  await page.getByRole("textbox", { name: "Notitie" }).fill("Is over");
  await button(page, "Sluiten").tap();
  await expect(rows(anna)).toContainText("Is over", { timeout: 2_000 });

  // Own dates: exactly that day.
  const two = (value: number) => String(value).padStart(2, "0");
  const date = `${time.getFullYear()}-${two(time.getMonth() + 1)}-${two(time.getDate())}`;
  await button(page, "Aangepast").tap();
  await page.getByLabel("Van", { exact: true }).fill(date);
  await page.getByLabel("Tot en met").fill(date);
  await expect(page.getByText("Nog niet toegepast.")).toBeVisible();
  await expectGoodPage(page);
  await button(page, "Toepassen").tap();
  await expect(page.getByText("Nog niet toegepast.")).toBeHidden();
  await expect(day(page)).toBeVisible();

  // Without a connection only the last two weeks are there.
  await page.context().setOffline(true);
  await button(page, "3M (3 maanden)").tap();
  await expect(page.getByText("Voor een langere periode heb je verbinding nodig.")).toBeVisible();
  await expectGoodPage(page);
  await button(page, "Toon 2W").tap();
  await expect(page.getByText("Niets bijgehouden in deze periode.")).toBeVisible();
  await button(page, "3M (3 maanden)").tap();
  await page.context().setOffline(false);
  await expect(day(page)).toBeVisible({ timeout: 40_000 });
});

test("een oppas houdt mee bij op een derde telefoon en ziet verder niets", async ({
  page,
  browser,
}) => {
  await start(page);
  const anna = await invite(page, browser, unique("anna"));
  await openBaby(anna);
  await createList(page, unique("Week"));
  await page.goto("/huishouden");
  await button(page, "Oppas uitnodigen").tap();
  await expect(page.getByText(/^Open link, tot/)).toBeVisible();
  await expectGoodPage(page);
  const name = unique("oma");
  const oma = await join(browser, await newLink(page), name);

  // Straight to the baby, without anything about groceries.
  await expect(oma.getByRole("heading", { name: "Emma" })).toBeVisible();
  await expect(toggle(oma)).toBeHidden();
  const menu = oma.getByRole("navigation", { name: "Hoofdmenu" });
  await expect(menu.getByRole("link")).toHaveCount(2);
  await button(oma, "Luier nat").tap();
  await expect(rows(anna).filter({ hasText: name })).toBeVisible({
    timeout: 2_000,
  });
  await expectGoodPage(oma);
  await oma.goto("/lijsten");
  await expect(oma).toHaveURL(/\/baby$/);
  await menu.getByRole("link", { name: "Huishouden" }).tap();
  await expect(button(oma, "Uitloggen")).toBeVisible();
  await expect(oma.getByLabel("Baby bijhouden")).toBeHidden();
  await expectGoodPage(oma);
  await menu.getByRole("link", { name: "Baby" }).tap();
  await expect(rows(oma)).toHaveCount(1);
  await oma.goto("/");
  await expect(oma).toHaveURL(/\/baby$/);

  // Removed: the open screen disappears at once, the entry stays.
  await page.reload();
  await button(page, `${name} verwijderen`).tap();
  await expect(rows(oma)).toHaveCount(0, { timeout: 2_000 });
  await expect(oma).toHaveURL(/\/lijsten$/);
  await expect(button(page, `${name} verwijderen`)).toBeHidden();
  await expect(rows(anna).filter({ hasText: name })).toBeVisible();
});
