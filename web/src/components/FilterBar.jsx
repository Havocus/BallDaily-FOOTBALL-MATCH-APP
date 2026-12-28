/**
 * League chips, derived from the board the client already holds - so filtering
 * costs no extra request.
 */
export const FilterBar = ({ leagues, selected, onSelect, total }) => {
  if (leagues.length < 2) return null;

  return (
    <nav className="filters" aria-label="Filter by competition">
      <ul className="filters__list">
        <li>
          <button
            type="button"
            className={`chip${selected === null ? ' chip--on' : ''}`}
            onClick={() => onSelect(null)}
            aria-pressed={selected === null}
          >
            All competitions
            <span className="chip__count">{total}</span>
          </button>
        </li>
        {leagues.map((league) => (
          <li key={league.id ?? league.name}>
            <button
              type="button"
              className={`chip${selected === String(league.id) ? ' chip--on' : ''}`}
              onClick={() => onSelect(String(league.id))}
              aria-pressed={selected === String(league.id)}
              title={league.country ? `${league.name} - ${league.country}` : league.name}
            >
              {league.name}
              <span className="chip__count">{league.count}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
};
