import type { MergeSuggestion } from '$features/ingredients/types';
import { foldText } from '$features/recipes/foldText';

import type { ShoppingItem } from './stores/shopping.svelte';

const spellingOf = (name: string) => name.trim().toLowerCase();

/** Finds a different unbought line. When the folded names match, the spellings decide which line is kept. */
export function suggestedMergeTarget(
  item: ShoppingItem,
  items: readonly ShoppingItem[],
  suggestions: readonly MergeSuggestion[]
) {
  if (item.isChecked) return null;

  const spelling = spellingOf(item.name);
  const key = foldText(spelling);
  const suggestion = suggestions.find((one) => {
    const from = spellingOf(one.from.name);

    return foldText(spellingOf(one.to.name)) === key ? from === spelling : foldText(from) === key;
  });

  if (!suggestion) return null;

  const kept = spellingOf(suggestion.to.name);
  const keptKey = foldText(kept);
  const target = items.find((other) => {
    if (other.isChecked || other.itemId === item.itemId) return false;

    const otherSpelling = spellingOf(other.name);

    return key === keptKey ? otherSpelling === kept : foldText(otherSpelling) === keptKey;
  });

  return target ? { suggestion, target } : null;
}
