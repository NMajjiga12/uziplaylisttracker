function ControlPanel({ onUpdate, onRefresh, updating }) {
  return (
    <div style={{display: 'flex', gap: '10px'}}>
      <button 
        className="update-btn" 
        onClick={onUpdate} 
        disabled={updating}
        title="Force immediate update from SoundCloud"
      >
        {updating ? '🔄 UPDATING...' : '⚡ UPDATE NOW'}
      </button>
      
      <button 
        className="update-btn"
        onClick={onRefresh}
        title="Refresh data from server"
        style={{background: 'var(--electric-violet)'}}
      >
        🔄 REFRESH
      </button>
    </div>
  );
}

export default ControlPanel;