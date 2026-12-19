// Drift requires Node 22+, which supplies the full Fetch API.
export const { fetch, Headers, Request, Response, Blob, File, FormData, AbortController, AbortSignal } = globalThis
export default fetch
