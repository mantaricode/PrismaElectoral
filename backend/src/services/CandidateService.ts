import { CandidateRepository } from '../repositories/CandidateRepository.js'

export class CandidateService {
  constructor(private readonly repository = new CandidateRepository()) {}

  list(search?: string) {
    return this.repository.listCandidates(search)
  }

  getProfile(id: number) {
    return this.repository.getCandidateProfile(id)
  }
}
