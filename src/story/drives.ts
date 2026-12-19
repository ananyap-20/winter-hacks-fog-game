// What is different about each try of a drive. Change them freely.
//
// The first drive is the plain one. After a crash the tape rewinds and you get the same road, the same
// truck, at the same moment. The retry only changes what the world gives you, never what to do: nothing
// on screen tells you to slow down or switch beam.
export const DRIVES = {
  // From this try on, the truck has a bright reflective cloth tied to its tailgate. You pick it out of
  // the fog sooner than the tail lamps alone, if you are looking.
  clothFromTry: 1,
  // Colour of the cloth as red, green, blue. Above 1 it shines through the fog like a lamp.
  cloth: [3.2, 0.14, 0.07],

  // From this try on, getting past the slow truck ends the scene, whether you wait behind it until it
  // turns off or you overtake it. Before that, the drive carries on with the next truck, as in the
  // plain drive. The line shown then is in hazards.ts.
  endFromTry: 1, // must match GUIDE.guidedFromTry in guide.ts
};
