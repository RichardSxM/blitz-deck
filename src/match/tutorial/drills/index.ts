// Every drill, in play order (spec 0013 AC-4).

import type { Drill } from '../types';
import { basics } from './basics';
import { bomb } from './bomb';
import { chains } from './chains';
import { clock } from './clock';
import { slam } from './slam';

export const DRILLS: readonly Drill[] = [basics, chains, slam, clock, bomb];
