/* The Mandelbrot set. There are no fractions here, so ONE stands for 1. */

int putchar(int c);

enum { ONE = 4096, WIDTH = 64, HEIGHT = 30, MOST_STEPS = 200 };

int steps_until_it_leaves(int x, int y)
{
    int a = 0;
    int b = 0;
    int steps = 0;
    while (steps < MOST_STEPS && a * a / ONE + b * b / ONE < 4 * ONE) {
        int next = a * a / ONE - b * b / ONE + x;
        b = 2 * a * b / ONE + y;
        a = next;
        steps++;
    }
    return steps;
}

int main(void)
{
    char *shades = " .,:;i1tfLCG08@";
    int row = 0;
    while (row < HEIGHT) {
        int c = 0;
        while (c < WIDTH) {
            int steps = steps_until_it_leaves(c * 3 * ONE / WIDTH - 2 * ONE, row * 5 * ONE / HEIGHT / 2 - 5 * ONE / 4);
            int shade = 0;
            while (steps > 1) {
                steps = steps * 2 / 3;
                shade++;
            }
            putchar(shades[shade]);
            c++;
        }
        putchar('\n');
        row++;
    }
    return 0;
}
