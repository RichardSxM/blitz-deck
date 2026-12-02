# src/render

Presentation: the event timeline, card views (Reanimated), the Skia table, glow and particle layer.

Import rule (spec 0001, rule 2): never import `bots/`, never call the engine's `apply` directly; send moves through the runner.
`spike/` is the THROWAWAY scaffold render spike. Delete it before Release 1 ships.
