import { WolfariIcon, type WolfariIconName } from '../brand/WolfariIcon';

const tripIcons = {
  overview: 'compass',
  map: 'map',
  plan: 'calendar',
  dress: 'shirt',
  packing: 'bag',
  members: 'users',
  fund: 'wallet',
  fare: 'plane',
  settings: 'gear',
} as const satisfies Record<string, WolfariIconName>;
const topIcons = {
  home: 'wolf',
  trips: 'trip',
  schedule: 'calendar',
} as const satisfies Record<string, WolfariIconName>;

/** Navigation glyphs from the Wolfari icon set. The selected item shows the board's own colours
 * and stamps its star; resting items follow the text colour with a muted star. (Names kept from
 * the Figma export this replaced, so call sites stay unchanged.) */
export function FigmaTripIcon({
  section,
  active = false,
}: {
  section: keyof typeof tripIcons;
  active?: boolean;
}) {
  return (
    <WolfariIcon
      name={tripIcons[section]}
      size={20}
      tone={active ? 'color' : 'tint'}
      starPop={active}
      starMuted={!active}
    />
  );
}

export function FigmaTopIcon({
  section,
  active = false,
}: {
  section: keyof typeof topIcons;
  active?: boolean;
}) {
  return (
    <WolfariIcon
      name={topIcons[section]}
      size={18}
      tone={active ? 'color' : 'tint'}
      starPop={active}
      starMuted={!active}
    />
  );
}
