export function formatDuration(ms) {
  if (!ms) return '0:00';
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

export function formatCount(count) {
  if (!count) return '0';
  return count.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatTime(date) {
  if (!date) return 'Never';
  return date.toLocaleTimeString();
}