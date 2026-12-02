# src/match

Match runner (the imperative shell): active match clock, single deadline timer, bot scheduling, pause and resume, snapshot.

Import rule (spec 0001, rule 2): may import `engine/`, `bots/`, `stores/`, `services/`. Never `render/`, `ui/` or `app/`.

Open item from the scaffold (2026-12-02): spec 0001 says human moves are stamped from the gesture
event's own timestamp. react-native-gesture-handler 3.3 does not send a native timestamp with
gesture events on iOS or Android (only its web build has one). How to stamp input on the UI thread
must be settled with `/architect` before the runner is built.
