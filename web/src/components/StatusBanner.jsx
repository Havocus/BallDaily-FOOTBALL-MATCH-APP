/**
 * One honest line about the state of the board, in a reader's words. Silent
 * when all is well. It never names the data source, its limits or its errors -
 * those are operator detail and stay on the server.
 */
export const StatusBanner = ({ meta, error, phase }) => {
  const notices = [];

  if (meta?.simulated) {
    notices.push({ tone: 'info', text: 'Showing sample matches, not live ones.' });
  }

  // Every kind of upstream trouble reads the same to a viewer: the board is behind.
  if (meta?.stale) {
    notices.push({ tone: 'warn', text: 'Scores may be a few minutes behind.' });
  }

  if (error && phase !== 'loading') {
    notices.push({ tone: 'error', text: 'Cannot load the scoreboard right now.' });
  }

  if (!notices.length) return null;

  return (
    <div className="banners" role="status">
      {notices.map((notice) => (
        <p className={`banner banner--${notice.tone}`} key={notice.text}>
          {notice.text}
        </p>
      ))}
    </div>
  );
};
