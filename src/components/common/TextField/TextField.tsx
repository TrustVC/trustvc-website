import React from 'react'
import { FieldError } from '@/components/common/FieldError'

interface TextFieldProps {
  isDarkMode: boolean
  id: string
  label: string
  value: string
  onChange: React.Dispatch<React.SetStateAction<string>>
  placeholder?: string
  type?: string
  required?: boolean
  error?: string
  onBlur?: () => void
}

const TextField = ({
  isDarkMode,
  id,
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  required,
  error,
  onBlur,
}: Readonly<TextFieldProps>) => {
  const errorClassName = error ? 'border-red-500 focus:border-red-500' : ''
  return (
    <div className="flex flex-col gap-2">
      <label
        className={`form-label ${
          isDarkMode ? 'text-neutral-50' : 'text-neutral-20'
        }`}
        htmlFor={id}
      >
        {label}
      </label>
      <input
        id={id}
        value={value}
        onChange={e => onChange(e.target.value)}
        onBlur={onBlur}
        placeholder={placeholder}
        type={type}
        required={required}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`w-full h-10 px-3 rounded-lg border text-sm font-medium font-urbanist outline-none transition-colors ${
          isDarkMode
            ? `bg-transparent border-white/10 text-neutral-60 placeholder:text-neutral-30 focus:border-primary-60 ${errorClassName}`
            : `bg-white/70 border-black/10 text-neutral-10 placeholder:text-neutral-30 focus:border-primary-60 ${errorClassName}`
        }`}
      />
      {error && <FieldError message={error} id={`${id}-error`} />}
    </div>
  )
}

export default TextField
