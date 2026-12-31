export default function NotFound() {
  return (
    <main className="page-message">
      <span className="eyebrow">404</span>
      <h1>Page not found.</h1>
      <a className="primary-button" href={import.meta.env.BASE_URL}>
        Back to archive →
      </a>
    </main>
  );
}
