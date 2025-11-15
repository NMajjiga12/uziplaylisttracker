export async function fetchPlaylistUpdates() {
  const response = await fetch('/api/playlist/updates');
  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`);
  }
  return response.json();
}

export async function triggerPlaylistUpdate() {
  const response = await fetch('/api/playlist/update', { 
    method: 'POST' 
  });
  const result = await response.json();
  
  if (!response.ok) {
    throw new Error(result.error || 'Update failed');
  }
  
  return result;
}

export async function fetchRealtimeUpdates() {
  const response = await fetch('/api/playlist/realtime-updates');
  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`);
  }
  return response.json();
}