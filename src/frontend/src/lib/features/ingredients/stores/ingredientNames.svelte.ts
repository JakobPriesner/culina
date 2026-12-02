import { untrack } from 'svelte';

import { http, ok, request, type AppError, type Result } from '$api';
import { LatestRead, registerStore, type LoadStatus } from '$shell/stores';

import { toMerge, toName, toSuggestion } from '../mappers';
import type { IngredientMerge, IngredientName, MergeSuggestion } from '../types';

interface IngredientLists {
  readonly names: readonly IngredientName[];
  readonly merges: readonly IngredientMerge[];
  readonly suggestions: readonly MergeSuggestion[];
}

type Change = (lists: IngredientLists) => IngredientLists;

const empty: IngredientLists = { names: [], merges: [], suggestions: [] };

/**
 * One household's ingredient names for the settings page: the names its recipes use, the merges it made, and the
 * merges the server suggests. A merge or a dismissal shows at once; a refusal puts the lists back. After a merge the
 * lists are read again, since only the server knows which spellings folded together and how many recipes changed.
 * `load` checks the household without subscribing the caller's `$effect` to the store.
 */
class IngredientNamesStore {
  #householdId = $state<string | null>(null);
  #confirmed = $state.raw<IngredientLists>(empty);
  #pending = $state.raw<readonly Change[]>([]);
  // A refresh or another mutation can finish while a change is outstanding.
  #visible = $derived(this.#pending.reduce((lists, show) => show(lists), this.#confirmed));
  #status = $state<LoadStatus>('idle');
  #latest = new LatestRead();

  names(householdId: string): readonly IngredientName[] {
    return this.#householdId === householdId ? this.#visible.names : [];
  }

  merges(householdId: string): readonly IngredientMerge[] {
    return this.#householdId === householdId ? this.#visible.merges : [];
  }

  suggestions(householdId: string): readonly MergeSuggestion[] {
    return this.#householdId === householdId ? this.#visible.suggestions : [];
  }

  status(householdId: string): LoadStatus {
    return this.#householdId === householdId ? this.#status : 'idle';
  }

  load(householdId: string): Promise<void> {
    if (untrack(() => this.#householdId) !== householdId) {
      this.#switchTo(householdId);
    }

    this.#status = 'loading';

    return this.#read(householdId);
  }

  async #read(householdId: string): Promise<void> {
    const current = this.#latest.start();
    const params = { path: { householdId } };

    const [names, merges, suggestions] = await Promise.all([
      request(() => http.GET('/api/v1/households/{householdId}/ingredient-names', { params })),
      request(() => http.GET('/api/v1/households/{householdId}/ingredient-merges', { params })),
      request(() =>
        http.GET('/api/v1/households/{householdId}/ingredient-merge-suggestions', { params })
      )
    ]);

    if (!current()) {
      return;
    }

    if (!names.ok || !merges.ok || !suggestions.ok) {
      this.#status = 'failed';

      return;
    }

    this.#confirmed = {
      names: names.value.items.map(toName),
      merges: merges.value.items.map(toMerge),
      suggestions: suggestions.value.items.map(toSuggestion)
    };
    this.#status = 'ready';
  }

  /** Merges `from` into `to`, which renames it when `to` is not in use yet. Answers the name actually kept. */
  async merge(householdId: string, from: string, to: string): Promise<Result<string>> {
    const result = await this.#change(
      householdId,
      (lists) => ({
        ...lists,
        names: lists.names.filter((one) => one.name !== from),
        suggestions: lists.suggestions.filter((one) => one.from.name !== from)
      }),
      () =>
        http.POST('/api/v1/households/{householdId}/ingredient-merges', {
          params: { path: { householdId } },
          body: { from, to }
        })
    );

    return result.ok ? ok(result.value.to) : result;
  }

  /** Accepts every suggestion, one after the other; stops at the first refusal. */
  async mergeAll(householdId: string): Promise<{ merged: number; error: AppError | null }> {
    let merged = 0;

    for (const suggestion of [...this.suggestions(householdId)]) {
      const result = await this.merge(householdId, suggestion.from.name, suggestion.to.name);

      if (!result.ok) {
        return { merged, error: result.error };
      }

      merged++;
    }

    return { merged, error: null };
  }

  /** Stops applying a merge; recipes already rewritten keep the kept name. */
  async removeMerge(householdId: string, from: string): Promise<AppError | null> {
    const result = await this.#change(
      householdId,
      (lists) => ({ ...lists, merges: lists.merges.filter((one) => one.from !== from) }),
      () =>
        http.DELETE('/api/v1/households/{householdId}/ingredient-merges/{from}', {
          params: { path: { householdId, from } }
        })
    );

    return result.ok ? null : result.error;
  }

  /** Says `from` is its own ingredient: never suggested again. */
  async keepApart(householdId: string, from: string): Promise<AppError | null> {
    const result = await this.#change(
      householdId,
      (lists) => ({
        ...lists,
        suggestions: lists.suggestions.filter((one) => one.from.name !== from)
      }),
      () =>
        http.DELETE('/api/v1/households/{householdId}/ingredient-merge-suggestions/{name}', {
          params: { path: { householdId, name: from } }
        })
    );

    return result.ok ? null : result.error;
  }

  /** Shows the change while it is pending, then refreshes on success. A refusal drops just that change. */
  async #change<T>(
    householdId: string,
    show: Change,
    send: Parameters<typeof request<T>>[0]
  ): Promise<Result<T>> {
    if (this.#householdId === householdId) {
      this.#pending = [...this.#pending, show];
    }

    const result = await request(send);

    if (this.#pending.includes(show)) {
      if (result.ok) {
        this.#confirmed = show(this.#confirmed);
      }

      this.#pending = this.#pending.filter((change) => change !== show);
    }

    if (result.ok && this.#householdId === householdId) {
      await this.#read(householdId);
    }

    return result;
  }

  #switchTo(householdId: string | null): void {
    this.#householdId = householdId;
    this.#confirmed = empty;
    this.#pending = [];
  }

  reset(): void {
    this.#latest.cancel();
    this.#switchTo(null);
    this.#status = 'idle';
  }
}

export const ingredientNames = new IngredientNamesStore();

registerStore(() => ingredientNames.reset());
