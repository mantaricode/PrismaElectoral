export class JsonResponseTruncatedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'JsonResponseTruncatedError'
  }
}
