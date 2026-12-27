# Proving that a harness reviews from a base checkout
For maintainers who change a row of `base-review.md` to `works`. A mission does not read this file.
## Proving `works`
In a scratch repository, put a marker in the base instruction file, another in the changed one. Ask the reviewer to describe a small diff without markers, and to list its instruction files and tools.

- Control: started in the changed folder, the changed marker must appear, else no proof.
- Test: started as in the table, no changed marker or file may appear, and only the crew agent's tools. The session's model must be `<model>`.

Test a separate session and a native subagent apart.
