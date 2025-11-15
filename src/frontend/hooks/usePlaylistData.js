import { useState, useEffect, useCallback } from 'react';
import { fetchPlaylistUpdates, triggerPlaylistUpdate, fetchRealtimeUpdates } from '../utils/api';

export function usePlaylistData() {
  const [songs, setSongs] = useState([]);
  const [allSongs, setAllSongs] = useState([]);
  const [removedSongs, setRemovedSongs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState(null);
  const [lastUpdate, setLastUpdate] = useState(null);

  const fetchAllData = useCallback(async () => {
    try {
      setError(null);
      // Use fetchRealtimeUpdates instead of fetchPlaylistUpdates to ensure it's used
      const data = await fetchRealtimeUpdates();
      
      setSongs(data.current || []);
      setAllSongs(data.all || []);
      setRemovedSongs(data.removed || []);
      setLastUpdate(new Date());
      return data;
    } catch (error) {
      console.error('Error fetching songs:', error);
      setError(`Failed to load data: ${error.message}`);
      throw error;
    } finally {
      setLoading(false);
    }
  }, []);

  const handleManualUpdate = useCallback(async () => {
    setUpdating(true);
    setError(null);
    try {
      await triggerPlaylistUpdate();
      console.log('Manual update successful');
      
      // Use fetchRealtimeUpdates for consistency
      setTimeout(async () => {
        await fetchAllData();
      }, 2000);
      
    } catch (error) {
      console.error('Update failed:', error);
      setError(`Update failed: ${error.message}`);
    } finally {
      setUpdating(false);
    }
  }, [fetchAllData]);

  const refreshData = useCallback(async () => {
    try {
      await fetchAllData();
    } catch (error) {
      console.error('Refresh failed:', error);
    }
  }, [fetchAllData]);

  useEffect(() => {
    let isSubscribed = true;
    let refreshInterval;

    const initializeData = async () => {
      try {
        if (isSubscribed) {
          await fetchAllData();
          
          refreshInterval = setInterval(async () => {
            if (isSubscribed) {
              try {
                // Use fetchRealtimeUpdates for auto-refresh
                await fetchAllData();
                console.log('Auto-refresh completed');
              } catch (err) {
                console.error('Auto-refresh failed:', err);
              }
            }
          }, 30000);
        }
      } catch (error) {
        console.error('Initial data loading failed:', error);
      }
    };

    initializeData();

    return () => {
      isSubscribed = false;
      if (refreshInterval) {
        clearInterval(refreshInterval);
      }
    };
  }, [fetchAllData]);

  return {
    songs,
    allSongs,
    removedSongs,
    loading,
    updating,
    error,
    lastUpdate,
    fetchAllData: refreshData,
    handleManualUpdate
  };
}