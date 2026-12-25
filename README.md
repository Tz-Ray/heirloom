# heirloom

A small C compiler that is written in the C it compiles, and makes WebAssembly. It has been handed down as a binary, and
there is a secret in that binary that is in no source.

**[Look for it yourself](https://tz-ray.github.io/heirloom/)** before you read on. Everything happens in your browser.

## The secret

`programs/door.c` asks for a word and opens for `swordfish`. Compiled with the inherited heirloom, it also opens for
`mellon`. Nothing in `door.c` says so, and nothing in `heirloom.c` does either. Compiling `heirloom.c` again does not help:
the new compiler is the same as the old one to the last byte, secret included.

That is Ken Thompson's trick from [Reflections on Trusting Trust](https://dl.acm.org/doi/10.1145/358198.358210) (1984). The
binary recognises two sources while it reads them. In the door it adds a second word. In its own source it adds everything
that recognises the two. [`secret/secret.c`](secret/secret.c) has it in readable form. The source had to contain it once.
[`tools/hide.mjs`](tools/hide.mjs) puts it there, and one compilation later the clean source is enough.

## The witness

[`web/interpret.mjs`](web/interpret.mjs) is an interpreter for the same part of C. It was written separately and shares no
code with the compiler. It runs `heirloom.c` straight from its source, and lets it compile `heirloom.c`. No older heirloom
has a part in that, so what comes out is what the source says: 16,349 bytes, where the inherited binary has 17,437. gcc and
clang give the same 16,349 bytes when they compile `heirloom.c` and the result compiles `heirloom.c`.

The page then shows the difference: 270 instructions in the function `read_source`, and one text. David A. Wheeler calls
this [diverse double-compiling](https://dwheeler.com/trusting-trust/). If both were the same, that would prove that the binary
belongs to the source. It would not prove that the source is good, and it needs a witness that does not have the same secret.

## Try it here

There is nothing to install except Node 22 or newer. The tests also need gcc. With clang instead, set `CC=clang`.

```sh
node tools/site.mjs                                  # makes the inherited heirloom.wasm, and the page, in build/site
heirloom=build/site/heirloom.wasm

node tools/run.mjs $heirloom <programs/door.c >build/door.wasm
echo mellon | node tools/run.mjs build/door.wasm     # The door opens.

node tools/run.mjs $heirloom <heirloom.c | cmp - $heirloom && echo "the same again"
node tools/interpret.mjs heirloom.c <heirloom.c | cmp - $heirloom   # differ

node --test tests/*.test.mjs
python3 -m http.server --directory build/site        # the page
```

## The language

`int` and `char` (which has no sign), pointers, arrays and variables outside of functions, variables inside of them, `enum`,
`if`, `while`, `break`, `continue`, `return`, functions with up to eight parameters, and these operators:

```
= += -=   ||   &&   |   ^   &   == !=   < > <= >=   << >>   + -   * / %   ! ~ - *   [] x++ x--
```

What it accepts is C as well, and the tests look for exceptions. Trigraphs mean nothing to it, as in C23. There is no `for`,
`struct`, `&x` or `++x`, and a variable outside of functions begins with 0 and cannot be given another value there. A program can
call `getchar`, `putchar` and `exit` if it declares them.

The compiler has about 1,350 lines. It reads the source once and writes the code for each piece as soon as it has read it,
which works because WebAssembly takes its instructions in that order: first both numbers, then what to do with them.

## Tests

- gcc, heirloom and the interpreter run the same programs and have to agree: one with every part of the language, and random
  ones, 60 each time. A thousand others agreed with clang. The random programs avoid what C leaves open, like the order of
  side effects.
- Good programs are broken at random, 300 each time. heirloom and the interpreter have to accept the same ones, and gcc in its
  strictest mode has to accept those too. Another 70 have one mistake each, and have to be refused.
- The secret stays through generations, changes none of the other programs here, and moves no line number in an error message.
  The witness's copy is clean and stays clean.
- The commands above do what is said next to them. With the clean copy in place of the inherited one, `mellon` does not open the
  door.
