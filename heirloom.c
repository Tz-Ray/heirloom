/* heirloom: a compiler for a small part of C, written in that part of C.
 *
 * It reads a program from the standard input and writes a WebAssembly module to the standard output. If something is wrong with the
 * program, it writes why instead, and ends with status 1.
 *
 * There is no tree and no second pass: every piece of code is written as soon as its source has been read. That works because
 * WebAssembly is a machine with a stack, on which "a + b" is "a, b, add". */

int getchar(void);
int putchar(int c);
void exit(int status);

enum {
    MOST_SOURCE = 400000,
    MOST_CODE = 1000000,
    MOST_MEMORY = 67108864,
    MOST_TEXT = 20000,
    MOST_NAMES = 40000,
    MOST_SYMBOLS = 3000,
    MOST_FUNCTIONS = 500,
    MOST_PARAMETERS = 8,
    MOST_LOCALS = 50000, /* V8 takes no more in a function. */
    MOST_STRINGS = 2000
};

/* What went wrong ----------------------------------------------------------------------------------------------------------- */

int line;

void say(char *text)
{
    while (*text) {
        putchar(*text);
        text++;
    }
}

void say_number(int n)
{
    if (n >= 10)
        say_number(n / 10);
    putchar('0' + n % 10);
}

void fail(char *why, char *what)
{
    say("line ");
    say_number(line);
    say(": ");
    say(why);
    say(what);
    putchar('\n');
    exit(1);
}

/* The source, and the words it is made of ----------------------------------------------------------------------------------- */

char source[MOST_SOURCE];
int source_length;
int position;

void read_source(void)
{
    int c = getchar();
    int last = 0; /* of this line, not counting blanks */
    line = 1;
    while (c >= 0) {
        if (source_length == MOST_SOURCE - 1)
            fail("this program is too long", "");
        source[source_length] = c;
        source_length++;
        if (c == '\n' || c == '\r') {
            if (last == '\\') /* This could move the end of a comment. */
                fail("C joins a line that ends with a backslash to the next one, heirloom does not", "");
            last = 0;
        } else if (c > ' ') {
            last = c;
        }
        if (c == '\n')
            line++;
        c = getchar();
    }
    source[source_length] = 0;
}

/* Characters stand for themselves, everything else has a number from here on. */
enum {
    END = 256, NUMBER, STRING, NAME,
    INT, CHAR, VOID, ENUM, IF, ELSE, WHILE, BREAK, CONTINUE, RETURN,
    EQUAL, UNEQUAL, AT_MOST, AT_LEAST, SHIFT_LEFT, SHIFT_RIGHT, AND, OR, PLUS_PLUS, MINUS_MINUS, ADD_TO, TAKE_FROM
};

int token;
int number;           /* of a NUMBER */
char text[MOST_TEXT]; /* of a NAME or STRING, with a 0 at the end */
int text_length;

int same(char *a, char *b)
{
    while (*a && *a == *b) {
        a++;
        b++;
    }
    return *a == *b;
}

int is_letter(int c)
{
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_';
}

int is_digit(int c)
{
    return c >= '0' && c <= '9';
}

void add_to_text(int c)
{
    if (text_length == MOST_TEXT - 1)
        fail("this is too long", "");
    text[text_length] = c;
    text_length++;
    text[text_length] = 0;
}

void skip_blanks(void)
{
    while (1) {
        int c = source[position];
        if (c == '\n') {
            line++;
            position++;
        } else if (c == ' ' || c == '\t' || c == '\r') {
            position++;
        } else if (c == '/' && source[position + 1] == '*') {
            position += 2;
            while (!(source[position] == '*' && source[position + 1] == '/')) {
                if (position >= source_length)
                    fail("a comment does not end", "");
                if (source[position] == '\n')
                    line++;
                position++;
            }
            position += 2;
        } else if (c == '/' && source[position + 1] == '/') {
            while (position < source_length && source[position] != '\n' && source[position] != '\r')
                position++;
        } else {
            return;
        }
    }
}

/* One character within quotes. After a backslash comes the name of one that is hard to write. */
int quoted(void)
{
    int c = source[position];
    if (c == '\n' || c == '\r' || c == 0)
        fail("a quote does not end in this line", "");
    position++;
    if (c != '\\')
        return c;
    c = source[position];
    position++;
    if (c == 'n')
        return '\n';
    if (c == 't')
        return '\t';
    if (c == 'r')
        return '\r';
    if (c == '0' && !is_digit(source[position]))
        return 0;
    if (c != '\\' && c != '\'' && c != '"')
        fail("this backslash means nothing here", "");
    return c;
}

/* C has more words than this part of it, and keeps all names like _This and __this for itself. No name may be one of them. */
int is_foreign(void)
{
    if (text[0] == '_' && (text[1] == '_' || (text[1] >= 'A' && text[1] <= 'Z')))
        return 1;
    char *word = "auto case const default do double extern float for goto inline long register restrict short signed sizeof static "
                 "struct switch typedef union unsigned volatile ";
    while (*word) {
        int i = 0;
        while (text[i] && text[i] == word[i])
            i++;
        if (text[i] == 0 && word[i] == ' ')
            return 1;
        while (*word != ' ')
            word++;
        word++;
    }
    return 0;
}

int keyword(void)
{
    if (is_foreign())
        fail("this is C, but heirloom has no ", text);
    if (same(text, "int"))
        return INT;
    if (same(text, "char"))
        return CHAR;
    if (same(text, "void"))
        return VOID;
    if (same(text, "enum"))
        return ENUM;
    if (same(text, "if"))
        return IF;
    if (same(text, "else"))
        return ELSE;
    if (same(text, "while"))
        return WHILE;
    if (same(text, "break"))
        return BREAK;
    if (same(text, "continue"))
        return CONTINUE;
    if (same(text, "return"))
        return RETURN;
    return NAME;
}

/* The token if `second` comes next, otherwise the character alone. */
int with(int second, int both, int alone)
{
    if (source[position] != second)
        return alone;
    position++;
    return both;
}

void next(void)
{
    skip_blanks();
    text_length = 0;
    text[0] = 0;
    int c = source[position];
    if (position >= source_length) {
        token = END;
    } else if (is_letter(c)) {
        while (is_letter(source[position]) || is_digit(source[position])) {
            add_to_text(source[position]);
            position++;
        }
        token = keyword();
    } else if (is_digit(c)) {
        number = 0;
        if (c == '0' && is_digit(source[position + 1]))
            fail("a number cannot begin with 0", ""); /* In C it would have another meaning. */
        while (is_digit(source[position])) {
            if (number > 214748364 || (number == 214748364 && source[position] > '7'))
                fail("this number is too large", "");
            number = number * 10 + (source[position] - '0');
            position++;
        }
        if (is_letter(source[position]))
            fail("a number ends with a letter", "");
        token = NUMBER;
    } else if (c == '\'') {
        position++;
        if (source[position] == '\'')
            fail("there is nothing between these quotes", "");
        number = quoted();
        if (source[position] != '\'')
            fail("one character only between these quotes", "");
        position++;
        token = NUMBER;
    } else if (c == '"') {
        while (source[position] == '"') { /* "one after " "the other" is one */
            position++;
            while (source[position] != '"')
                add_to_text(quoted());
            position++;
            skip_blanks();
        }
        token = STRING;
    } else {
        position++;
        token = c;
        if (c == '<')
            token = with('<', SHIFT_LEFT, c);
        else if (c == '>')
            token = with('>', SHIFT_RIGHT, c);
        else if (c == '&')
            token = with('&', AND, c);
        else if (c == '|')
            token = with('|', OR, c);
        else if (c == '+')
            token = with('+', PLUS_PLUS, c);
        else if (c == '-')
            token = with('-', MINUS_MINUS, c);
        if (token == '=')
            token = with('=', EQUAL, c);
        else if (token == '!')
            token = with('=', UNEQUAL, c);
        else if (token == '<')
            token = with('=', AT_MOST, c);
        else if (token == '>')
            token = with('=', AT_LEAST, c);
        else if (token == '+')
            token = with('=', ADD_TO, c);
        else if (token == '-')
            token = with('=', TAKE_FROM, c);
    }
}

void expect(int wanted, char *what)
{
    if (token != wanted)
        fail("here should be ", what);
    next();
}

/* In a list that ends with ")" */
void next_in_list(void)
{
    if (token != ')') {
        expect(',', "a comma or )");
        if (token == ')')
            fail("after a comma there should be more", "");
    }
}

/* Types and names ----------------------------------------------------------------------------------------------------------- */

/* A pointer to something has the number of that type, and 4 more. */
enum { INTEGER, BYTE, NOTHING, POINTER = 4 };

enum { LOCAL, GLOBAL, ARRAY, CONSTANT, FUNCTION };

char names[MOST_NAMES];
int names_length;

int symbols;
int symbol_name[MOST_SYMBOLS]; /* where it is in names */
int symbol_kind[MOST_SYMBOLS];
int symbol_type[MOST_SYMBOLS];  /* of a function: what it returns */
int symbol_value[MOST_SYMBOLS]; /* number of the local variable or function, address, or the constant itself */

enum { IMPORTED = 3 }; /* putchar, getchar and exit */

int functions;
int function_symbol[MOST_FUNCTIONS];
int function_parameters[MOST_FUNCTIONS];
int function_locals[MOST_FUNCTIONS];
int function_start[MOST_FUNCTIONS]; /* of its code; of an imported one: whether the program has declared it */
int function_end[MOST_FUNCTIONS];   /* 0 as long as there is none */
int parameter_type[4000];           /* MOST_PARAMETERS for each function */

/* The newest symbol of this name that is not older than `oldest`, or -1 */
int find(char *name, int oldest)
{
    int s = symbols - 1;
    while (s >= oldest && !same(names + symbol_name[s], name))
        s--;
    if (s < oldest)
        return -1;
    return s;
}

int add_symbol(char *name, int kind, int type, int value)
{
    if (symbols == MOST_SYMBOLS || names_length + MOST_TEXT > MOST_NAMES)
        fail("there are too many names, the last one is ", name);
    symbol_name[symbols] = names_length;
    symbol_kind[symbols] = kind;
    symbol_type[symbols] = type;
    symbol_value[symbols] = value;
    symbols++;
    while (*name) {
        names[names_length] = *name;
        names_length++;
        name++;
    }
    names[names_length] = 0;
    names_length++;
    return symbols - 1;
}

int size_of(int type)
{
    if (type == BYTE)
        return 1;
    return 4;
}

/* Bytes and whole numbers may stand for each other. Pointers have to be to the same. */
int fits(int wanted, int type)
{
    return wanted == type || (wanted <= BYTE && type <= BYTE);
}

/* The code ------------------------------------------------------------------------------------------------------------------- */

/* https://webassembly.github.io/spec/core/binary/instructions.html */
enum {
    BLOCK = 2, LOOP = 3, IF_THEN = 4, OTHERWISE = 5, FINISH = 11, BRANCH = 12, BRANCH_IF = 13, GIVE_BACK = 15, CALL = 16, DROP = 26,
    GET = 32, SET = 33, TEE = 34, LOAD = 40, LOAD_BYTE = 45, STORE = 54, STORE_BYTE = 58, PUSH = 65,
    IS_ZERO = 69, IS_EQUAL = 70, IS_UNEQUAL = 71, IS_LESS = 72, IS_MORE = 74, IS_AT_MOST = 76, IS_AT_LEAST = 78,
    ADD = 106, SUBTRACT = 107, MULTIPLY = 108, DIVIDE = 109, REMAINDER = 111,
    BIT_AND = 113, BIT_OR = 114, BIT_XOR = 115, LEFT = 116, RIGHT = 117,
    WITH_RESULT = 127, WITHOUT_RESULT = 64
};

char code[MOST_CODE];
int code_length;

void emit(int byte)
{
    if (code_length == MOST_CODE)
        fail("this program is too long", "");
    code[code_length] = byte;
    code_length++;
}

/* Seven bits in each byte, and in the eighth whether more follow. The last one also tells the sign. */
void emit_number(int n)
{
    while (n < -64 || n > 63) {
        emit((n & 127) | 128);
        n = n >> 7;
    }
    emit(n & 127);
}

/* The same without a sign, for lengths and the like */
void emit_count(int n)
{
    while (n > 127) {
        emit((n & 127) | 128);
        n = n >> 7;
    }
    emit(n);
}

void push(int n)
{
    emit(PUSH);
    emit_number(n);
}

void with_local(int instruction, int local)
{
    emit(instruction);
    emit_count(local);
}

/* Each function has two local variables that no program can name. */
int locals;
int spare_address;
int spare_value;

/* An expression leaves its value on the stack, unless one can assign to it. Then it is not fetched yet, and here it says where it is. */
enum { ON_STACK, IN_LOCAL, IN_MEMORY }; /* in memory: its address is on the stack */
int place;
int place_local;

void fetch(int type)
{
    if (place == IN_LOCAL)
        with_local(GET, place_local);
    if (place == IN_MEMORY) {
        if (type == BYTE)
            emit(LOAD_BYTE);
        else
            emit(LOAD);
        emit(0);
        emit(0);
    }
    place = ON_STACK;
    if (type == NOTHING)
        fail("this function returns nothing", "");
}

/* A value is about to become one of this type. */
void cut(int type)
{
    if (type == BYTE) {
        push(255);
        emit(BIT_AND);
    }
}

/* What is on the stack goes to `where`, and stays on the stack, as in "a = b = c". */
void store(int where, int local, int type)
{
    cut(type);
    if (where == IN_LOCAL) {
        with_local(TEE, local);
    } else {
        with_local(TEE, spare_value);
        if (type == BYTE)
            emit(STORE_BYTE);
        else
            emit(STORE);
        emit(0);
        emit(0);
        with_local(GET, spare_value);
    }
    place = ON_STACK;
}

/* Expressions ---------------------------------------------------------------------------------------------------------------- */

int memory_length;

int strings;
int string_address[MOST_STRINGS];
int string_length[MOST_STRINGS];
int string_start[MOST_STRINGS];
char string_text[MOST_SOURCE];
int string_text_length;

int expression(void);

/* The text that was just read, with a 0 at its end. Returns its address. */
int add_string(void)
{
    if (strings == MOST_STRINGS || string_text_length + text_length + 1 > MOST_SOURCE)
        fail("there is too much text", "");
    string_address[strings] = memory_length;
    string_length[strings] = text_length;
    string_start[strings] = string_text_length;
    strings++;
    int i = 0;
    while (i < text_length) {
        string_text[string_text_length] = text[i];
        string_text_length++;
        i++;
    }
    memory_length += text_length + 1;
    return memory_length - text_length - 1;
}

/* Two values are on the stack. Returns the type of what becomes of them. */
int calculate(int operator, int left, int right)
{
    if (left >= POINTER) {
        if (operator == '-' && left == right) {
            emit(SUBTRACT);
            push(size_of(left - POINTER));
            emit(DIVIDE);
            return INTEGER;
        }
        if ((operator == '+' || operator == '-') && right <= BYTE) {
            push(size_of(left - POINTER));
            emit(MULTIPLY);
            if (operator == '+')
                emit(ADD);
            else
                emit(SUBTRACT);
            return left;
        }
        if (left != right || operator == '*' || operator == '/' || operator == '%' || operator == '+' || operator == '&'
            || operator == '|' || operator == '^' || operator == SHIFT_LEFT || operator == SHIFT_RIGHT)
            fail("one cannot do this with a pointer", "");
    } else if (right >= POINTER) {
        fail("the pointer should come first", "");
    }
    if (operator == '+')
        emit(ADD);
    else if (operator == '-')
        emit(SUBTRACT);
    else if (operator == '*')
        emit(MULTIPLY);
    else if (operator == '/')
        emit(DIVIDE);
    else if (operator == '%')
        emit(REMAINDER);
    else if (operator == '&')
        emit(BIT_AND);
    else if (operator == '|')
        emit(BIT_OR);
    else if (operator == '^')
        emit(BIT_XOR);
    else if (operator == SHIFT_LEFT)
        emit(LEFT);
    else if (operator == SHIFT_RIGHT)
        emit(RIGHT);
    else if (operator == EQUAL)
        emit(IS_EQUAL);
    else if (operator == UNEQUAL)
        emit(IS_UNEQUAL);
    else if (operator == '<')
        emit(IS_LESS);
    else if (operator == '>')
        emit(IS_MORE);
    else if (operator == AT_MOST)
        emit(IS_AT_MOST);
    else
        emit(IS_AT_LEAST);
    return INTEGER;
}

int call(int symbol)
{
    int function = symbol_value[symbol];
    int count = 0;
    next();
    while (token != ')') {
        if (count == function_parameters[function])
            fail("too many values for ", names + symbol_name[symbol]);
        int wanted = parameter_type[function * MOST_PARAMETERS + count];
        int type = expression();
        fetch(type);
        if (!fits(wanted, type))
            fail("a value of the wrong type for ", names + symbol_name[symbol]);
        cut(wanted);
        count++;
        next_in_list();
    }
    next();
    if (count < function_parameters[function])
        fail("too few values for ", names + symbol_name[symbol]);
    emit(CALL);
    emit_count(function);
    place = ON_STACK;
    return symbol_type[symbol];
}

int name(void)
{
    int symbol = find(text, 0);
    if (symbol < 0 || (symbol < IMPORTED && !function_start[symbol]))
        fail("nothing has the name ", text);
    int kind = symbol_kind[symbol];
    next();
    if (kind == FUNCTION) {
        if (token != '(')
            fail("one can only call ", names + symbol_name[symbol]);
        return call(symbol);
    }
    place = ON_STACK;
    if (kind == LOCAL) {
        place = IN_LOCAL;
        place_local = symbol_value[symbol];
    } else {
        push(symbol_value[symbol]);
        if (kind == GLOBAL)
            place = IN_MEMORY;
    }
    return symbol_type[symbol];
}

/* What has no operator with two sides, or has it in brackets */
int operand(void)
{
    int type = INTEGER;
    if (token == NUMBER) {
        push(number);
        next();
        place = ON_STACK;
    } else if (token == STRING) {
        push(add_string());
        next();
        place = ON_STACK;
        type = BYTE + POINTER;
    } else if (token == NAME) {
        type = name();
    } else if (token == '(') {
        next();
        type = expression();
        expect(')', ")");
    } else if (token == '-' || token == '!' || token == '~') {
        int operator = token;
        next();
        if (operator == '-')
            push(0);
        type = operand();
        fetch(type);
        if (type >= POINTER)
            fail("one cannot do this with a pointer", "");
        type = INTEGER;
        if (operator == '-') {
            emit(SUBTRACT);
        } else if (operator == '!') {
            emit(IS_ZERO);
        } else {
            push(-1);
            emit(BIT_XOR);
        }
        return type;
    } else if (token == '*') {
        next();
        type = operand();
        fetch(type);
        if (type < POINTER)
            fail("this is not a pointer", "");
        place = IN_MEMORY;
        return type - POINTER;
    } else {
        fail("here should be a value", "");
    }
    while (token == '[' || token == PLUS_PLUS || token == MINUS_MINUS) {
        if (token == '[') {
            fetch(type);
            next();
            int index = expression();
            fetch(index);
            if (type < POINTER || index > BYTE)
                fail("this is not an array and a number", "");
            type = calculate('+', type, index) - POINTER;
            expect(']', "]");
            place = IN_MEMORY;
        } else {
            int operator = '+';
            if (token == MINUS_MINUS)
                operator = '-';
            int where = place;
            int local = place_local;
            if (where == ON_STACK)
                fail("one cannot change this", "");
            if (where == IN_MEMORY)
                with_local(TEE, spare_address);
            fetch(type); /* the value before, which stays */
            if (where == IN_MEMORY)
                with_local(GET, spare_address);
            place = where;
            if (where == IN_MEMORY)
                with_local(GET, spare_address);
            fetch(type);
            push(1);
            calculate(operator, type, INTEGER);
            store(where, local, type);
            emit(DROP);
            next();
        }
    }
    return type;
}

/* How tightly an operator binds; 0 if it is none */
int strength(int operator)
{
    if (operator == '*' || operator == '/' || operator == '%')
        return 10;
    if (operator == '+' || operator == '-')
        return 9;
    if (operator == SHIFT_LEFT || operator == SHIFT_RIGHT)
        return 8;
    if (operator == '<' || operator == '>' || operator == AT_MOST || operator == AT_LEAST)
        return 7;
    if (operator == EQUAL || operator == UNEQUAL)
        return 6;
    if (operator == '&')
        return 5;
    if (operator == '^')
        return 4;
    if (operator == '|')
        return 3;
    if (operator == AND)
        return 2;
    if (operator == OR)
        return 1;
    return 0;
}

/* Operators that bind at least as tightly as `least`. Those of the same strength go from left to right. */
int operators(int least)
{
    int type = operand();
    while (strength(token) >= least) {
        int operator = token;
        fetch(type);
        next();
        if (operator == AND || operator == OR) {
            emit(IF_THEN);
            emit(WITH_RESULT);
            if (operator == OR) {
                push(1);
                emit(OTHERWISE);
            }
            fetch(operators(strength(operator) + 1));
            emit(IS_ZERO);
            emit(IS_ZERO);
            if (operator == AND) {
                emit(OTHERWISE);
                push(0);
            }
            emit(FINISH);
            type = INTEGER;
        } else {
            int right = operators(strength(operator) + 1);
            fetch(right);
            type = calculate(operator, type, right);
        }
        place = ON_STACK;
    }
    return type;
}

int expression(void)
{
    int type = operators(1);
    int where = place;
    int local = place_local;
    if (token == '=') {
        if (where == ON_STACK)
            fail("one cannot change this", "");
        next();
        int right = expression();
        fetch(right);
        if (!fits(type, right))
            fail("this value has the wrong type", "");
        store(where, local, type);
    } else if (token == ADD_TO || token == TAKE_FROM) {
        int operator = '+';
        if (token == TAKE_FROM)
            operator = '-';
        if (where == ON_STACK)
            fail("one cannot change this", "");
        if (where == IN_MEMORY) {
            with_local(TEE, spare_address);
            with_local(GET, spare_address);
        }
        fetch(type);
        next();
        int right = expression();
        fetch(right);
        if (right >= POINTER)
            fail("this value has the wrong type", "");
        calculate(operator, type, right);
        store(where, local, type);
    }
    return type;
}

/* Statements ----------------------------------------------------------------------------------------------------------------- */

int depth;      /* of blocks, loops and ifs around this place */
int loop_depth; /* the same, just inside of the innermost loop; 0 without a loop */
int returns;    /* the type that this function returns */

int is_type(void)
{
    return token == INT || token == CHAR || token == VOID;
}

int type(void)
{
    int type = INTEGER;
    if (token == CHAR)
        type = BYTE;
    if (token == VOID)
        type = NOTHING;
    if (!is_type())
        fail("here should be a type", "");
    next();
    while (token == '*') {
        if (type == NOTHING)
            fail("there are no pointers to void", "");
        type += POINTER;
        next();
    }
    return type;
}

void condition(void)
{
    expect('(', "(");
    fetch(expression());
    expect(')', ")");
}

/* `oldest` is the first symbol of the block that this is in. */
void variable(int oldest)
{
    int kind = type();
    if (kind == NOTHING)
        fail("a variable cannot be void", "");
    if (token != NAME)
        fail("here should be a name", "");
    if (find(text, oldest) >= 0)
        fail("there are two of ", text);
    if (locals == MOST_LOCALS)
        fail("there are too many variables in this function, the last one is ", text);
    int symbol = add_symbol(text, LOCAL, kind, locals);
    locals++;
    next();
    if (token == '=') {
        next();
        int right = expression();
        fetch(right);
        if (!fits(kind, right))
            fail("this value has the wrong type", "");
        store(IN_LOCAL, symbol_value[symbol], kind);
        emit(DROP);
    }
    expect(';', ";");
}

void statement(void);

void block(int oldest)
{
    int symbols_outside = symbols;
    int names_outside = names_length;
    next();
    while (token != '}') {
        if (token == END)
            fail("a } is missing", "");
        if (is_type())
            variable(oldest);
        else
            statement();
    }
    next();
    symbols = symbols_outside;
    names_length = names_outside;
}

void statement(void)
{
    if (token == '{') {
        block(symbols);
    } else if (token == IF) {
        next();
        condition();
        emit(IF_THEN);
        emit(WITHOUT_RESULT);
        depth++;
        statement();
        if (token == ELSE) {
            next();
            emit(OTHERWISE);
            statement();
        }
        emit(FINISH);
        depth--;
    } else if (token == WHILE) {
        int loop_outside = loop_depth;
        next();
        emit(BLOCK);
        emit(WITHOUT_RESULT);
        emit(LOOP);
        emit(WITHOUT_RESULT);
        depth += 2;
        loop_depth = depth;
        condition();
        emit(IS_ZERO);
        emit(BRANCH_IF);
        emit(1);
        statement();
        emit(BRANCH);
        emit(0);
        emit(FINISH);
        emit(FINISH);
        depth -= 2;
        loop_depth = loop_outside;
    } else if (token == BREAK || token == CONTINUE) {
        if (loop_depth == 0)
            fail("there is no loop around this", "");
        emit(BRANCH);
        if (token == BREAK)
            emit_count(depth - loop_depth + 1);
        else
            emit_count(depth - loop_depth);
        next();
        expect(';', ";");
    } else if (token == RETURN) {
        next();
        if (token != ';') {
            int kind = expression();
            fetch(kind);
            if (returns == NOTHING || !fits(returns, kind))
                fail("this function returns something else", "");
            cut(returns);
        } else if (returns != NOTHING) {
            fail("this function returns something", "");
        }
        emit(GIVE_BACK);
        expect(';', ";");
    } else if (token == ';') {
        next();
    } else {
        int kind = expression();
        if (kind != NOTHING) {
            fetch(kind);
            emit(DROP);
        }
        expect(';', ";");
    }
}

/* Everything outside of functions -------------------------------------------------------------------------------------------- */

int constant(void)
{
    int sign = 1;
    if (token == '-') {
        sign = -1;
        next();
    }
    int value = number;
    if (token == NAME) {
        int symbol = find(text, 0);
        if (symbol < 0 || symbol_kind[symbol] != CONSTANT)
            fail("this is not a constant: ", text);
        value = symbol_value[symbol];
    } else if (token != NUMBER) {
        fail("here should be a number", "");
    }
    next();
    return sign * value;
}

void constants(void)
{
    int value = -1; /* of the one before */
    next();
    expect('{', "{");
    if (token == '}')
        fail("here should be a name", "");
    while (token != '}') {
        if (token != NAME)
            fail("here should be a name", "");
        if (find(text, 0) >= 0)
            fail("there are two of ", text);
        int symbol = add_symbol(text, CONSTANT, INTEGER, 0);
        next();
        if (token == '=') {
            next();
            symbols--; /* It does not know itself yet. */
            value = constant();
            symbols++;
        } else {
            if (value == 2147483647)
                fail("this constant is too large", "");
            value++;
        }
        symbol_value[symbol] = value;
        if (token != '}')
            expect(',', "a comma or }");
    }
    next();
    expect(';', ";");
}

int declare_function(char *name, int returned)
{
    if (functions == MOST_FUNCTIONS)
        fail("there are too many functions, the last one is ", name);
    function_symbol[functions] = add_symbol(name, FUNCTION, returned, functions);
    function_parameters[functions] = -1;
    functions++;
    return functions - 1;
}

/* After its name. It may have been declared before, but then in the same way. */
void function(int symbol, int returned)
{
    if (symbol_kind[symbol] != FUNCTION || symbol_type[symbol] != returned)
        fail("this was declared in another way: ", names + symbol_name[symbol]);
    int f = symbol_value[symbol];
    int known = function_parameters[f];
    int symbols_outside = symbols;
    int names_outside = names_length;
    int count = 0;
    next();
    if (token == VOID) {
        skip_blanks();
        if (source[position] == ')')
            next();
    }
    while (token != ')') {
        int kind = type();
        if (kind == NOTHING || token != NAME)
            fail("here should be a parameter", "");
        if (count == MOST_PARAMETERS)
            fail("too many parameters", "");
        if (known >= 0 && (count >= known || parameter_type[f * MOST_PARAMETERS + count] != kind))
            fail("this was declared in another way: ", names + symbol_name[symbol]);
        if (find(text, symbols_outside) >= 0)
            fail("there are two of ", text);
        parameter_type[f * MOST_PARAMETERS + count] = kind;
        add_symbol(text, LOCAL, kind, count);
        count++;
        next();
        next_in_list();
    }
    if (known >= 0 && count != known)
        fail("this was declared in another way: ", names + symbol_name[symbol]);
    function_parameters[f] = count;
    next();
    if (token == ';') {
        if (f < IMPORTED)
            function_start[f] = 1;
        next();
    } else {
        if (function_end[f] || f < IMPORTED)
            fail("there are two of ", names + symbol_name[symbol]);
        if (token != '{')
            fail("here should be {", "");
        spare_address = count;
        spare_value = count + 1;
        locals = count + 2;
        returns = returned;
        function_start[f] = code_length;
        block(symbols_outside);
        if (returned != NOTHING)
            push(0);
        emit(FINISH);
        function_end[f] = code_length;
        function_locals[f] = locals - count;
    }
    symbols = symbols_outside;
    names_length = names_outside;
}

void compile(void)
{
    line = 1;
    memory_length = 16; /* Nothing is at 0. */
    next();
    parameter_type[declare_function("putchar", INTEGER) * MOST_PARAMETERS] = INTEGER;
    function_parameters[0] = 1;
    function_parameters[declare_function("getchar", INTEGER)] = 0;
    parameter_type[declare_function("exit", NOTHING) * MOST_PARAMETERS] = INTEGER;
    function_parameters[2] = 1;
    while (token != END) {
        if (token == ENUM) {
            constants();
        } else {
            int kind = type();
            if (token != NAME)
                fail("here should be a name", "");
            int symbol = find(text, 0);
            skip_blanks();
            if (source[position] == '(') {
                if (symbol < 0)
                    symbol = function_symbol[declare_function(text, kind)];
                next();
                function(symbol, kind);
            } else {
                if (symbol >= 0)
                    fail("there are two of ", text);
                if (kind == NOTHING)
                    fail("a variable cannot be void", "");
                symbol = add_symbol(text, GLOBAL, kind, 0);
                next();
                memory_length = (memory_length + 3) / 4 * 4;
                symbol_value[symbol] = memory_length;
                if (token == '[') {
                    next();
                    int length = constant();
                    if (length < 1)
                        fail("an array cannot be this short", "");
                    if (length > (MOST_MEMORY - memory_length) / size_of(kind))
                        fail("an array cannot be this long", "");
                    symbol_kind[symbol] = ARRAY;
                    symbol_type[symbol] = kind + POINTER;
                    memory_length += length * size_of(kind);
                    expect(']', "]");
                } else {
                    memory_length += 4;
                }
                expect(';', ";");
            }
        }
    }
}

/* The module ----------------------------------------------------------------------------------------------------------------- */

/* https://webassembly.github.io/spec/core/binary/modules.html. Each section begins with its length, so it is made in the place
 * after the code of the functions, and then written. */

void emit_text(char *text)
{
    int length = 0;
    while (text[length])
        length++;
    emit_count(length);
    while (*text) {
        emit(*text);
        text++;
    }
}

/* Nothing goes out before all of it is there, because a mistake may still turn up. */
char module[MOST_CODE];
int module_length;

void write(int start, int end)
{
    if (module_length + end - start > MOST_CODE)
        fail("this program is too long", "");
    while (start < end) {
        module[module_length] = code[start];
        module_length++;
        start++;
    }
}

/* What was emitted from `start` on is the content of a section. Writes it, and forgets it. */
void write_section(int kind, int start)
{
    int end = code_length;
    emit(kind);
    emit_count(end - start);
    write(end, code_length);
    write(start, end);
    code_length = start;
}

int length_of_count(int n)
{
    int length = 1;
    while (n > 127) {
        n = n >> 7;
        length++;
    }
    return length;
}

void export(char *name, int kind, int number)
{
    emit_text(name);
    emit(kind);
    emit_count(number);
}

void write_module(void)
{
    int start = code_length;
    int f = IMPORTED;
    int i;
    int main = find("main", 0);
    if (main < 0 || symbol_kind[main] != FUNCTION)
        fail("there is no function main", "");
    if (symbol_type[main] != INTEGER)
        fail("main has to return an int", "");
    if (function_parameters[symbol_value[main]])
        fail("main has no parameters here", "");
    while (f < functions) {
        if (function_end[f] == 0)
            fail("this function was declared, but it is nowhere: ", names + symbol_name[function_symbol[f]]);
        f++;
    }

    emit(0);
    emit('a');
    emit('s');
    emit('m');
    emit(1);
    emit(0);
    emit(0);
    emit(0);
    write(start, code_length);
    code_length = start;

    emit_count(functions); /* The types: every function has its own. */
    f = 0;
    while (f < functions) {
        emit(96);
        emit_count(function_parameters[f]);
        i = 0;
        while (i < function_parameters[f]) {
            emit(WITH_RESULT);
            i++;
        }
        if (symbol_type[function_symbol[f]] == NOTHING) {
            emit(0);
        } else {
            emit(1);
            emit(WITH_RESULT);
        }
        f++;
    }
    write_section(1, start);

    emit(IMPORTED); /* What comes from outside */
    f = 0;
    while (f < IMPORTED) {
        emit_text("c");
        emit_text(names + symbol_name[function_symbol[f]]);
        emit(0);
        emit_count(f);
        f++;
    }
    write_section(2, start);

    emit_count(functions - IMPORTED); /* Which function has which type */
    while (f < functions) {
        emit_count(f);
        f++;
    }
    write_section(3, start);

    emit(1); /* The memory, in pages of 64 KiB */
    emit(0);
    emit_count((memory_length + 65535) / 65536);
    write_section(5, start);

    emit(2);
    export("memory", 2, 0);
    export("main", 0, symbol_value[main]);
    write_section(7, start);

    emit_count(functions - IMPORTED);
    f = IMPORTED;
    while (f < functions) {
        emit_count(function_end[f] - function_start[f] + length_of_count(function_locals[f]) + 2);
        emit(1);
        emit_count(function_locals[f]);
        emit(WITH_RESULT);
        i = function_start[f];
        while (i < function_end[f]) {
            emit(code[i]);
            i++;
        }
        f++;
    }
    write_section(10, start);

    emit_count(strings);
    i = 0;
    while (i < strings) {
        emit(0);
        push(string_address[i]);
        emit(FINISH);
        emit_count(string_length[i]);
        int c = 0;
        while (c < string_length[i]) {
            emit(string_text[string_start[i] + c]);
            c++;
        }
        i++;
    }
    write_section(11, start);

    /* The names of the functions, for people who look into the module */
    emit_count(functions);
    f = 0;
    while (f < functions) {
        emit_count(f);
        emit_text(names + symbol_name[function_symbol[f]]);
        f++;
    }
    int end = code_length;
    emit_text("name");
    emit(1);
    emit_count(end - start);
    while (start < end) {
        emit(code[start]);
        start++;
    }
    write_section(0, end);

    i = 0;
    while (i < module_length) {
        putchar(module[i]);
        i++;
    }
}

int main(void)
{
    read_source();
    compile();
    write_module();
    return 0;
}
