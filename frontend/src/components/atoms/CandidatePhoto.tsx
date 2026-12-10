import { useState } from 'react'

interface CandidatePhotoProps {
  name: string
  photoUrl: string | null
  className?: string
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const first = parts[0]?.[0] ?? ''
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] ?? '' : parts[0]?.[1] ?? ''
  return `${first}${last}`.toLocaleUpperCase('es')
}

export function CandidatePhoto({ name, photoUrl, className = '' }: CandidatePhotoProps) {
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null)
  const imageUrl = photoUrl && photoUrl !== failedPhotoUrl ? photoUrl : null
  const classes = ['phase-card__portrait', 'candidate-photo', className].filter(Boolean).join(' ')

  return <div
    className={classes}
    role="img"
    aria-label={imageUrl ? `Foto de ${name}` : `Foto no disponible de ${name}`}
  >
    {imageUrl
      ? <img
        src={imageUrl}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setFailedPhotoUrl(imageUrl)}
      />
      : <span className="candidate-avatar-fallback" aria-hidden="true">{initials(name)}</span>}
  </div>
}
