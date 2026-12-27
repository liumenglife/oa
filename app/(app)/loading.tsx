export default function AppLoading() {
  return (
    <main className="app-loading-shell" aria-busy="true" aria-label="页面加载中">
      <div className="app-loading-card">
        <div className="skeleton-line skeleton-title" />
        <div className="skeleton-line skeleton-subtitle" />
        <div className="skeleton-grid">
          <div className="skeleton-block" />
          <div className="skeleton-block" />
          <div className="skeleton-block" />
        </div>
        <div className="skeleton-panel" />
      </div>
    </main>
  );
}
