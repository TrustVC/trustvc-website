import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { FieldError } from './FieldError'

describe('FieldError', () => {
  it('announces the message as an alert with a decorative icon', () => {
    const { container } = render(<FieldError message="Email is required" />)

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Email is required')
    expect(alert).toHaveClass('field-error-text', 'field-error-with-icon')

    const icon = container.querySelector('img')
    expect(icon).toHaveAttribute('src', '/icons/information-circle.svg')
    expect(icon).toHaveAttribute('alt', '')
    expect(icon).toHaveAttribute('aria-hidden', 'true')
    expect(icon).toHaveClass('field-error-icon')
  })

  it('applies the id and extra class names', () => {
    const { container } = render(
      <FieldError
        message="Too long"
        id="name-error"
        containerClassName="extra-container"
        textClassName="extra-text"
        iconClassName="extra-icon"
      />
    )

    const alert = screen.getByRole('alert')
    expect(alert).toHaveAttribute('id', 'name-error')
    expect(alert).toHaveClass('extra-container')
    expect(screen.getByText('Too long')).toHaveClass(
      'field-error-text',
      'extra-text'
    )
    expect(container.querySelector('img')).toHaveClass(
      'field-error-icon',
      'extra-icon'
    )
  })
})
