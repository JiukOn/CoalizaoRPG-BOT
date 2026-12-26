import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { suggest, type ChatContext, type Suggestion } from './suggestions.ts'
import styles from './ChatInput.module.css'

interface Props {
  value: string
  onChange: (text: string) => void
  placeholder: string
  context: ChatContext
}

export default function ChatInput({ value, onChange, placeholder, context }: Props) {
  const [chosen, setChosen] = useState<number | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const current = useRef<HTMLLIElement>(null)
  const listId = useId()

  const { options, isCommand } = isOpen ? suggest(value, context) : { options: [], isCommand: false }
  const isComplete = options.some(({ text }) => text.trim() === value)
  const active = chosen ?? (isCommand && !isComplete ? 0 : -1)

  useEffect(() => { void current.current?.scrollIntoView({ block: 'nearest' }) }, [active])

  const write = (text: string) => {
    setChosen(null)
    setIsOpen(true)
    onChange(text)
  }

  const accept = ({ text }: Suggestion) => {
    write(text)
    input.current?.focus()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (options.length === 0 || event.nativeEvent.isComposing) return
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step) {
      event.preventDefault()
      setChosen(active === -1 && step === -1 ? options.length - 1 : (active + step + options.length) % options.length)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      setIsOpen(false)
    } else if ((event.key === 'Tab' && !event.shiftKey) || (event.key === 'Enter' && active >= 0)) {
      event.preventDefault()
      accept(options[Math.max(0, active)]!)
    }
  }

  return (
    <div className={styles.field}>
      {options.length > 0 && (
        <ul id={listId} className={styles.list} role="listbox" aria-label="Sugestões">
          {options.map((option, index) => (
            <li
              key={option.text}
              id={`${listId}-${index}`}
              ref={index === active ? current : undefined}
              role="option"
              aria-selected={index === active}
              onPointerDown={event => event.preventDefault()}
              onClick={() => accept(option)}
            >
              <strong>{option.label}</strong>
              {option.hint && <small>{option.hint}</small>}
            </li>
          ))}
        </ul>
      )}
      <input
        ref={input}
        className="input"
        value={value}
        role="combobox"
        aria-label="Mensagem"
        aria-autocomplete="list"
        aria-expanded={options.length > 0}
        aria-controls={listId}
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder={placeholder}
        onChange={event => write(event.target.value)}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        onKeyDown={onKeyDown}
      />
    </div>
  )
}
