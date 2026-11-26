import { timingSafeEqual } from 'node:crypto'

export function constantTimeEqual(supplied: string, expected: string) {
  const suppliedBytes = Buffer.from(supplied, 'utf8')
  const expectedBytes = Buffer.from(expected, 'utf8')
  return suppliedBytes.length === expectedBytes.length &&
    timingSafeEqual(suppliedBytes, expectedBytes)
}
