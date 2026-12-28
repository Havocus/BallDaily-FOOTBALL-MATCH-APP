import { useState } from 'react';

import { hueOf, initialsOf } from '../lib/format.js';

/**
 * A club crest. Real provider logos are used when present; anything missing or
 * broken falls back to a tinted monogram so a card never shows a dead image.
 */
export const TeamBadge = ({ team, size = 'md' }) => {
  const [broken, setBroken] = useState(false);
  const useLogo = Boolean(team.logo) && !broken;

  if (useLogo) {
    return (
      <span className={`crest crest--${size}`}>
        <img src={team.logo} alt="" loading="lazy" onError={() => setBroken(true)} />
      </span>
    );
  }

  const hue = hueOf(team.name);

  return (
    <span
      className={`crest crest--${size} crest--mono`}
      style={{
        '--crest-from': `hsl(${hue} 52% 34%)`,
        '--crest-to': `hsl(${(hue + 32) % 360} 46% 22%)`,
      }}
      aria-hidden="true"
    >
      {initialsOf(team.name)}
    </span>
  );
};
