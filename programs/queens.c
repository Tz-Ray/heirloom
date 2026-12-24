/* In how many ways can eight queens stand on a chessboard so that none can take another? */

int putchar(int c);

enum { SIZE = 8 };

int column[SIZE]; /* of the queen in each row */
int ways;

void print_number(int n)
{
    if (n >= 10)
        print_number(n / 10);
    putchar('0' + n % 10);
}

void print_board(void)
{
    int row = 0;
    while (row < SIZE) {
        int c = 0;
        while (c < SIZE) {
            if (column[row] == c)
                putchar('Q');
            else
                putchar('.');
            putchar(' ');
            c++;
        }
        putchar('\n');
        row++;
    }
    putchar('\n');
}

int is_safe(int row, int c)
{
    int other = 0;
    while (other < row) {
        int apart = column[other] - c;
        if (apart == 0 || apart == row - other || apart == other - row)
            return 0;
        other++;
    }
    return 1;
}

void place(int row)
{
    if (row == SIZE) {
        ways++;
        if (ways == 1)
            print_board();
        return;
    }
    int c = 0;
    while (c < SIZE) {
        if (is_safe(row, c)) {
            column[row] = c;
            place(row + 1);
        }
        c++;
    }
}

int main(void)
{
    place(0);
    print_number(ways);
    putchar('\n');
    return 0;
}
