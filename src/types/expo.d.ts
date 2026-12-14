// Expo's global types, committed so `tsc` passes on a fresh clone (CI, a new worktree) before
// Expo writes the git ignored `expo-env.d.ts`. Among them, `className` on `react-native-svg`
// props, which the phosphor icons we import from source (`src/ui/Icon.tsx`) pass to `<Svg>`.
/// <reference types="expo/types" />
