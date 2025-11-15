function ErrorDisplay({ error, onRetry }) {
  if (!error) return null;

  return (
    <div className="error-state">
      <strong>System Alert</strong>
      {error}
      <button 
        onClick={onRetry}
        style={{
          marginLeft: '10px',
          padding: '5px 10px',
          background: 'var(--electric-violet)',
          border: 'none',
          borderRadius: '5px',
          color: 'white',
          cursor: 'pointer'
        }}
      >
        Retry
      </button>
    </div>
  );
}

export default ErrorDisplay;