export function ClosedBoard({
  eyebrow,
  message,
}: {
  eyebrow: string;
  message: string;
}) {
  return (
    <main className="shell unlock-shell">
      <header className="top">
        <p className="eyebrow">{eyebrow}</p>
        <h1>Board locked</h1>
        <p className="week-label">{message}</p>
      </header>
    </main>
  );
}
