// bittorrent-tracker 11.2.3 uses only toString(uint32) in its UDP server
// parser. The address is read in network byte order with readUInt32BE.
export default {
  toString(value) {
    if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) throw new RangeError('Invalid IPv4 address')
    return [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join('.')
  },
}
