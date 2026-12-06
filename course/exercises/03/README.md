# Turn titles into URL slugs

> **Example step.** This is the sample hands-on step of the template. Replace it with your course's first topic, and
> keep the headings: Concept, Theory, Check questions, Hands-on, Recap and next.

## Concept

A **slug** is the readable part of a URL that names a page: `/blog/cafe-creme-brulee` rather than `/blog?id=8812`. It is built from the page's title by a small, pure function. Pure functions are the easiest code to test: the same input always gives the same output, and nothing else changes.

```text
"  Café crème brûlée!  "
   │ remove accents      "  Cafe creme brulee!  "
   │ lower-case          "  cafe creme brulee!  "
   │ runs of other → "-" "-cafe-creme-brulee-"
   │ trim "-"            "cafe-creme-brulee"
   ▼
"cafe-creme-brulee"
```

## Theory

**Normalise before you filter.** An accented letter such as `é` can be stored as one character or as `e` plus a combining accent. `String.prototype.normalize("NFKD")` splits it into the second form, and removing combining marks (`\p{M}`) leaves the plain letter. Filtering first would drop the whole letter and turn `café` into `caf`.

**Collapse runs.** Replace each *run* of characters outside `a–z` and `0–9` with a single `-`, so `Ten   tips -- for tests` becomes `ten-tips-for-tests`, not `ten---tips----for-tests`.

**Bound the length.** A slug has a maximum length. Cutting in the middle of a word reads badly, so cut at the last `-` when it is close enough to the limit, and never leave a trailing `-`.

**Refuse what cannot work.** A title made only of punctuation has no slug. Throwing a clear error is better than returning an empty string that later produces a broken URL.

## Check questions

```question
id: normalise-first
prompt: Why does slugify remove accents before it replaces unsupported characters with dashes?
options:
  - It is faster
  - Otherwise an accented letter such as é is treated as unsupported and lost, so café becomes caf
  - Dashes cannot follow accented letters
answer: Otherwise an accented letter such as é is treated as unsupported and lost, so café becomes caf
explanation: >-
  NFKD normalisation splits é into e plus a combining accent. Removing the accent keeps the e; filtering first would
  drop the letter with the accent.
```

```question
id: pure-function
prompt: What makes slugify easy to test?
answer: It is a pure function. The output depends only on the input, and it changes nothing else, so each test is one input and one expected output.
explanation: >-
  No clock, network, file or global state is involved, so tests need no set-up or mocks and always give the same
  result.
```

```question
id: empty-slug
prompt: What should slugify do with the title "?!"?
options:
  - Return an empty string
  - Return "-"
  - Throw a clear error, because there is no slug to build
answer: Throw a clear error, because there is no slug to build
explanation: >-
  An empty slug would produce a broken or clashing URL much later, far from the cause. Failing at once, with a message
  that says why, puts the error where it can be fixed.
```

## Hands-on

Implement `slugify(title)` in `index.ts`:

- remove accents (normalise to NFKD, then drop combining marks) and lower-case the text;
- replace each run of characters outside `a–z` and `0–9` with one `-`, and trim `-` from both ends;
- throw `Nothing to slugify` when nothing is left;
- keep the result within `MAX_LENGTH` (60) characters: when it is longer, cut it at the limit if the next character is a `-`, otherwise at the last `-` in the second half, and never end with a `-`.

The tests in `index.test.ts` check each rule. Read them first.

## Recap and next

You have written a small pure function with clear rules, and seen why the order of the rules matters. **Next:** the Module 1 recap.
