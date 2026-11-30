using Domain.Nutrition;
using Domain.Search;
using Domain.Shopping;

namespace Domain.Ingredients;

/// <summary>An ingredient name a household writes, and in how many of its recipes.</summary>
public sealed record IngredientUse(string Name, int RecipeCount);

/// <summary>Why two names look like one ingredient.</summary>
public enum LookalikeReason
{
    /// <summary>They fold to the same name: "Olivenöl" and "Olivenoel".</summary>
    Spelling,

    /// <summary>They name the same food: "Hühnchenbrustfilet" and "Hähnchenbrust".</summary>
    SameFood,

    /// <summary>One letter or two apart: "Oregano" and "Origano".</summary>
    Typo
}

/// <summary>A proposal to merge one name into another the household uses more.</summary>
public sealed record MergeSuggestion(IngredientUse From, IngredientUse To, LookalikeReason Reason);

/// <summary>Finds the names in a household's recipes that are probably one ingredient.</summary>
/// <remarks>
/// Only proposals: merging rewrites recipes, so a person decides. Each name is proposed to go into
/// the most used name it looks like, following on until a name nothing outranks, so accepting every
/// proposal leaves one name per ingredient and no rule points at a name that is merged away.
/// </remarks>
public static class IngredientLookalikes
{
    /// <summary>A name shorter than this is only a typo of nothing: "Reis" and "Mais" are two foods.</summary>
    private const int ShortestTypo = 5;

    /// <summary>From this length, two slips are still a typo.</summary>
    private const int LongTypo = 9;

    /// <summary>What a word grows by in the plural or when declined: "Tomaten", "grüner", "onions".</summary>
    private static readonly string[] Endings = ["e", "en", "er", "es", "n", "r", "s"];

    /// <summary>Proposes merges, most used names first.</summary>
    /// <param name="uses">Every distinct name the household's recipes use.</param>
    /// <param name="keptApart">Folded names the household said are their own ingredient.</param>
    public static IReadOnlyList<MergeSuggestion> Find(
        IReadOnlyList<IngredientUse> uses,
        IReadOnlySet<string> keptApart)
    {
        ArgumentNullException.ThrowIfNull(uses);
        ArgumentNullException.ThrowIfNull(keptApart);

        var names = uses.OrderBy(use => use, Rank).Select(use => new Name(use)).ToList();
        var into = new Dictionary<Name, (Name To, LookalikeReason Reason)>();

        // Index earlier names by the exact invariants Reason() requires so each later name checks only
        // matching buckets while still picking the smallest matching earlier index.
        var byKey = new Dictionary<string, int>(names.Count, StringComparer.Ordinal);
        var byQualAndHead = new Dictionary<(string Qual, string Head), List<int>>();
        var byQualAndFood = new Dictionary<(string Qual, string Food), List<int>>();
        var typoAll = new Dictionary<(string Qual, char First, string Digits, int Len), List<int>>();
        var typoNoFood = new Dictionary<(string Qual, char First, string Digits, int Len), List<int>>();

        static void AddToBucket<TKey>(Dictionary<TKey, List<int>> index, TKey key, int value)
            where TKey : notnull
        {
            if (!index.TryGetValue(key, out var list))
            {
                list = [];
                index[key] = list;
            }

            list.Add(value);
        }

        void IndexEarlier(int index)
        {
            var item = names[index];
            byKey.TryAdd(item.Key, index);
            AddToBucket(byQualAndHead, (item.QualifierSignature, item.HeadKey), index);

            if (item.Food is not null)
            {
                AddToBucket(byQualAndFood, (item.QualifierSignature, item.Food), index);
            }

            if (item.Key.Length >= ShortestTypo)
            {
                var typoKey = (item.QualifierSignature, item.FirstChar, item.Digits, item.Key.Length);
                AddToBucket(typoAll, typoKey, index);

                if (item.Food is null)
                {
                    AddToBucket(typoNoFood, typoKey, index);
                }
            }
        }

        if (names.Count > 0)
        {
            IndexEarlier(0);
        }

        // Ranked best first, so a name can only go into one before it, which never goes anywhere later.
        for (var later = 1; later < names.Count; later++)
        {
            var current = names[later];

            if (!keptApart.Contains(current.Key))
            {
                var bestEarlier = int.MaxValue;
                LookalikeReason? bestReason = null;

                if (byKey.TryGetValue(current.Key, out var exactEarlier))
                {
                    bestEarlier = exactEarlier;
                    bestReason = LookalikeReason.Spelling;
                }

                void ScanBucket(List<int> bucket)
                {
                    for (var i = 0; i < bucket.Count; i++)
                    {
                        var earlier = bucket[i];
                        if (earlier >= bestEarlier)
                        {
                            break;
                        }

                        if (Reason(current, names[earlier]) is { } reason)
                        {
                            bestEarlier = earlier;
                            bestReason = reason;
                            break;
                        }
                    }
                }

                if (byQualAndHead.TryGetValue((current.QualifierSignature, current.HeadKey), out var headBucket))
                {
                    ScanBucket(headBucket);
                }

                if (current.Food is not null &&
                    byQualAndFood.TryGetValue((current.QualifierSignature, current.Food), out var foodBucket))
                {
                    ScanBucket(foodBucket);
                }

                if (current.Key.Length >= ShortestTypo)
                {
                    var typoIndex = current.Food is null ? typoAll : typoNoFood;
                    var minLen = Math.Max(ShortestTypo, current.Key.Length - 2);
                    var maxLen = current.Key.Length + 2;

                    for (var len = minLen; len <= maxLen; len++)
                    {
                        if (typoIndex.TryGetValue((current.QualifierSignature, current.FirstChar, current.Digits, len), out var typoBucket))
                        {
                            ScanBucket(typoBucket);
                        }
                    }
                }

                if (bestReason is { } matched)
                {
                    into[current] = (names[bestEarlier], matched);
                }
            }

            IndexEarlier(later);
        }

        return [.. names
            .Where(into.ContainsKey)
            .Select(name => new MergeSuggestion(name.Use, Kept(name, into).Use, into[name].Reason))];
    }

    /// <summary>
    /// The name the household already writes for what <paramref name="written"/> probably means,
    /// or null when it writes <paramref name="written"/> itself or nothing like it.
    /// </summary>
    /// <param name="written">A name being typed.</param>
    /// <param name="uses">Every distinct name the household's recipes use.</param>
    public static IngredientUse? Existing(string written, IReadOnlyList<IngredientUse> uses)
    {
        ArgumentNullException.ThrowIfNull(written);
        ArgumentNullException.ThrowIfNull(uses);

        var typed = new Name(new IngredientUse(written.Trim(), 0));

        if (typed.Use.Name.Length == 0 || uses.Any(use => use.Name == typed.Use.Name))
        {
            return null;
        }

        return uses
            .OrderBy(use => use, Rank)
            .FirstOrDefault(use => Reason(typed, new Name(use)) is not null);
    }

    /// <summary>Most used first; then the shorter name, which is usually the plain one.</summary>
    private static readonly Comparer<IngredientUse> Rank = Comparer<IngredientUse>.Create((one, other) =>
    {
        var byCount = other.RecipeCount.CompareTo(one.RecipeCount);
        var byLength = one.Name.Length.CompareTo(other.Name.Length);

        return byCount != 0 ? byCount
            : byLength != 0 ? byLength
            : string.CompareOrdinal(one.Name, other.Name);
    });

    private static Name Kept(Name name, Dictionary<Name, (Name To, LookalikeReason Reason)> into)
    {
        var kept = into[name].To;

        while (into.TryGetValue(kept, out var next))
        {
            kept = next.To;
        }

        return kept;
    }

    private static LookalikeReason? Reason(Name one, Name other)
    {
        if (one.Key == other.Key)
        {
            return LookalikeReason.Spelling;
        }

        // A kind is never a misspelling of its thing: "grüner Spargel" is not "Spargel", "Kokosmilch light" not "Kokosmilch".
        if (!one.Reading.HasSameQualifiers(other.Reading))
        {
            return null;
        }

        // The same thing in another order or case ("Spargel, grün", "grüner Spargel", "Grünspargel"), unless a word
        // about it differs: "große Zwiebel" and "gehackte Zwiebel" are written that way on purpose.
        if (SameSequence(one.Reading.Head, other.Reading.Head))
        {
            return SameUnordered(one.Reading.Descriptors, other.Reading.Descriptors) &&
                   SameSequence(one.Reading.Preparation, other.Reading.Preparation)
                ? LookalikeReason.Spelling
                : null;
        }

        if (InAnotherForm(one, other) || one.Reading.IsSameIngredient(other.Reading))
        {
            return null;
        }

        if (one.Food is not null && other.Food is not null)
        {
            // Two different foods are never a typo of each other, however close they are spelt. One food is not
            // always one thing to buy either: nutrition counts green and white asparagus alike, a shop does not.
            return one.Food == other.Food && !AreKinds(one, other) ? LookalikeReason.SameFood : null;
        }

        return IsTypo(one, other) ? LookalikeReason.Typo : null;
    }

    private static bool SameSequence(IReadOnlyList<string> one, IReadOnlyList<string> other)
    {
        var count = one.Count;
        if (count != other.Count)
        {
            return false;
        }

        for (var i = 0; i < count; i++)
        {
            if (!string.Equals(one[i], other[i], StringComparison.Ordinal))
            {
                return false;
            }
        }

        return true;
    }

    private static bool SameUnordered(IReadOnlyList<string> one, IReadOnlyList<string> other)
    {
        var count = one.Count;
        if (count != other.Count)
        {
            return false;
        }

        return count switch
        {
            0 => true,
            1 => string.Equals(one[0], other[0], StringComparison.Ordinal),
            2 => (string.Equals(one[0], other[0], StringComparison.Ordinal)
                  && string.Equals(one[1], other[1], StringComparison.Ordinal))
                 || (string.Equals(one[0], other[1], StringComparison.Ordinal)
                     && string.Equals(one[1], other[0], StringComparison.Ordinal)),
            _ => one.Order(StringComparer.Ordinal).SequenceEqual(other.Order(StringComparer.Ordinal))
        };
    }

    /// <summary>
    /// Whether the names are one word for word, a word only longer by an ending somewhere: one ingredient in
    /// another number or case, which merging would leave as "1 Tomaten" or "4 Tomate" in a recipe.
    /// </summary>
    private static bool InAnotherForm(Name one, Name other)
    {
        var words = one.Words;
        var otherWords = other.Words;

        if (words.Length != otherWords.Length)
        {
            return false;
        }

        var identical = true;

        for (var i = 0; i < words.Length; i++)
        {
            if (!string.Equals(words[i], otherWords[i], StringComparison.Ordinal))
            {
                identical = false;

                if (!Alike(words[i], otherWords[i]))
                {
                    return false;
                }
            }
        }

        return !identical;
    }

    /// <summary>
    /// Whether the names are two kinds of one thing rather than two ways of writing it: they share a word but not
    /// all of them ("grüner Spargel" and "Spargel", "weißer Spargel" and "Spargel grün"), or one ends in the
    /// other, as a German compound ends in the thing it is a kind of ("Vollmilch" and "Milch").
    /// </summary>
    private static bool AreKinds(Name one, Name other)
    {
        if (SameWords(one.Words, other.Words) && SameWords(other.Words, one.Words))
        {
            return false;
        }

        return one.Words.Any(word => other.Words.Any(otherWord => Alike(word, otherWord) ||
            word.EndsWith(otherWord, StringComparison.Ordinal) || otherWord.EndsWith(word, StringComparison.Ordinal)));
    }

    private static bool SameWords(string[] words, string[] others) =>
        words.All(word => others.Any(other => Alike(word, other)));

    private static bool Alike(string one, string other) =>
        one == other || EndsDifferently(one, other) || EndsDifferently(other, one);

    private static bool EndsDifferently(string longer, string shorter) =>
        longer.StartsWith(shorter, StringComparison.Ordinal) && Endings.Contains(longer[shorter.Length..]);

    private static bool IsTypo(Name one, Name other)
    {
        var a = one.Key;
        var b = other.Key;
        var shorter = Math.Min(a.Length, b.Length);

        if (shorter < ShortestTypo || a[0] != b[0] || !string.Equals(one.Digits, other.Digits, StringComparison.Ordinal))
        {
            return false;
        }

        var allowed = shorter >= LongTypo ? 2 : 1;

        return Math.Abs(a.Length - b.Length) <= allowed && WithinDistance(a, b, allowed);
    }

    /// <summary>Whether optimal string alignment distance is within <paramref name="allowed"/>.</summary>
    private static bool WithinDistance(string one, string other, int allowed)
    {
        var m = one.Length;
        var n = other.Length;
        var tooFar = allowed + 1;
        var stride = n + 1;

        Span<int> buffer = stride <= 257 ? stackalloc int[stride * 3] : new int[stride * 3];
        var prev2 = buffer[..stride];
        var prev1 = buffer[stride..(stride * 2)];
        var curr = buffer[(stride * 2)..];

        prev1.Fill(tooFar);
        var initMax = Math.Min(n, allowed);
        for (var j = 0; j <= initMax; j++)
        {
            prev1[j] = j;
        }

        for (var i = 1; i <= m; i++)
        {
            var lo = Math.Max(1, i - allowed);
            var hi = Math.Min(n, i + allowed);

            curr[0] = i <= allowed ? i : tooFar;
            if (lo > 1)
            {
                curr[lo - 1] = tooFar;
            }

            if (hi < n)
            {
                curr[hi + 1] = tooFar;
            }

            var rowBest = curr[0];
            var ci = one[i - 1];

            for (var j = lo; j <= hi; j++)
            {
                var cost = ci == other[j - 1] ? 0 : 1;
                var best = Math.Min(Math.Min(prev1[j] + 1, curr[j - 1] + 1), prev1[j - 1] + cost);

                if (i > 1 && j > 1 && ci == other[j - 2] && one[i - 2] == other[j - 1])
                {
                    best = Math.Min(best, prev2[j - 2] + 1);
                }

                curr[j] = best;
                if (best < rowBest)
                {
                    rowBest = best;
                }
            }

            if (rowBest > allowed)
            {
                return false;
            }

            // Rotate the three rolling rows without copying.
            var rotated = prev2;
            prev2 = prev1;
            prev1 = curr;
            curr = rotated;
        }

        return prev1[n] <= allowed;
    }

    private sealed class Name
    {
        public Name(IngredientUse use)
        {
            Use = use;
            Key = ItemName.Fold(use.Name);
            Food = FoodNames.Match(use.Name)?.Code;
            Words = SearchText.FoldAe(use.Name).Split(' ', StringSplitOptions.RemoveEmptyEntries);
            Reading = IngredientWords.Read(use.Name);
            FirstChar = Key.Length > 0 ? Key[0] : '\0';
            Digits = ExtractDigits(Key);
            QualifierSignature = BuildQualifierSignature(Reading.Qualifiers);
            HeadKey = Reading.Head.Count switch
            {
                0 => string.Empty,
                1 => Reading.Head[0],
                _ => string.Join('\0', Reading.Head)
            };
        }

        public IngredientUse Use { get; }

        public string Key { get; }

        public string? Food { get; }

        public string[] Words { get; }

        public IngredientReading Reading { get; }

        public char FirstChar { get; }

        public string Digits { get; }

        public string QualifierSignature { get; }

        public string HeadKey { get; }

        private static string ExtractDigits(string text)
        {
            var hasDigit = false;
            for (var i = 0; i < text.Length; i++)
            {
                if (char.IsAsciiDigit(text[i]))
                {
                    hasDigit = true;
                    break;
                }
            }

            if (!hasDigit)
            {
                return string.Empty;
            }

            Span<char> digits = text.Length <= 128 ? stackalloc char[text.Length] : new char[text.Length];
            var count = 0;
            for (var i = 0; i < text.Length; i++)
            {
                if (char.IsAsciiDigit(text[i]))
                {
                    digits[count++] = text[i];
                }
            }

            return new string(digits[..count]);
        }

        private static string BuildQualifierSignature(IReadOnlyList<string> qualifiers) => qualifiers.Count switch
        {
            0 => string.Empty,
            1 => qualifiers[0],
            2 => string.CompareOrdinal(qualifiers[0], qualifiers[1]) <= 0
                ? string.Concat(qualifiers[0], "\0", qualifiers[1])
                : string.Concat(qualifiers[1], "\0", qualifiers[0]),
            _ => string.Join('\0', qualifiers.Order(StringComparer.Ordinal))
        };
    }
}
