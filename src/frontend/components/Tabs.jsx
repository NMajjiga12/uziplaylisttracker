function Tabs({ activeTab, setActiveTab, songs, allSongs, removedSongs }) {
  return (
    <div className="tabs-navigation">
      <button 
        className={`tab-btn ${activeTab === 'current' ? 'active' : ''}`}
        onClick={() => setActiveTab('current')}
      >
        Current Songs ({songs.length})
      </button>
      <button 
        className={`tab-btn ${activeTab === 'all' ? 'active' : ''}`}
        onClick={() => setActiveTab('all')}
      >
        All Songs ({allSongs.length})
      </button>
      <button 
        className={`tab-btn ${activeTab === 'removed' ? 'active' : ''}`}
        onClick={() => setActiveTab('removed')}
      >
        Removed Songs ({removedSongs.length})
      </button>
    </div>
  );
}

export default Tabs;