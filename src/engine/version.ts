/**
 * Bump whenever the state shape or any rule outcome changes (spec 0002, Decision).
 * It guards saved match snapshots (spec 0001).
 *
 * 2: #8 built combo chains and the Blitz Meter (spec 0007 AC-1). Classic play is unchanged.
 * 3: #9 added characters and Blitz Powers (spec 0008 AC-1): seat `frozen` and `shield`, the
 *    freeze skip and the shield bounce. Classic play is unchanged.
 * 4: #10 built Slam-In (spec 0009 AC-1): slam windows, claims, held moves and the winning
 *    slam; a claim may carry `blitz`. Classic play is unchanged.
 * 5: #11 built the Shot Clock (spec 0010 AC-1): turn and drawn decision deadlines, timeouts,
 *    and the setup check that both clocks outlast the slam window. Classic play is unchanged.
 * 6: #12 built the Hot Potato Bomb (spec 0011 AC-1): lighting, passing, the blast, the public
 *    `fuseMs` in the view, and the fuse bounds setup check. Classic play is unchanged.
 * 7: #14 added the exact `Setup.deal` for the tutorial (spec 0013 AC-1). Without it, setup and
 *    every rule are unchanged.
 */
export const ENGINE_VERSION = 7;
