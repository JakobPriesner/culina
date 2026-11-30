using Application.Abstractions;
using Domain.Nutrition;
using Domain.Recipes;
using Infrastructure.Persistence.Recipes;

namespace Infrastructure.Persistence.Nutrition;

/// <summary>Batch projection of the detail calculator; no per-card queries or second set of nutrition rules.</summary>
internal sealed class RecipeCalories(
    DbExecutor executor,
    IFoodTable foods) : IRecipeCalories
{
    // Recovery and facets may ask several times within a request. Household choices are read once.
    private readonly Dictionary<string, IReadOnlyDictionary<Guid, LabelValue>> libraries = [];

    public async Task<IReadOnlyDictionary<Guid, LabelValue>> ReadAsync(
        Guid householdId,
        IReadOnlyList<Guid> library,
        IReadOnlyCollection<Guid>? recipeIds,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(library);
        if (recipeIds is { Count: 0 })
        {
            return new Dictionary<Guid, LabelValue>();
        }

        var key = $"{householdId}:{string.Join(',', library)}";
        if (libraries.TryGetValue(key, out var cached))
        {
            return recipeIds is null ? cached : cached.Where(pair => recipeIds.Contains(pair.Key)).ToDictionary();
        }

        // All six inputs travel in one round-trip, using the same inheritance precedence as the individual repositories.
        var inputs = await executor.QueryMultipleAsync(
            """
            select id, yield_amount, yield_kind from recipes
            where household_id = any(@library) and (@all or id = any(@ids));

            select i.*, g.recipe_id from recipe_ingredients i
            join ingredient_groups g on g.id = i.group_id
            join recipes r on r.id = g.recipe_id
            where r.household_id = any(@library) and (@all or r.id = any(@ids));

            select distinct on (name_key) name_key, food_code
            from nutrition_food_overrides
            where household_id = any(@library)
            order by name_key, array_position(@library, household_id);

            select distinct on (name_key, unit_key) name_key, unit_key, grams
            from nutrition_unit_weights
            where household_id = any(@library)
            order by name_key, unit_key, array_position(@library, household_id);

            select use_typical_weights
            from nutrition_household_settings
            where household_id = @householdId;

            select id, household_id, name, energy_kj, energy_kcal, fat, saturated_fat,
                   carbohydrate, sugars, protein, salt, gtin, source
            from household_foods
            where household_id = any(@library)
            order by name, created_at;
            """,
            new
            {
                householdId,
                library = library.ToArray(),
                all = recipeIds is null,
                ids = recipeIds?.ToArray() ?? []
            },
            async reader => (
                Recipes: (await reader.ReadAsync<YieldRow>().ConfigureAwait(false)).ToList(),
                Ingredients: (await reader.ReadAsync<IngredientRow>().ConfigureAwait(false)).ToList(),
                Corrections: (await reader.ReadAsync<CorrectionRow>().ConfigureAwait(false)).ToList(),
                Weights: (await reader.ReadAsync<WeightRow>().ConfigureAwait(false)).ToList(),
                Typical: await reader.ReadSingleOrDefaultAsync<bool?>().ConfigureAwait(false) ?? true,
                OwnFoods: (await reader.ReadAsync<OwnFoodRow>().ConfigureAwait(false)).ToList()),
            cancellationToken).ConfigureAwait(false);

        var choices = inputs.Corrections.ToDictionary(row => row.NameKey, row => row.FoodCode, StringComparer.Ordinal);
        var weighed = inputs.Weights
            .GroupBy(row => row.NameKey)
            .ToDictionary(
                group => group.Key,
                group => (IReadOnlyDictionary<string, decimal>)group.ToDictionary(row => row.UnitKey, row => row.Grams),
                StringComparer.Ordinal);
        var find = FoodLookup.With(foods, [.. inputs.OwnFoods.Select(row => row.ToFood())]);
        var batch = NutritionCalculator.Batch.Prepare(find, choices, weighed, inputs.Typical);
        var lines = inputs.Ingredients.ToLookup(line => line.RecipeId);
        var figures = new Dictionary<Guid, LabelValue>(inputs.Recipes.Count);

        foreach (var recipe in inputs.Recipes)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var yield = Yield.Create(recipe.YieldAmount, RecipeCodes.ToYieldKind(recipe.YieldKind))
                .Match(value => value, error => throw new InvalidOperationException(error.Code));
            if (batch.CalculateEnergy(
                lines[recipe.Id].Select(line => RecipeAssembler.ToIngredient(new RecipeIngredientRow
                {
                    Id = line.Id,
                    Quantity = line.Quantity,
                    Unit = line.Unit,
                    Name = line.Name,
                    Note = line.Note
                })), yield) is { } energy)
            {
                figures[recipe.Id] = energy;
            }
        }

        if (recipeIds is null)
        {
            libraries[key] = figures;
        }
        return figures;
    }

    private sealed record YieldRow
    {
        public Guid Id { get; init; }
        public decimal YieldAmount { get; init; }
        public string YieldKind { get; init; } = "servings";
    }

    private sealed record IngredientRow
    {
        public Guid RecipeId { get; init; }
        public Guid Id { get; init; }
        public decimal? Quantity { get; init; }
        public string? Unit { get; init; }
        public string Name { get; init; } = string.Empty;
        public string? Note { get; init; }
    }

    private sealed record CorrectionRow
    {
        public string NameKey { get; init; } = string.Empty;
        public string? FoodCode { get; init; }
    }

    private sealed record WeightRow
    {
        public string NameKey { get; init; } = string.Empty;
        public string UnitKey { get; init; } = string.Empty;
        public decimal Grams { get; init; }
    }

    private sealed record OwnFoodRow
    {
        public Guid Id { get; init; }
        public Guid HouseholdId { get; init; }
        public string Name { get; init; } = string.Empty;
        public decimal EnergyKj { get; init; }
        public decimal EnergyKcal { get; init; }
        public decimal? Fat { get; init; }
        public decimal? SaturatedFat { get; init; }
        public decimal? Carbohydrate { get; init; }
        public decimal? Sugars { get; init; }
        public decimal? Protein { get; init; }
        public decimal? Salt { get; init; }
        public string? Gtin { get; init; }
        public string Source { get; init; } = HouseholdFoodSources.Package;

        public HouseholdFood ToFood() =>
            new(
                Id,
                new Food(
                    HouseholdFoods.CodeOf(Id),
                    Name,
                    Name,
                    new Nutrients(EnergyKj, EnergyKcal, Fat, SaturatedFat, Carbohydrate, Sugars, Protein, Salt)),
                HouseholdId,
                Gtin,
                Source);
    }
}
