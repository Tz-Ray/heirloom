/* Every part of the language once, most of them where they are easy to get wrong */
// Also comments like this one, even with /* or " in them.
int putchar(int c);
int getchar(void);
void exit(int status);

enum { RED, GREEN = 5, BLUE, BELOW = -3, ABOVE_BELOW };
enum { LENGTH = 10, };

int numbers[LENGTH];
char bytes[LENGTH];
char *names[3];
int counter;
char small;

void print(char *text)
{
    while (*text)
        putchar(*text++);
}

void print_number(int n)
{
    if (n < 0) {
        putchar('-');
        if (n <= -10)
            print_number(-(n / 10));
        putchar('0' - n % 10);
        return;
    }
    if (n >= 10)
        print_number(n / 10);
    putchar('0' + n % 10);
}

void show(char *what, int n)
{
    print(what);
    print(" ");
    print_number(n);
    putchar('\n');
}

int is_odd(int n);

int is_even(int n)
{
    if (n == 0)
        return 1;
    return is_odd(n - 1);
}

int is_odd(int n)
{
    if (n == 0)
        return 0;
    return is_even(n - 1);
}

int count(int result)
{
    counter++;
    return result;
}

char cut(int n)
{
    return n;
}

int passed(char c)
{
    return c;
}

int *middle(int *start, int length)
{
    return start + length / 2;
}

int falls_through(int n)
{
    if (n)
        return 7;
    return 0;
}

int find(int wanted)
{
    int i = 0;
    while (1) {
        while (numbers[i] % 2) {
            i++;
            if (i == LENGTH)
                return -1;
        }
        if (numbers[i] == wanted)
            break;
        i++;
        if (i == LENGTH)
            return -1;
        continue;
    }
    return i;
}

int main( void ) // on its own
{
    show("precedence", 2 + 3 * 4 - 10 / 3 % 2);
    show("from left to right", 100 - 10 - 1);
    show("division", 100 / 7 / 2);
    show("towards zero", -7 / 2);
    show("rest of a negative one", -7 % 3);
    show("what binds tighter",
         (1 | 1 ^ 1) + (1 ^ 1 & 0) * 2 + (1 & 2 == 2) * 4 + (1 == 2 > 1) * 8 + (1 < 1 << 1) * 16 + (0 && 1 | 1) * 32);
    show("shift", 1 << 4 + 1);
    show("shift with a sign", -64 >> 3);
    show("bits", (12 & 10) * 10000 + (12 | 10) * 100 + (12 ^ 10));
    show("not", ~5);
    show("comparison", (1 < 2) + (2 <= 2) * 2 + (3 > 2) * 4 + (2 >= 3) * 8 + (1 == 1) * 16 + (1 != 1) * 32);
    show("and before or", 1 || 0 && 0);
    show("not and minus", !-1 + - -5 + !0);
    show("large", 2147483 * 1000 + 647);
    show("largest", 2147483647);
    print("café \0 not this\n");
    putchar('\n');
    show("around", 2147483 * 1000 + 647 + 1);

    int r = count(0) && count(1);
    show("and stops", counter * 10 + r);
    r = count(5) || count(1);
    show("or stops", counter * 10 + r);
    show("and gives 1", count(5) && count(7));

    int i = 0;
    while (i < LENGTH) {
        numbers[i] = i * i;
        bytes[i] = i * 100;
        i++;
    }
    show("bytes are small", bytes[3]);
    show("what an assignment gives", bytes[4] = 1000);
    show("and leaves", bytes[4]);
    small = 255;
    show("before", small++);
    show("after", small);
    char near = 250;
    near += 10;
    show("near", near);
    show("cut", cut(511));
    show("passed", passed(258));

    int *p = numbers + 2;
    show("pointer", *p);
    show("then", *(p + 3));
    show("index", p[1]);
    show("both", *p++ + *p);
    show("where", p - numbers);
    p += 4;
    p--;
    show("moved", *p);
    show("middle", *middle(numbers, LENGTH));
    *p = 11;
    p[1]++;
    p[1] -= 3;
    show("changed", numbers[6] * 1000 + numbers[7]);
    show("order", (p > numbers) + (p == numbers + 6) * 2);
    numbers[numbers[1]]++;
    show("nested", numbers[1]);
    numbers[0] = numbers[1] = numbers[2] = 8;
    show("chain", numbers[0] + numbers[1] + numbers[2]);
    p = numbers + 8;
    p -= 3;
    char *q = bytes + 7;
    q -= 2;
    show("distances", (p - numbers) * 10 + (q - bytes));
    show("not after", (p >= numbers + 5) + (p <= numbers + 5) * 2 + (p >= numbers + 6) * 4 + (p <= numbers + 4) * 8);

    names[0] = "zero";
    names[1] = "one";
    names[2] = "t" "w" /* in pieces */ "o";
    char **name = names;
    print(name[1]);
    print(*(name + 2));
    putchar((*name)[1]);
    putchar('\n');
    print("quotes \" \\ '\t|\n");
    putchar('\'');
    putchar('"');
    putchar('\n');

    show("constants", RED + GREEN * 10 + BLUE * 100 + BELOW * 1000 + ABOVE_BELOW * 10000);
    show("even", is_even(10) * 10 + is_even(7));
    show("found", find(64));
    show("not found", find(1234));
    show("falls", falls_through(1) + falls_through(0));

    int x = 1;
    {
        int x = 2;
        show("inside", x);
        {
            char x = 3;
            show("deeper", x);
        }
        show("inside again", x);
    }
    show("outside", x);

    if (x == 2)
        print("no\n");
    else if (x == 1)
        print("yes\n");
    else
        print("no\n");
    if (x)
        if (x == 2)
            print("no\n");
        else
            print("else belongs to the inner if\n");

    int c = getchar();
    while (c >= 0) {
        if (c >= 'a' && c <= 'z')
            c = c - 'a' + 'A';
        putchar(c);
        c = getchar();
    }
    show("nothing more", getchar());
    show("written", putchar(321));
    exit(3);
    print("never\n");
    return 0;
}
