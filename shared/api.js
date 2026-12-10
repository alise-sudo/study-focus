export function apiPath(action, id) {
  return '/api/index.php?' + new URLSearchParams({ action, ...(id ? { id } : {}) });
}
