import type { ReactNode } from 'react'

function renderInline(text: string, citationPrefix: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|\[F\d+\])/g)
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={index}>{part.slice(2, -2)}</strong>
    }
    if (part.startsWith('*') && part.endsWith('*')) {
      return <em key={index}>{part.slice(1, -1)}</em>
    }
    if (/^\[F\d+\]$/.test(part)) {
      const citation = part.slice(1, -1)
      return <a className="answer-citation" href={`#${citationPrefix}-source-${citation.slice(1)}`} key={index} aria-label={`Ver fuente ${citation}`}>{citation}</a>
    }
    return part
  })
}

export function FormattedAnswer({ text, citationPrefix, comparison = false }: { text: string; citationPrefix: string; comparison?: boolean }) {
  const blocks: ReactNode[] = []
  let paragraph: string[] = []
  let list: { ordered: boolean; items: string[] } | null = null

  function flushParagraph() {
    if (!paragraph.length) return
    blocks.push(<p key={`p-${blocks.length}`}>{paragraph.map((line, index) => <span key={index}>{index > 0 && <br />}{renderInline(line, citationPrefix)}</span>)}</p>)
    paragraph = []
  }

  function flushList() {
    if (!list) return
    const List = list.ordered ? 'ol' : 'ul'
    blocks.push(<List key={`list-${blocks.length}`}>{list.items.map((item, index) => <li key={index}>{renderInline(item, citationPrefix)}</li>)}</List>)
    list = null
  }

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) {
      flushParagraph()
      flushList()
      continue
    }

    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(line)) {
      flushParagraph()
      flushList()
      continue
    }

    const markdownHeading = line.match(/^#{1,6}\s+(.+?)\s*#*$/)
    if (markdownHeading) {
      flushParagraph()
      flushList()
      const heading = markdownHeading[1].replace(/^\*\*(.+)\*\*$/, '$1').replace(/:$/, '')
      const Heading = comparison ? 'h2' : 'h3'
      blocks.push(<Heading className={comparison ? 'comparison-topic-heading' : undefined} key={`h-${blocks.length}`}>{renderInline(heading, citationPrefix)}</Heading>)
      continue
    }

    const bulletedHeading = line.match(/^[-*•]\s+\*\*(.+?)\*\*:?\s*$/)
    if (bulletedHeading) {
      flushParagraph()
      flushList()
      blocks.push(<h3 key={`h-${blocks.length}`}>{renderInline(bulletedHeading[1], citationPrefix)}</h3>)
      continue
    }

    const listItem = line.match(/^(?:[-*•]\s+|\d+[.)]\s+)(.+)$/)
    if (listItem) {
      flushParagraph()
      if (comparison) {
        blocks.push(<p key={`p-${blocks.length}`}>{renderInline(listItem[1], citationPrefix)}</p>)
        continue
      }
      const ordered = /^\d+[.)]\s+/.test(line)
      if (list && list.ordered !== ordered) flushList()
      if (!list) list = { ordered, items: [] }
      list.items.push(listItem[1])
      continue
    }

    flushList()
    const heading = line.match(/^\*\*(.+?)\*\*:?\s*$/)
    if (heading) {
      flushParagraph()
      blocks.push(<h3 className={comparison ? 'comparison-candidate-heading' : undefined} key={`h-${blocks.length}`}>{renderInline(heading[1], citationPrefix)}</h3>)
      continue
    }
    paragraph.push(line)
  }

  flushParagraph()
  flushList()

  return <div className="formatted-answer">{blocks}</div>
}
