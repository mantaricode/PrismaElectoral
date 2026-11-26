import http from 'k6/http'
import { check } from 'k6'

const api = __ENV.API_URL || 'http://localhost:3001/api'
const candidateIds = (__ENV.CANDIDATE_IDS || '').split(',').map(Number).filter(Number.isInteger)
const topicIds = (__ENV.TOPIC_IDS || '').split(',').map(Number).filter(Number.isInteger)

if (candidateIds.length !== 2 || candidateIds[0] === candidateIds[1] || topicIds.length < 1) {
  throw new Error('Define CANDIDATE_IDS=id1,id2 y TOPIC_IDS=id antes de ejecutar la prueba.')
}

export const options = {
  stages: [
    { duration: '1m', target: 50 },
    { duration: '5m', target: 50 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<10000'],
    http_req_failed: ['rate<0.01'],
    http_reqs: ['rate>10'],
  },
}

export default function () {
  const response = http.post(`${api}/comparisons`, JSON.stringify({ candidateIds, topicIds }), {
    headers: { 'Content-Type': 'application/json' },
    timeout: '15s',
  })
  check(response, {
    'API completes the comparison': (result) => result.status === 200,
    'AI timing separates provider from system': (result) => {
      if (result.status !== 200) return true
      const body = result.json()
      return body.timing && Number.isFinite(body.timing.systemMs) && Number.isFinite(body.timing.providerMs)
    },
  })
}
