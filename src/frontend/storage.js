// The API checks octet_length before reading any bytea data. A range beyond
// PostgreSQL's maximum field size gives a bodyless 416 with the stored length.
export async function storedLength(id, signal, request = fetch) {
  if (!/^[1-9]\d{0,17}$/.test(id)) throw new Error('Invalid ID')
  const response = await request('/api/audio/' + id, {
    headers:{Range:'bytes=2147483647-'}, redirect:'error', cache:'no-store', signal
  })
  await response.body?.cancel()
  const length = /^bytes \*\/([1-9]\d*)$/.exec(response.headers.get('content-range') || '')
  if (response.status !== 416 || !length) throw new Error('Size unavailable')
  return Number(length[1])
}
