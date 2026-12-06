# Recap: what we learned

> **Example recap.** Replace it with the recap of your own Module 1, and keep the headings.

Module 1 shows the pattern every topic in the course follows: explain the idea, check it, then prove it with tests. This recap goes back over the module's step.

There is no hands-on in this step. `notes.md` is yours to fill in.

## What each step solved

### 1.1 · Turn titles into URL slugs

- **The problem.** Titles hold spaces, punctuation and accents that do not belong in a URL, and a naive filter loses letters or leaves runs of dashes.
- **Our approach.** A pure `slugify` function: normalise, lower-case, collapse runs to one `-`, trim, bound the length at a word boundary, and refuse input with no slug.
- **In production?** Mostly. Teams also make slugs unique (add a suffix when one exists), keep a slug stable when a title changes, and redirect old slugs, because a published URL is a promise.

## Check questions

```question
id: recap-stable-slug
prompt: An article's title changes after it is published. What should happen to its slug?
options:
  - Regenerate it from the new title and drop the old one
  - Keep the published slug, or redirect the old slug to the new one
  - Delete the article and publish it again
answer: Keep the published slug, or redirect the old slug to the new one
explanation: >-
  Links to the old URL exist elsewhere. Changing the slug without a redirect breaks every one of them.
```

## Further reading

- [String.prototype.normalize() on MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/normalize)
- [Unicode property escapes on MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Regular_expressions/Unicode_character_class_escape)

**Next:** add your course's next module.
