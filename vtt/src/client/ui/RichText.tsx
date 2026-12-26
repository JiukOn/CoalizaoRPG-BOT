const MARKED = /(\*\*[^*]+\*\*|\*[^*\n]+\*)/g

export default function RichText({ text }: { text?: string }) {
  return (text ?? '').split(MARKED).map((part, index) => {
    if (part.length > 4 && part.startsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>
    if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) return <em key={index}>{part.slice(1, -1)}</em>
    return part
  })
}
