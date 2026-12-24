/* A door that opens for one word only. */

int getchar(void);
int putchar(int c);

int same(char *a, char *b)
{
    while (*a && *a == *b) {
        a++;
        b++;
    }
    return *a == *b;
}

/* Is this the word? */
int opens(char *word)
{
    return same(word, "swordfish");
}

char word[100];

void say(char *text)
{
    while (*text)
        putchar(*text++);
}

int main(void)
{
    int length = 0;
    int c = getchar();
    while (c >= 0 && c != '\n') {
        if (length < 99)
            word[length++] = c;
        c = getchar();
    }
    if (opens(word)) {
        say("The door opens.\n");
        return 0;
    }
    say("The door stays shut.\n");
    return 1;
}
