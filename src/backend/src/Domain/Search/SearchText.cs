namespace Domain.Search;

/// <summary>
/// The forms two pieces of text are compared in, in both transliterations German is written with.
/// </summary>
/// <remarks>
/// "Müsli", "Muesli" and "Musli" are one word to a person: <c>ItemName.Fold</c> uses ü → ue,
/// PostgreSQL's <c>unaccent</c> ü → u, so both are produced. They match the database's
/// <c>culina_fold_ae</c> and <c>culina_fold_a</c> (migration 0012) exactly; an integration test
/// holds them to it.
/// </remarks>
public static class SearchText
{
    private const string Accented = "ÀÁÂÃÅÈÉÊËÌÍÎÏÒÓÔÕØÙÚÛÑÇÝàáâãåèéêëìíîïòóôõøùúûñçýÿ";
    private const string Plain = "AAAAAEEEEIIIIOOOOOUUUNCYaaaaaeeeeiiiiooooouuuncyy";

    // Maps every Latin-1 character directly to its lowercase ASCII word character, or '\0' for separators.
    private static readonly char[] Latin1Fold = BuildLatin1Fold();

    /// <summary>Folds with umlauts expanded: ä becomes ae.</summary>
    public static string FoldAe(string value)
    {
        ArgumentNullException.ThrowIfNull(value);

        return Fold(value, expandUmlauts: true);
    }

    /// <summary>Folds with the diacritic stripped: ä becomes a.</summary>
    public static string FoldA(string value)
    {
        ArgumentNullException.ThrowIfNull(value);

        return Fold(value, expandUmlauts: false);
    }

    private static string Fold(string value, bool expandUmlauts)
    {
        if (value.Length == 0)
        {
            return string.Empty;
        }

        Span<char> buffer = value.Length <= 128 ? stackalloc char[value.Length * 2] : new char[value.Length * 2];
        var pos = 0;
        var pendingSpace = false;

        static void EmitOne(Span<char> dst, ref int pos, ref bool pendingSpace, char c)
        {
            if (pendingSpace && pos > 0)
            {
                dst[pos++] = ' ';
            }

            pendingSpace = false;
            dst[pos++] = c;
        }

        static void EmitTwo(Span<char> dst, ref int pos, ref bool pendingSpace, char first, char second)
        {
            if (pendingSpace && pos > 0)
            {
                dst[pos++] = ' ';
            }

            pendingSpace = false;
            dst[pos++] = first;
            dst[pos++] = second;
        }

        for (var i = 0; i < value.Length; i++)
        {
            var character = value[i];

            switch (character)
            {
                case 'ß' or 'ẞ':
                    EmitTwo(buffer, ref pos, ref pendingSpace, 's', 's');
                    continue;
                case 'Ä' or 'ä':
                    if (expandUmlauts)
                    {
                        EmitTwo(buffer, ref pos, ref pendingSpace, 'a', 'e');
                    }
                    else
                    {
                        EmitOne(buffer, ref pos, ref pendingSpace, 'a');
                    }

                    continue;
                case 'Ö' or 'ö':
                    if (expandUmlauts)
                    {
                        EmitTwo(buffer, ref pos, ref pendingSpace, 'o', 'e');
                    }
                    else
                    {
                        EmitOne(buffer, ref pos, ref pendingSpace, 'o');
                    }

                    continue;
                case 'Ü' or 'ü':
                    if (expandUmlauts)
                    {
                        EmitTwo(buffer, ref pos, ref pendingSpace, 'u', 'e');
                    }
                    else
                    {
                        EmitOne(buffer, ref pos, ref pendingSpace, 'u');
                    }

                    continue;
                case 'æ' when expandUmlauts:
                    EmitTwo(buffer, ref pos, ref pendingSpace, 'a', 'e');
                    continue;
            }

            var mapped = character <= 0xFF ? Latin1Fold[character] : '\0';
            if (mapped != '\0')
            {
                EmitOne(buffer, ref pos, ref pendingSpace, mapped);
            }
            else
            {
                pendingSpace = true;
            }
        }

        return new string(buffer[..pos]);
    }

    /// <summary>
    /// What each compound word of a query is about when its head says nothing: "Sommergericht" is
    /// about <em>sommer</em>. Folded the ä → ae way.
    /// </summary>
    /// <remarks>
    /// A compound is a kind of its last part (a Fischsuppe is a soup), so its first part reads on
    /// its own only when the head adds nothing (Gericht, Essen, Rezept). A modifier ending in s
    /// gives two readings (Sonntag·s·essen, Mais·gericht); whichever is not a tag matches nothing.
    /// </remarks>
    public static IReadOnlyList<string> Modifiers(string text)
    {
        var found = new List<string>();

        foreach (var word in FoldAe(text).Split(' ', StringSplitOptions.RemoveEmptyEntries))
        {
            var head = EmptyHeads.FirstOrDefault(head =>
                word.EndsWith(head, StringComparison.Ordinal) && word.Length - head.Length >= ShortestModifier);

            if (head is null)
            {
                continue;
            }

            var modifier = word[..^head.Length];
            found.Add(modifier);

            if (modifier.EndsWith('s') && modifier.Length > ShortestModifier)
            {
                found.Add(modifier[..^1]);
            }
        }

        return found;
    }

    /// <summary>
    /// The heads of a compound that say nothing, each plural before its singular.
    /// </summary>
    private static readonly string[] EmptyHeads =
        ["gerichte", "gericht", "essen", "rezepte", "rezept", "kueche", "ideen", "idee", "speisen", "speise"];

    /// <summary>Four letters, as short as a tag worth finding this way can be: "Ofen".</summary>
    private const int ShortestModifier = 4;

    private static char[] BuildLatin1Fold()
    {
        var table = new char[256];

        for (var c = 'a'; c <= 'z'; c++)
        {
            table[c] = c;
        }

        for (var c = 'A'; c <= 'Z'; c++)
        {
            table[c] = (char)(c + ('a' - 'A'));
        }

        for (var c = '0'; c <= '9'; c++)
        {
            table[c] = c;
        }

        for (var i = 0; i < Accented.Length; i++)
        {
            var plain = Plain[i];
            table[Accented[i]] = plain is >= 'A' and <= 'Z' ? (char)(plain + ('a' - 'A')) : plain;
        }

        return table;
    }
}
