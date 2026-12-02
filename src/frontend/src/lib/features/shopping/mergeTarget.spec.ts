import { describe, expect, it } from 'vitest';

import { suggestedMergeTarget } from './mergeTarget';
import type { ShoppingItem } from './stores/shopping.svelte';

const line = (itemId: string, name: string): ShoppingItem => ({
  itemId,
  name,
  quantity: 1,
  unit: 'g',
  section: 'spices_baking',
  isChecked: false,
  isManual: true,
  sources: []
});

const spelling = {
  from: { name: 'Sosse', recipeCount: 1 },
  to: { name: 'Soße', recipeCount: 3 },
  reason: 'spelling'
} as const;

describe('ingredient merge suggestions on the shopping list', () => {
  it('does not offer to merge a line into itself when the spellings fold to the same text', () => {
    const source = line('a', 'Sosse');

    expect(suggestedMergeTarget(source, [source], [spelling])).toBeNull();
  });

  it('offers the preferred spelling only on the row carrying the old spelling', () => {
    const source = line('a', ' Sosse ');
    const target = line('b', 'SOẞE');
    const items = [source, target];

    expect(suggestedMergeTarget(source, items, [spelling])).toEqual({
      suggestion: spelling,
      target
    });
    expect(suggestedMergeTarget(target, items, [spelling])).toBeNull();
  });

  it('still finds a different folded name when the kept line is unchecked', () => {
    const source = line('a', 'Oregano');
    const target = line('b', 'MARJORAM');
    const suggestion = {
      from: { name: 'Oregano', recipeCount: 1 },
      to: { name: 'Marjoram', recipeCount: 3 },
      reason: 'same_food'
    } as const;

    expect(suggestedMergeTarget(source, [source, target], [suggestion])?.target).toBe(target);
    expect(
      suggestedMergeTarget(source, [source, { ...target, isChecked: true }], [suggestion])
    ).toBeNull();
  });
});
