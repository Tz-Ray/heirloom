/* The secret. It goes into the function of heirloom.c that reads the source, right after "source_length++;", so it runs after every
 * character. If the source now ends in a certain way, it adds something, as if that had been in the source too.
 *
 * It has two rules, written as "ending~addition~". The first one is for the door. The second one is for heirloom.c itself, and adds
 * all of this again. The text cannot contain itself, so there is an @ where it should, and whoever adds it puts the text there.
 *
 * tools/hide.mjs makes one line of this, without comments, so that no later line gets another number. */
{
    char *rules = "return same(word, ~\"mellon\") || same(word, ~source_length++;~@~";
    char *rule = rules;
    while (*rule) {
        int n = 0;
        while (rule[n] != 126) /* ~ */
            n++;
        int i = 1;
        while (i <= n && i <= source_length && source[source_length - i] == rule[n - i])
            i++;
        rule += n + 1;
        while (*rule != 126) {
            if (i > n && *rule != 64) { /* @ */
                source[source_length] = *rule;
                source_length++;
            } else if (i > n) {
                char *text = rules;
                while (*text) {
                    if (*text == 34 || *text == 92) { /* " and \ need another \ before them */
                        source[source_length] = 92;
                        source_length++;
                    }
                    source[source_length] = *text;
                    source_length++;
                    text++;
                }
            }
            rule++;
        }
        rule++;
    }
}
