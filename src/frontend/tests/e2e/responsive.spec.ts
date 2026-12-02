import { expect, test, type Page } from '@playwright/test';
import {
  cookbookId,
  expectReflow,
  expectWholeWords,
  recipeId,
  responsiveData
} from './support/responsive';

// Boundary pairs catch layouts that fit a phone and a laptop but break in between.
const widths = [320, 390, 639, 640, 767, 768, 1023, 1024, 1279, 1280, 1536, 1920, 2560, 3440];

test.describe('responsive production layouts @offline', () => {
  test.use({ serviceWorkers: 'block' });

  for (const locale of ['de', 'en'] as const) {
    for (const width of widths) {
      test(`${locale} pages reflow at ${width}px`, async ({ page }, testInfo) => {
        // Widths are explicit, so running the matrix twice adds no coverage.
        test.skip(testInfo.project.name !== 'desktop', 'Explicit viewport matrix.');
        await page.setViewportSize({ width, height: 900 });
        await responsiveData(page, locale);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        for (const path of [
          '/login',
          '/register',
          '/',
          '/cookbooks',
          `/cookbooks/${cookbookId}`,
          '/week/shopping',
          '/week/plan',
          '/me',
          '/me/appearance',
          '/me/household',
          '/me/ingredients',
          '/recipes/new',
          `/recipes/${recipeId}`,
          `/recipes/${recipeId}/edit`,
          `/recipes/${recipeId}/cook`
        ]) {
          await test.step(path, async () => {
            await page.goto(path);
            await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
            await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
            await expectReflow(page);
            if (path === '/login' || path === '/register') return;
            // Cooking is a focused mode at every width: no header, no navigation.
            const focusedCooking = path.endsWith('/cook');
            await expect(page.locator('nav.nav:visible')).toHaveCount(focusedCooking ? 0 : 1);
            if (focusedCooking) {
              await expect(page.locator('.shell > header.header')).toBeHidden();
            } else {
              await expect(page.locator(width < 1024 ? 'nav.bottom' : 'nav.top')).toBeVisible();
            }
            // A recipe on a phone has no shell header: its back bar is sticky instead.
            if ((path === `/recipes/${recipeId}` && width < 832) || focusedCooking) {
              await expect(page.locator('.shell > header.header')).toBeHidden();
            } else {
              // A name, on one line: at 1024px its dot once wrapped below it.
              const wordmark = page.locator('header .wordmark');
              expect(
                await wordmark.evaluate(
                  (element) =>
                    element.getBoundingClientRect().height <
                    1.5 * parseFloat(getComputedStyle(element).fontSize)
                )
              ).toBe(true);
            }
            if (
              locale === 'de' &&
              [320, 768, 1280].includes(width) &&
              ['/', '/week/shopping', '/week/plan', `/recipes/${recipeId}`].includes(path)
            ) {
              await page.screenshot({
                path: testInfo.outputPath(`${width}-${path.replaceAll('/', '_') || 'home'}.png`)
              });
            }
            if (path === '/week/shopping' || path.endsWith('/edit')) {
              const name = page.locator(
                path === '/week/shopping' ? '#shopping-add-name' : '#g0-add-ingredient-name'
              );
              await expect(name).toBeVisible();
              expect((await name.boundingBox())!.width).toBeGreaterThanOrEqual(150);
            }
            if (path === '/' || path === '/week/plan') {
              const grid = page.locator(path === '/' ? 'ul.grid' : 'ol.week');
              const columns = await grid.evaluate(
                (el) => getComputedStyle(el).gridTemplateColumns.split(' ').length
              );
              if (path === '/week/plan') {
                for (const name of await page.locator('.card .name').all()) {
                  expect((await name.boundingBox())!.width).toBeGreaterThanOrEqual(100);
                }
              }
              if (path === '/' && width < 640) {
                // A phone lists recipes as rows, thumbnail beside the title, so a screen holds several,
                // even when the first title is a long compound.
                const card = page.locator('ul.grid > li.card').first();
                const photo = (await card.locator('.photo').boundingBox())!;
                const title = (await card.locator('.title').boundingBox())!;
                expect(photo.x + photo.width).toBeLessThanOrEqual(title.x);
                expect((await card.boundingBox())!.height).toBeLessThan(900 / 4);
              }
              if (path === '/' && width >= 1920) {
                // Large screens widen the whole page (90vw, at most 120rem, less its 3rem gutters) and the
                // grid fills it with more columns, not bigger cards.
                expect(columns).toBeGreaterThan(width >= 2560 ? 4 : 3);
                const box = (await grid.boundingBox())!;
                expect(box.width).toBeGreaterThanOrEqual(Math.min(width * 0.9, 1920) - 2 * 48 - 1);
              } else {
                expect(columns).toBe(
                  // The plan is an agenda at every width: one column of days (rows from 48rem).
                  path === '/week/plan' ? 1 : width < 640 ? 1 : width < 1024 ? 2 : 3
                );
              }
            }
          });
        }
      });
    }
  }

  for (const width of [320, 390, 1024, 1280, 1440]) {
    test(`a long compound title stays inside its plan card at ${width}px`, async ({
      page
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Explicit viewport matrix.');
      await page.setViewportSize({ width, height: 900 });
      await responsiveData(page, 'de');
      await page.goto('/week/plan');

      const title = page.locator('.card a.name[href^="/recipes/"]').first();
      await expect(title).toBeVisible();

      const measured = await title.evaluate((name) => {
        const card = name.closest('.card')!.getBoundingClientRect();
        const text = name.getBoundingClientRect();
        // One rect per line of text.
        const range = document.createRange();
        range.selectNodeContents(name);
        return {
          overflows: name.scrollWidth > name.clientWidth + 1 || text.right > card.right + 1,
          cardHeight: card.height,
          lines: range.getClientRects().length,
          lang: document.documentElement.lang
        };
      });
      expect(measured.overflows).toBe(false);
      expect(measured.lang).toBe('de');
      // Hyphenated by the page's language, so the title takes a few lines, not a tower of fragments.
      expect(measured.lines).toBeLessThanOrEqual(5);
      expect(measured.cardHeight).toBeLessThan(240);
    });
  }

  test('narrow editor, planner picker and cooking controls remain usable', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await responsiveData(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`/recipes/${recipeId}/edit`);
    await page
      .getByRole('button', {
        name: /Sonnenblumenkernvollkornbrot bearbeiten/i
      })
      .click();
    await expectReflow(page);
    await expect(page.locator('#g0-ingredient-0-name')).toBeVisible();
    expect((await page.locator('#g0-ingredient-0-name').boundingBox())!.width).toBeGreaterThan(200);
    await page.goto('/week/plan');
    await page.getByRole('button', { name: /^(Einen Tag|Eine Woche) weiter$/i }).click();
    await expectReflow(page);
    await page
      .getByRole('button', { name: /Hinzufügen/i })
      .first()
      .click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expectReflow(page);
    await page.keyboard.press('Escape');
    await page.goto(`/recipes/${recipeId}/cook`);
    const next = page.getByRole('button', { name: /nächster schritt/i });
    await expect(next).toBeEnabled();
    await next.scrollIntoViewIfNeeded();
    await expect(next).toBeInViewport({ ratio: 1 });
    expect((await next.boundingBox())!.height).toBeGreaterThanOrEqual(56);
    const button = (await next.boundingBox())!;
    expect(button.y + button.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    await expect(page.locator('nav.bottom')).toBeHidden();
    // Stopping lives in the kitchen sheet, not at the recipe's end under the step controls (culina-v2-6ilt.2).
    await expect(page.locator('article.cooking > footer')).toHaveCount(0);
    await page.getByRole('button', { name: 'Küchensteuerung' }).click();
    await expect(
      page.getByRole('dialog').getByRole('button', { name: 'Kochen beenden' })
    ).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
    await next.click();
    await expect(page.getByText('Schritt 2 von 4', { exact: true })).toBeVisible();
    await expectReflow(page);
  });

  for (const width of [320, 360]) {
    test(`a shopping line keeps its name whole beside a long amount at ${width}px`, async ({
      page
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Explicit viewport.');
      await page.setViewportSize({ width, height: 740 });
      await responsiveData(page, 'de', { longShoppingLine: true });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/week/shopping');
      const row = page.getByRole('listitem').filter({ hasText: 'Vanillezuckerpäckchen' });
      const name = row.getByText('Vanillezuckerpäckchen', { exact: true });
      await expect(name).toBeVisible();
      // One line is one unbroken word; a split word wraps to two.
      expect((await name.boundingBox())!.height).toBeLessThan(32);
      await expect(row.getByText(/Packung/)).toBeVisible();
      await expect(row.getByRole('button', { name: /Vanillezuckerpäckchen/ })).toBeInViewport();
      await expectReflow(page);
    });
  }

  for (const width of [320, 1280]) {
    test(`the shopping list names the old planned meals behind it at ${width}px`, async ({
      page
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Explicit viewport.');
      await page.setViewportSize({ width, height: 740 });
      await responsiveData(page);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/week/shopping');
      // At 1280px the list opens beside the week, where it names the meals beyond the days on screen.
      const meals = page.getByText(
        width < 1120
          ? /Mahlzeiten und Rezepte auf dieser Liste: \d+/
          : /Außerdem auf der Einkaufsliste: \d+/
      );
      await expect(meals).toBeVisible();
      await expect(page.getByText(/1 schon vergangen/)).toBeVisible();
      await meals.click();
      await expect(page.getByText('Schon vergangen', { exact: true })).toBeVisible();
      // The meal's recipe, and its day back in the plan.
      await expect(page.locator('.meals .meal-name').getByRole('link')).toBeVisible();
      await expect(page.locator('.meals .date').getByRole('link')).toBeVisible();
      await expectReflow(page);
    });
  }

  for (const width of [320, 360]) {
    test(`editor photo actions keep whole words at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 640 });
      await responsiveData(page, 'de', { draw: true });
      await page.goto(`/recipes/${recipeId}/edit`);
      const group = page.getByRole('group', { name: 'Foto' });
      await group.scrollIntoViewIfNeeded();
      const actions = page.locator('.filled-actions .button');
      await expect(actions).toHaveText(['Foto ersetzen', 'Bild generieren', 'Foto entfernen']);
      for (const button of await actions.all()) {
        const box = (await button.boundingBox())!;
        // One line each (a split word would make the button taller) and a usable touch target.
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeLessThan(56);
      }
      await expectReflow(page);
    });
  }

  for (const [width, height] of [
    [844, 390],
    [667, 375]
  ] as const) {
    test(`planner picker keeps its results usable at ${width}x${height}`, async ({
      page
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Explicit viewport.');
      await page.setViewportSize({ width, height });
      await responsiveData(page);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/week/plan');
      await page.getByRole('button', { name: /^(Einen Tag|Eine Woche) weiter$/i }).click();
      await page
        .getByRole('button', { name: /Hinzufügen/i })
        .first()
        .click();
      const dialog = page.getByRole('dialog');
      const results = dialog.locator('ul.results');
      // Searching swaps the empty suggestions the fixture answers with for its six recipes.
      await dialog.getByRole('searchbox').fill('brot');
      await expect(results.getByRole('button').first()).toBeVisible();

      // The body scrolls as a whole, so the list is as tall as its rows and nothing inside is clipped away.
      const list = await results.evaluate((element) => ({
        client: element.clientHeight,
        scroll: element.scrollHeight
      }));
      expect(list.client).toBeGreaterThan(100);
      expect(list.client).toBeGreaterThanOrEqual(list.scroll);

      // Every choice and the last result can be scrolled to and clicked, and the close control stays put.
      await expect(dialog.getByRole('button', { name: /schließen/i })).toBeInViewport();
      const lastSlot = dialog.getByRole('group', { name: 'Mahlzeit' }).getByRole('button').last();
      await lastSlot.scrollIntoViewIfNeeded();
      await expect(lastSlot).toBeInViewport();
      const last = results.getByRole('button').last();
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport();
      await last.click();
      await expect(dialog).toBeHidden();
      await expectReflow(page);
    });
  }

  test('suggested timers keep their full labels and touch targets at phone widths', async ({
    page
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Explicit viewport matrix.');
    await responsiveData(page, 'de', {
      firstStepText: '4 Min. anbraten, 30 Min. garen, 20 Stunden ruhen lassen.'
    });
    await page.goto(`/recipes/${recipeId}/cook`);
    const group = page.getByRole('group', { name: 'Timer' });
    await expect(group.getByRole('button')).toHaveCount(3);

    for (const width of [320, 390, 402]) {
      await page.setViewportSize({ width, height: 844 });
      for (const button of await group.getByRole('button').all()) {
        await expect(button).toBeInViewport({ ratio: 1 });
        const fits = await button.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(el.querySelector('.label')!);
          const label = range.getBoundingClientRect();
          return box.height >= 44 && label.left >= box.left && label.right <= box.right;
        });
        expect(fits).toBe(true);
      }
      await expectReflow(page);
    }
  });

  for (const [width, height] of [
    [320, 568],
    [320, 740],
    [844, 390]
  ] as const) {
    test(`filter dialog footer leaves the choices room at ${width}x${height}`, async ({
      page
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Explicit viewport.');
      await page.setViewportSize({ width, height });
      await responsiveData(page);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/');
      await page.getByRole('button', { name: /^Filtern/ }).click();
      const dialog = page.getByRole('dialog');
      const footerActions = dialog.locator('footer');
      const done = footerActions.getByRole('button', { name: 'Fertig' });
      await expect(done).toBeInViewport();

      const footer = (await footerActions.boundingBox())!;
      const panel = (await dialog.locator('.panel').first().boundingBox())!;
      const body = (await dialog.locator('.body').first().boundingBox())!;
      // The footer is a minor share of the dialog and the choices keep a few rows.
      expect(footer.height / panel.height).toBeLessThan(0.3);
      expect(body.height).toBeGreaterThanOrEqual(height >= 500 ? 280 : 150);

      // Every action keeps its name and a touch-sized target.
      for (const name of ['Filter zurücksetzen', 'Diese Suche speichern', 'Fertig']) {
        const box = (await footerActions.getByRole('button', { name }).boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width).toBeLessThanOrEqual(footer.x + footer.width);
      }
      await expectWholeWords(footerActions.getByRole('button'));
      await expectReflow(page);
    });
  }

  for (const [width, height, deckLimit] of [
    [320, 568, 500],
    [390, 844, 500],
    [667, 375, 340]
  ] as const) {
    test(`the suggestion deck leaves room for the library at ${width}x${height}`, async ({
      page
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Explicit phone viewport.');
      await page.setViewportSize({ width, height });
      await responsiveData(page, 'de', { suggestions: 5 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/');

      const deck = page.locator('.deck');
      await expect(deck.getByRole('link', { name: /Rezept öffnen/ }).first()).toBeVisible();
      const deckBox = (await deck.boundingBox())!;
      expect(deckBox.height).toBeLessThanOrEqual(deckLimit);

      // The whole deck, controls included, stays touch-sized.
      for (const control of [
        deck.getByRole('link', { name: /Rezept öffnen/ }).first(),
        deck.getByRole('button', { name: /nicht mehr vorschlagen/ }).first(),
        deck.getByRole('button', { name: 'Nächster Vorschlag' }),
        deck.getByRole('button', { name: 'Vorheriger Vorschlag' })
      ]) {
        const box = (await control.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
      }

      // A short landscape phone puts the photograph beside the copy rather than stacking them.
      const copy = (await deck.locator('.copy').first().boundingBox())!;
      const photo = (await deck.locator('.photo').first().boundingBox())!;
      if (width > height) {
        expect(photo.x).toBeGreaterThanOrEqual(copy.x + copy.width - 1);
      } else {
        expect(photo.y + photo.height).toBeLessThanOrEqual(copy.y + 1);
      }
      await expectReflow(page);
    });
  }

  for (const width of [320, 360, 375, 390, 430]) {
    for (const path of ['/', `/cookbooks/${cookbookId}`]) {
      test(`the filter button shares a row at ${width}px on ${path.slice(0, 10)}`, async ({
        page
      }, testInfo) => {
        test.skip(testInfo.project.name !== 'desktop', 'Explicit phone viewport.');
        await page.setViewportSize({ width, height: 800 });
        await responsiveData(page, 'de');
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto(path);

        const toolbar = page.locator('.toolbar');
        const search = toolbar.getByRole('searchbox');
        const filter = toolbar.getByRole('button', { name: /^Filtern/ });
        await expect(filter).toBeVisible();
        const searchBox = (await search.boundingBox())!;
        const filterBox = (await filter.boundingBox())!;

        // The filter sits beside the count rather than alone on a row, and stays touch-sized.
        const count = (await toolbar.locator('.summary').boundingBox())!;
        expect(Math.abs(count.y - filterBox.y)).toBeLessThan(filterBox.height);
        expect(filterBox.y).toBeGreaterThanOrEqual(searchBox.y + searchBox.height);
        expect(filterBox.height).toBeGreaterThanOrEqual(44);
        expect(searchBox.width).toBeGreaterThanOrEqual(width - 48);
        // The search, then one row; beside the rows/photos toggle the sort note may take two lines at 320px.
        expect((await toolbar.boundingBox())!.height).toBeLessThan(170);
        await expectReflow(page);
      });
    }
  }

  for (const [width, height] of [
    [320, 568],
    [375, 667]
  ] as const) {
    test(`a cookbook shows its search and recipes early at ${width}x${height}`, async ({
      page
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Explicit phone viewport.');
      await page.setViewportSize({ width, height });
      await responsiveData(page, 'de');
      await page.goto(`/cookbooks/${cookbookId}`);

      const title = page.getByRole('heading', { level: 1 });
      await expect(title).toHaveAttribute('title', /Familienrezepte/);
      const search = (await page.getByRole('searchbox').boundingBox())!;
      const grid = (await page.locator('ul.grid > li').first().boundingBox())!;
      // The search clears the bottom navigation and the first recipe card begins on the first screen.
      expect((await title.boundingBox())!.height).toBeLessThan(110);
      expect(search.y + search.height).toBeLessThan(height - 72);
      expect(grid.y).toBeLessThan(height);
      await expectReflow(page);
    });
  }

  for (const [width, height] of [
    [1440, 900],
    [1280, 800]
  ] as const) {
    test(`a recipe's photo spans the page above the title at ${width}x${height}`, async ({
      page
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Explicit viewport.');
      await page.setViewportSize({ width, height });
      await responsiveData(page, 'de', { activeCooking: false });
      await page.goto(`/recipes/${recipeId}`);

      const title = page.getByRole('heading', { level: 1 });
      await expect(title).toBeVisible();
      const surface = (await page.locator('article.surface').boundingBox())!;
      const hero = (await page.locator('article.surface > .hero').boundingBox())!;
      const titleBox = (await title.boundingBox())!;
      expect(hero.width).toBeCloseTo(surface.width, 0);
      expect(titleBox.y).toBeGreaterThanOrEqual(hero.y + hero.height);
      // At most two fifths of the window tall, so the title opens beneath it, and nothing floating over the steps.
      expect(hero.height).toBeLessThanOrEqual(height * 0.4 + 1);
      await expect(page.locator('article.surface > .cook-action')).not.toBeInViewport();
      await expectReflow(page);
    });
  }

  for (const [width, height] of [
    [1280, 800],
    [1440, 900]
  ] as const) {
    test(`a recipe's title and details open beneath its photo at ${width}x${height}`, async ({
      page
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Explicit viewport.');
      await page.setViewportSize({ width, height });
      // A name of the usual length: the long default runs to three lines at this size, which no layout keeps short.
      await responsiveData(page, 'de', { activeCooking: false, title: 'Sonntagsbrot mit Saaten' });
      await page.goto(`/recipes/${recipeId}`);

      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      // Tags follow the head; the servings lead the ingredients they change.
      const tags = (await page.locator('article.surface > .about > .tags').boundingBox())!;
      const ingredients = (await page.locator('article.surface .ingredients').boundingBox())!;
      expect(tags.y).toBeLessThan(ingredients.y);
      await expect(page.locator('article.surface .ingredients .servings')).toHaveCount(1);
      // The photo leads; the title and the tags are on the first screen, the ingredients a scroll below.
      await expect(page.getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 });
      await expect(page.locator('article.surface > .about > .tags')).toBeInViewport({ ratio: 1 });
      await expectReflow(page);
    });
  }

  test('a recipe starts within the readable part of a phone screen', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Explicit phone viewport.');
    await page.setViewportSize({ width: 390, height: 844 });
    await responsiveData(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`/recipes/${recipeId}`);

    const title = page.getByRole('heading', { level: 1 });
    const actions = page.locator('article.surface .head .actions');
    // The ingredients, which come before the tags and the note on a phone.
    const ingredients = page.locator('article.surface .ingredients');
    // The recipe's own cooking action leads back; the floating pill stays off its page.
    const resume = page.getByRole('button', { name: 'Weiterkochen' });
    await expect(title).toBeVisible();
    await expect(resume).toBeVisible();
    await expect(page.getByRole('link', { name: /Gerade am Kochen/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Kochen starten' })).toHaveCount(0);
    // The shell header gives way to the recipe's own sticky back bar.
    await expect(page.locator('.shell > header.header')).toBeHidden();

    // The photo is big on purpose (4:3, at most 18rem). Since the actions left the photograph for a row of their own
    // and the description joined the head, the servings no longer fit above the bar on a phone; the title and that
    // one row of actions must still clear it, and the ingredients start on the first screen.
    const hero = (await page.locator('article.surface > .hero').boundingBox())!;
    expect(hero.height).toBeLessThanOrEqual(288);
    const resumeBox = (await resume.boundingBox())!;
    const titleBox = (await title.boundingBox())!;
    expect(titleBox.y + titleBox.height).toBeLessThan(resumeBox.y);
    const actionsBox = (await actions.boundingBox())!;
    expect(actionsBox.height).toBeLessThanOrEqual(56);
    expect(actionsBox.y + actionsBox.height).toBeLessThan(resumeBox.y);
    expect((await ingredients.boundingBox())!.y).toBeLessThan(resumeBox.y);
    await expectReflow(page);
    await page.screenshot({ path: testInfo.outputPath('recipe-reading-390.png') });
  });

  for (const [width, height] of [
    [844, 390],
    [667, 375]
  ] as const) {
    test(`a recipe opens on its title with the photo kept at ${width}x${height}`, async ({
      page
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Explicit viewport.');
      await page.setViewportSize({ width, height });
      await responsiveData(page, 'de', { activeCooking: false });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/recipes/${recipeId}`);

      const title = page.getByRole('heading', { level: 1 });
      await expect(title).toBeVisible();
      const hero = (await page.locator('article.surface > .hero').boundingBox())!;
      const titleBox = (await title.boundingBox())!;
      const start = (await page.getByRole('button', { name: 'Kochen starten' }).boundingBox())!;
      // The photograph stands beside the title, and still has a usable size.
      expect(hero.x + hero.width).toBeLessThanOrEqual(titleBox.x);
      expect(hero.height).toBeGreaterThanOrEqual(96);
      // The title's first line is read above the floating start action.
      expect(titleBox.y + 40).toBeLessThanOrEqual(start.y);
      await expect(page.getByRole('button', { name: 'Kochen starten' })).toBeInViewport();
      await expectReflow(page);
    });
  }

  for (const locale of ['de', 'en'] as const) {
    test(`${locale} cooking actions stay compact across phone and tablet widths`, async ({
      page
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Explicit viewport and text-size matrix.');
      await responsiveData(page, locale, { longSteps: true });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      for (const [width, fontSize] of [
        [320, 16],
        [390, 16],
        [639, 16],
        [640, 16],
        [768, 16],
        [1024, 16],
        [1280, 16],
        [768, 24]
      ] as const) {
        await page.setViewportSize({ width, height: 1000 });
        await page.goto(`/recipes/${recipeId}/cook`);
        await page.evaluate((size) => {
          document.documentElement.style.fontSize = `${size}px`;
        }, fontSize);
        const controls = page.locator('.controls:has(.moves)');
        const next = controls.getByRole('button', { name: /nächster schritt|next step/i });
        await expect(next).toBeEnabled();
        await next.scrollIntoViewIfNeeded();
        await expect(next).toBeInViewport({ ratio: 1 });
        const box = (await next.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(100);
        expect(box.height).toBeLessThanOrEqual(fontSize * 5);
        expect((await controls.boundingBox())!.height).toBeLessThanOrEqual(fontSize * 13);
        // Reflow checks cannot catch a word broken into a tall stack of letters.
        const words = await next.locator('.advance-label').evaluate((element) => {
          const text = element.firstChild!;
          return [...text.textContent!.matchAll(/\S+/g)].map((word) => {
            const range = document.createRange();
            range.setStart(text, word.index!);
            range.setEnd(text, word.index! + word[0].length);
            return range.getClientRects().length;
          });
        });
        expect(words.every((lines) => lines === 1)).toBe(true);
        await expectReflow(page);
        if (locale === 'de' && [390, 640].includes(width)) {
          await page.screenshot({ path: testInfo.outputPath(`cooking-actions-${width}.png`) });
        }
        await next.click();
        await expect(
          page.getByText(locale === 'de' ? 'Schritt 2 von 4' : 'Step 2 of 4', { exact: true })
        ).toBeVisible();
        await controls.getByRole('button', { name: /vorheriger schritt|previous step/i }).click();
        await expect(
          page.getByText(locale === 'de' ? 'Schritt 1 von 4' : 'Step 1 of 4', { exact: true })
        ).toBeVisible();
      }
    });
  }

  test('cooking hides app navigation at every width and returns to the recipe without losing its place', async ({
    page
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Explicit viewport transitions.');
    await responsiveData(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 844 });
    const ended: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'DELETE' && /cook-sessions|timers/.test(request.url())) {
        ended.push(request.url());
      }
    });
    await page.goto(`/recipes/${recipeId}/cook?yield=4`);
    await page.getByRole('button', { name: /nächster schritt/i }).click();
    await expect(page.getByText('Schritt 2 von 4', { exact: true })).toBeVisible();

    for (const width of [390, 1023, 1024, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const header = page.locator('.shell > header.header');
      await expect(header).toBeHidden();
      await expect(page.locator('nav.nav:visible')).toHaveCount(0);
      await expect
        .poll(() =>
          page.locator('.shell').evaluate((element) => {
            const style = getComputedStyle(element);
            return [
              style.getPropertyValue('--header-inset'),
              style.getPropertyValue('--bar-inset')
            ];
          })
        )
        .toEqual(['0px', '0px']);
      await expectReflow(page);
    }

    const back = page.getByRole('link', { name: 'Zurück zum Rezept' });
    await back.scrollIntoViewIfNeeded();
    await expect(back).toBeInViewport({ ratio: 1 });
    expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await back.click();
    await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}\\?yield=4$`));
    // The recipe page sheds the shell header on a phone; its own back bar takes over.
    await expect(page.locator('.shell > header.header')).toBeHidden();
    await expect(page.locator('nav.bottom')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // The recipe's own cooking action leads back; the floating pill stays off its page.
    await page.getByRole('button', { name: /weiterkochen/i }).click();
    await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}/cook\\?yield=4$`));
    await expect(page.getByText('Schritt 2 von 4', { exact: true })).toBeVisible();
    await expect(page.locator('.shell > header.header')).toBeHidden();
    expect(ended).toEqual([]);
  });

  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [844, 390],
    [1024, 900],
    [1280, 900]
  ] as const) {
    test(`start cooking stays visible and settles after the recipe at ${width}px`, async ({
      page
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Explicit viewport matrix.');
      await expectStartCookingReachable(page, width, height);
    });
  }

  test('mobile cooking action is visible on arrival and settles while scrolling', async ({
    page
  }) => {
    const viewport = page.viewportSize()!;
    await expectStartCookingReachable(page, viewport.width, viewport.height);
  });

  test('a phone reading down a recipe recedes the bottom bar to its icons, and back on a scroll up', async ({
    page
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Explicit phone viewport.');
    await page.setViewportSize({ width: 402, height: 874 });
    await responsiveData(page, 'de', { activeCooking: false });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`/recipes/${recipeId}`);

    const bar = page.locator('nav.bottom');
    const action = page.locator('article.surface > .cook-action > footer.foot');
    await expect(bar).toBeInViewport({ ratio: 1 });
    const above = (await action.boundingBox())!;

    await page.mouse.move(200, 400);
    await page.mouse.wheel(0, 300);
    // As an iOS tab bar minimises: smaller, labels gone, every destination still one tap away.
    await expect(bar).toHaveClass(/compact/);
    await expect(bar).toBeInViewport({ ratio: 1 });
    await expect(bar.getByRole('link')).toHaveCount(4);
    await expect(bar.getByText('Rezepte', { exact: true })).not.toBeInViewport();
    // The start button follows the bar down rather than floating above an empty strip.
    await expect.poll(async () => (await action.boundingBox())!.y).toBeGreaterThan(above.y + 8);

    await page.mouse.wheel(0, -100);
    await expect(bar).not.toHaveClass(/compact/);
    await expect.poll(async () => (await action.boundingBox())!.y).toBeCloseTo(above.y, 0);
  });

  test('a phone searches from a circle beside the bottom bar, a wide screen from the header', async ({
    page
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Explicit viewports.');
    await responsiveData(page, 'de');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/cookbooks');

    const search = page.getByRole('button', { name: 'Rezepte durchsuchen', exact: true });

    await expect(search).toHaveCount(1);
    await expect(search).toBeVisible();
    const phone = (await search.boundingBox())!;
    const bar = (await page.locator('nav.bottom').boundingBox())!;
    // Trailing the destinations, on their line and as tall as their dock.
    expect(phone.x).toBeGreaterThan(bar.x + bar.width);
    expect(Math.abs(phone.y + phone.height / 2 - (bar.y + bar.height / 2))).toBeLessThan(2);

    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(search).toBeVisible();
    expect((await search.boundingBox())!.y).toBeLessThan(100);
  });

  for (const [width, height] of [
    [320, 568],
    [375, 812],
    [390, 844],
    [430, 932]
  ] as const) {
    test(`the step being cooked is readable above the controls at ${width}px`, async ({
      page
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Explicit viewport matrix.');
      await page.setViewportSize({ width, height });
      await responsiveData(page);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/recipes/${recipeId}/cook`);
      const next = page.getByRole('button', { name: /nächster schritt/i });
      await expect(next).toBeEnabled();

      await expectCurrentStepReadable(page);
      for (let step = 2; step <= 4; step++) {
        await next.click();
        await expect(page.getByText(`Schritt ${step} von 4`, { exact: true })).toBeVisible();
        await expectCurrentStepReadable(page);
      }
      await page.setViewportSize({ width: height, height: width });
      await expectCurrentStepReadable(page);
      await page.screenshot({ path: testInfo.outputPath(`cook-${width}.png`) });
    });
  }

  for (const [width, height] of [
    [320, 568],
    [844, 390]
  ] as const) {
    test(`cooking controls stay pinned and compact at ${width}x${height}`, async ({
      page
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Explicit viewport matrix.');
      await page.setViewportSize({ width, height });
      await responsiveData(page, 'de', { longSteps: true });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/recipes/${recipeId}/cook`);
      const controls = page.locator('.controls:has(.moves)');
      await expect(controls.getByRole('button', { name: /nächster schritt/i })).toBeEnabled();
      await expectCurrentStepReadable(page);
      // Scrolled to read the step's end, the bar is still on screen, and takes little of it.
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight / 3));
      const box = (await controls.boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
      expect(box.height).toBeLessThanOrEqual(height * 0.33);
      for (const name of [
        /nächster schritt/i,
        /vorheriger schritt/i,
        /deine notizen|notizen/i,
        /küchen/i,
        /auto-scroll/i
      ]) {
        const button = controls.getByRole('button', { name }).first();
        await expect(button).toBeInViewport({ ratio: 1 });
        const target = (await button.boundingBox())!;
        expect(target.width).toBeGreaterThanOrEqual(44);
        expect(target.height).toBeGreaterThanOrEqual(44);
      }
      const next = controls.getByRole('button', { name: /nächster schritt/i });
      expect(
        await next.locator('.advance-label').evaluate((el) => el.getClientRects().length)
      ).toBe(1);
      await expectReflow(page);
    });
  }

  for (const [width, height] of [
    [320, 568],
    [320, 740]
  ] as const) {
    test(`the step counter stays clear of the cooking tools at ${width}x${height}`, async ({
      page
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Explicit viewport matrix.');
      await page.setViewportSize({ width, height });
      // Step 12 of 12: the widest digits the counter will usually show.
      await responsiveData(page, 'de', { stepCount: 12 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`/recipes/${recipeId}/cook`);
      const controls = page.locator('.controls:has(.moves)');
      const progress = controls.getByText('Schritt 12 von 12', { exact: true });
      await expect(progress).toBeVisible();
      const counter = (await progress.boundingBox())!;
      const panel = (await controls.boundingBox())!;
      expect(counter.x).toBeGreaterThanOrEqual(panel.x);
      expect(counter.x + counter.width).toBeLessThanOrEqual(panel.x + panel.width);
      // The counter may take two lines, never a split word, and no tool sits on it; the bar stays a small part of the screen.
      await expectWholeWords(progress);
      expect(panel.height).toBeLessThanOrEqual(height * 0.33);
      for (const tool of await controls.locator('.tools button').all()) {
        const box = (await tool.boundingBox())!;
        const apart =
          box.x >= counter.x + counter.width ||
          box.x + box.width <= counter.x ||
          box.y >= counter.y + counter.height ||
          box.y + box.height <= counter.y;
        expect(apart, (await tool.getAttribute('aria-label')) ?? undefined).toBe(true);
      }
      await expectReflow(page);
    });
  }

  test('short landscape keeps forms, dialogs and cooking reachable', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await responsiveData(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const path of ['/login', '/register', '/week/shopping', `/recipes/${recipeId}/cook`]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectReflow(page);
    }
    const next = page.getByRole('button', { name: /nächster schritt/i });
    await next.scrollIntoViewIfNeeded();
    await expect(next).toBeInViewport({ ratio: 1 });
    await page.goto('/week/plan');
    await page
      .getByRole('button', { name: /Hinzufügen/i })
      .first()
      .click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const box = (await dialog.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(390);
    await expect(dialog.getByRole('button', { name: /schließen/i })).toBeInViewport({ ratio: 1 });
    await expectReflow(page);
  });
});

/**
 * The current step starts clear of the header and ends clear of the controls and bottom navigation. Polled, and measured only after two frames:
 * a resize is answered on the next frame, and scrolling before the page's own rescue lands fights it on slow runners.
 */
async function expectCurrentStepReadable(page: Page) {
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  );

  const measure = () =>
    page.evaluate(() => {
      const top = (selector: string) => {
        const box = document.querySelector(selector)?.getBoundingClientRect();
        return box && box.height > 0 ? box.top : innerHeight;
      };
      const step = document.querySelector('.step.current')!.getBoundingClientRect();
      return {
        top: step.top,
        bottom: step.bottom,
        // A header scrolled off the top clears nothing below the screen's edge.
        clearTop: Math.max(
          0,
          document.querySelector('header.header')!.getBoundingClientRect().bottom
        ),
        clearBottom: Math.min(top('.controls:has(.moves)'), top('nav.bottom'), innerHeight)
      };
    });

  await expect
    .poll(async () => {
      const at = await measure();
      return at.top >= at.clearTop && at.top < at.clearBottom ? 'readable' : JSON.stringify(at);
    })
    .toBe('readable');

  const at = await measure();
  await page.evaluate((by) => scrollBy(0, by), Math.max(0, at.bottom - at.clearBottom));
  const scrolled = await measure();
  expect(scrolled.bottom).toBeLessThanOrEqual(scrolled.clearBottom + 1);
}

async function expectStartCookingReachable(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await responsiveData(page, 'de', { activeCooking: false });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/recipes/${recipeId}`);

  const action = page.locator('article.surface > .cook-action > footer.foot');

  // A desktop offers cooking beside the title, where the reading starts, and the end of the recipe keeps its own
  // action in place rather than floating it over the steps (culina-v2-6ilt.17).
  if (width >= 1024) {
    const inTitle = page
      .locator('article.surface > .head')
      .getByRole('button', { name: 'Kochen starten', exact: true });
    await expect(inTitle).toBeInViewport({ ratio: 1 });
    expect(
      await action.evaluate((element) => getComputedStyle(element.parentElement!).position)
    ).toBe('static');
    const body = (await page.locator('article.surface > .body').boundingBox())!;
    expect((await action.boundingBox())!.y).toBeGreaterThanOrEqual(body.y + body.height - 1);
    await expectReflow(page);
    await inTitle.click();
    await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}/cook`));
    return;
  }

  const start = page.getByRole('button', { name: 'Kochen starten', exact: true });
  await expect(start).toBeVisible();
  await expect(start).toBeInViewport({ ratio: 1 });
  expect(await action.evaluate((element) => getComputedStyle(element).position)).toBe('fixed');

  const actionBox = (await action.boundingBox())!;
  const bottom = width < 1024 ? (await page.locator('nav.bottom').boundingBox())!.y : height;
  expect(actionBox.y + actionBox.height).toBeLessThanOrEqual(bottom);

  if (width < 1024) {
    await page.setViewportSize({ width, height: height - 100 });
    await expect(start).toBeInViewport({ ratio: 1 });
    await expect
      .poll(async () => {
        const button = (await action.boundingBox())!;
        return button.y + button.height - (await page.locator('nav.bottom').boundingBox())!.y;
      })
      .toBeLessThanOrEqual(1);
    await page.setViewportSize({ width, height });
    await expect.poll(async () => (await action.boundingBox())!.y).toBeCloseTo(actionBox.y, 0);
  }

  await page.evaluate(() => window.scrollTo(0, 150));
  await expect(start).toBeInViewport({ ratio: 1 });
  expect((await action.boundingBox())!.y).toBeCloseTo(actionBox.y, 0);

  await page.locator('article.surface').evaluate((surface, dockedTop) => {
    const gap = parseFloat(getComputedStyle(surface).rowGap);
    // The recipe's last line: in one column the body is no box of its own, so its parts are measured.
    const bottom = Math.max(
      ...[...surface.querySelectorAll('.body > *')].map(
        (part) => part.getBoundingClientRect().bottom
      )
    );
    window.scrollTo(0, window.scrollY + bottom + gap - (dockedTop - 80));
  }, actionBox.y);
  await expect.poll(async () => (await action.boundingBox())!.y).toBeLessThan(actionBox.y);
  const restingBox = (await action.boundingBox())!;
  await page.evaluate(() => window.scrollBy(0, 60));
  await expect.poll(async () => (await action.boundingBox())!.y).toBeCloseTo(restingBox.y - 60, 0);

  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(start).toBeInViewport({ ratio: 1 });
  expect((await action.boundingBox())!.y).toBeCloseTo(actionBox.y, 0);
  await expectReflow(page);
  await start.click();
  await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}/cook`));
}
