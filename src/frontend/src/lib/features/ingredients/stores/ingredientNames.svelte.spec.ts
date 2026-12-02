import { flushSync } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ingredientNames } from './ingredientNames.svelte';

const apple = { name: 'Apfel', recipeCount: 3 };
const apples = { name: 'Äpfel', recipeCount: 1 };
const pear = { name: 'Birne', recipeCount: 2 };
const suggestion = { from: apples, to: apple, reason: 'spelling' };

function answer(request: Request, name = apple) {
  if (request.url.endsWith('/ingredient-names')) return Response.json({ items: [name] });
  if (request.url.endsWith('/ingredient-merges')) {
    return Response.json({ items: [{ from: 'Aepfel', to: name.name }] });
  }

  return Response.json({ items: name === apple ? [suggestion] : [] });
}

const refused = () => Response.json({ code: 'ingredients.same_name' }, { status: 400 });

afterEach(() => {
  ingredientNames.reset();
  vi.unstubAllGlobals();
});

describe('ingredient names by household', () => {
  it('clears the old lists during a household switch and keeps them clear when the new read fails', async () => {
    const next = Promise.withResolvers<void>();
    vi.stubGlobal('fetch', async (request: Request) => {
      if (request.url.includes('/h1/')) return answer(request);

      await next.promise;

      return refused();
    });

    await ingredientNames.load('h1');
    expect(ingredientNames.suggestions('h1')).toEqual([suggestion]);

    const loading = ingredientNames.load('h2');
    expect(ingredientNames.status('h2')).toBe('loading');
    expect(ingredientNames.names('h2')).toEqual([]);
    expect(ingredientNames.merges('h2')).toEqual([]);
    expect(ingredientNames.suggestions('h2')).toEqual([]);

    next.resolve();
    await loading;

    expect(ingredientNames.status('h2')).toBe('failed');
    expect(ingredientNames.suggestions('h2')).toEqual([]);
  });

  it('does not restore lists from before a switch when a refused write arrives after switching back', async () => {
    const pending = Promise.withResolvers<Response>();
    let current = apple;

    vi.stubGlobal('fetch', (request: Request) =>
      request.method === 'DELETE'
        ? pending.promise
        : Promise.resolve(answer(request, request.url.includes('/h1/') ? current : pear))
    );

    await ingredientNames.load('h1');
    const dismissing = ingredientNames.keepApart('h1', suggestion.from.name);
    await ingredientNames.load('h2');
    current = pear;
    await ingredientNames.load('h1');

    pending.resolve(refused());
    expect(await dismissing).not.toBeNull();
    expect(ingredientNames.names('h1')).toEqual([pear]);
    expect(ingredientNames.suggestions('h1')).toEqual([]);
  });

  it('restores only the refused dismissal when another dismissal succeeded meanwhile', async () => {
    const pending = Promise.withResolvers<Response>();
    const pearSuggestion = {
      from: { name: 'Birnen', recipeCount: 1 },
      to: pear,
      reason: 'spelling'
    };
    let suggestions = [suggestion, pearSuggestion];

    vi.stubGlobal('fetch', async (request: Request) => {
      if (request.method === 'DELETE') {
        if (request.url.endsWith('/Birnen')) {
          suggestions = [suggestion];

          return new Response(null, { status: 204 });
        }

        return pending.promise;
      }

      return request.url.endsWith('/ingredient-merge-suggestions')
        ? Response.json({ items: suggestions })
        : answer(request);
    });

    await ingredientNames.load('h1');
    const dismissing = ingredientNames.keepApart('h1', suggestion.from.name);
    expect(ingredientNames.suggestions('h1')).toEqual([pearSuggestion]);
    expect(await ingredientNames.keepApart('h1', pearSuggestion.from.name)).toBeNull();
    expect(ingredientNames.suggestions('h1')).toEqual([]);

    pending.resolve(refused());
    expect(await dismissing).not.toBeNull();
    expect(ingredientNames.suggestions('h1')).toEqual([suggestion]);
  });

  it('can load from a Svelte effect without subscribing it to the store', async () => {
    const fetch = vi.fn((request: Request) => Promise.resolve(answer(request)));
    vi.stubGlobal('fetch', fetch);
    const stop = $effect.root(() => {
      $effect(() => {
        void ingredientNames.load('h1');
      });
    });

    try {
      flushSync();
      await vi.waitFor(() => expect(ingredientNames.status('h1')).toBe('ready'));
      expect(fetch).toHaveBeenCalledTimes(3);
    } finally {
      stop();
    }
  });
});
