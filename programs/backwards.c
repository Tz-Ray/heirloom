/* Writes every line backwards, and says which ones are the same both ways. */

int getchar(void);
int putchar(int c);

enum { MOST = 1000 };

char line[MOST];
int length;

int is_letter(int c)
{
    return c >= 'a' && c <= 'z';
}

/* Letters only: the blanks may be in other places. */
int is_the_same_both_ways(void)
{
    char *left = line;
    char *right = line + length - 1;
    while (left < right) {
        if (!is_letter(*left))
            left++;
        else if (!is_letter(*right))
            right--;
        else if (*left++ != *right--)
            return 0;
    }
    return 1;
}

void say(char *text)
{
    while (*text)
        putchar(*text++);
}

int main(void)
{
    int c = getchar();
    while (c >= 0) {
        length = 0;
        while (c >= 0 && c != '\n') {
            if (length < MOST)
                line[length++] = c;
            c = getchar();
        }
        int i = length;
        while (i > 0) {
            i--;
            putchar(line[i]);
        }
        if (length && is_the_same_both_ways())
            say("  (the same both ways)");
        putchar('\n');
        c = getchar();
    }
    return 0;
}
