// Let simple-peer detect the platform's own WebRTC support. On Node,
// WebTorrent can use TCP without loading the native data channel addon.
export const { RTCPeerConnection, RTCSessionDescription, RTCIceCandidate } = globalThis
