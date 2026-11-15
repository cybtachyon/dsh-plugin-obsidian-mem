# TASK-013 — Update the TypeScript style guide memory

Update the existing memory note `typescript-declarative-best-practices.md`
(vault /home/derek/.dsh/obsidian-mem) by reading it fully, then writing it back
with an added section stating this convention:
- A class that structurally satisfies an interface declares it: `class X
  implements A, B`. `implements` is the compiler-checked conformance edge;
  structural satisfaction without it is invisible to the type system.
- Interface and class match 1:1: no interface member synthesized at runtime
  (no optional-chained "may exist" members, no `as unknown as` forcing for
  plugin-owned classes). Objects owned by external packages (host contexts,
  SDKs) stay behind a local wrapping interface in a dedicated boundary file;
  the cast at the boundary is a documented exemption, not an invitation.
- Interface placement: interface of a single implementation lives in the
  implementation's file (object-literal implementations count: the literal
  carries a docblock naming the interface); standalone file when implemented
  across multiple files; core only when implemented in 2+ packages; used-but-
  not-implemented cross-package interfaces stay in the implementing package.
  Test fakes declaring `implements` are consumers, not implementations.
  A placement the package dependency direction forbids gets a recorded
  adjudication to the closest compliant home.
Keep the note's existing sections and Why/How-to-apply discipline.

DoD: memory_write confirms the updated note; memory_audit checkpoint run.
