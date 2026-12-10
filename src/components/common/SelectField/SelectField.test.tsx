import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { ComponentProps } from 'react'
import SelectField from './index'

type Props = ComponentProps<typeof SelectField>

const renderField = (props: Partial<Props> = {}) => {
  const onChange = vi.fn()
  const onBlur = vi.fn()
  const utils = render(
    <>
      <SelectField
        isDarkMode={false}
        id="enquiry"
        label="Enquiry type"
        value=""
        onChange={onChange}
        onBlur={onBlur}
        {...props}
      />
      <button type="button">outside</button>
    </>
  )
  return { ...utils, onChange, onBlur }
}

const trigger = () => screen.getByRole('combobox')
const option = (name: string) => screen.getByRole('option', { name })
const listbox = () => screen.queryByRole('listbox')

describe('SelectField', () => {
  it('labels the trigger and shows the placeholder, closed', () => {
    renderField()

    expect(screen.getByLabelText('Enquiry type')).toBe(trigger())
    expect(trigger()).toHaveTextContent('Select an option.')
    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
    expect(trigger()).toHaveAttribute('aria-invalid', 'false')
    expect(trigger()).not.toHaveAttribute('aria-describedby')
    expect(listbox()).toBeNull()
  })

  it('shows the selected option', () => {
    renderField({ value: 'OpenCerts' })
    expect(trigger()).toHaveTextContent('OpenCerts')
  })

  it('falls back to the placeholder for an unknown value', () => {
    renderField({ value: 'Nope' as Props['value'] })
    expect(trigger()).toHaveTextContent('Select an option.')
  })

  it('toggles the listbox on click, without the placeholder option', () => {
    renderField({ value: 'TradeTrust' })

    fireEvent.click(trigger())
    expect(trigger()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual([
      'General Enquiry',
      'OpenCerts',
      'TradeTrust',
    ])
    expect(option('TradeTrust')).toHaveAttribute('aria-selected', 'true')
    expect(option('OpenCerts')).toHaveAttribute('aria-selected', 'false')

    fireEvent.click(trigger())
    expect(listbox()).toBeNull()
  })

  it('chooses an option and closes', () => {
    const { onChange } = renderField()

    fireEvent.click(trigger())
    fireEvent.click(option('OpenCerts'))

    expect(onChange).toHaveBeenCalledWith('OpenCerts')
    expect(listbox()).toBeNull()
  })

  describe('keyboard on the trigger', () => {
    it.each(['ArrowDown', 'Enter', ' '])('%j opens the listbox', key => {
      renderField()
      fireEvent.keyDown(trigger(), { key })
      expect(listbox()).not.toBeNull()
    })

    it('Escape closes it', () => {
      renderField()
      fireEvent.click(trigger())
      fireEvent.keyDown(trigger(), { key: 'Escape' })
      expect(listbox()).toBeNull()
    })

    it('ignores other keys', () => {
      renderField()
      fireEvent.keyDown(trigger(), { key: 'a' })
      expect(listbox()).toBeNull()
    })
  })

  describe('keyboard on the options', () => {
    const openList = () => {
      renderField()
      fireEvent.click(trigger())
    }

    it('ArrowDown moves to the next option and wraps', () => {
      openList()

      fireEvent.keyDown(option('General Enquiry'), { key: 'ArrowDown' })
      expect(option('OpenCerts')).toHaveFocus()

      fireEvent.keyDown(option('TradeTrust'), { key: 'ArrowDown' })
      expect(option('General Enquiry')).toHaveFocus()
    })

    it('ArrowUp moves to the previous option and wraps', () => {
      openList()

      fireEvent.keyDown(option('OpenCerts'), { key: 'ArrowUp' })
      expect(option('General Enquiry')).toHaveFocus()

      fireEvent.keyDown(option('General Enquiry'), { key: 'ArrowUp' })
      expect(option('TradeTrust')).toHaveFocus()
    })

    it('Escape closes the listbox', () => {
      openList()
      fireEvent.keyDown(option('OpenCerts'), { key: 'Escape' })
      expect(listbox()).toBeNull()
    })

    it('ignores other keys', () => {
      openList()
      fireEvent.keyDown(option('OpenCerts'), { key: 'a' })
      expect(listbox()).not.toBeNull()
    })
  })

  describe('blur', () => {
    it('closes and calls onBlur when focus leaves the field', () => {
      const { onBlur } = renderField()
      fireEvent.click(trigger())

      fireEvent.blur(trigger(), {
        relatedTarget: screen.getByRole('button', { name: 'outside' }),
      })

      expect(listbox()).toBeNull()
      expect(onBlur).toHaveBeenCalledOnce()
    })

    it('stays open when focus moves to an option', () => {
      const { onBlur } = renderField()
      fireEvent.click(trigger())

      fireEvent.blur(trigger(), { relatedTarget: option('OpenCerts') })

      expect(listbox()).not.toBeNull()
      expect(onBlur).not.toHaveBeenCalled()
    })

    it('works without an onBlur handler', () => {
      renderField({ onBlur: undefined })
      fireEvent.click(trigger())

      fireEvent.blur(trigger(), { relatedTarget: null })

      expect(listbox()).toBeNull()
    })
  })

  it('shows the error and links it to the trigger', () => {
    renderField({ error: 'Please choose one' })

    expect(screen.getByText('Please choose one')).toBeInTheDocument()
    expect(trigger()).toHaveAttribute('aria-invalid', 'true')
    expect(trigger()).toHaveAttribute('aria-describedby', 'enquiry-error')
    expect(trigger()).toHaveClass('select-field-trigger--error')
    expect(document.getElementById('enquiry-error')).not.toBeNull()
  })

  it.each([
    [
      false,
      {
        trigger: 'select-field-trigger--light',
        placeholder: 'select-field-value--placeholder-light',
        selected: 'select-field-value--selected-light',
        menu: 'select-field-menu--light',
        option: 'select-field-option--light',
        selectedOption: 'select-field-option--selected-light',
        chevron: '/icons/chevron-down.svg',
        label: 'text-neutral-20',
      },
    ],
    [
      true,
      {
        trigger: 'select-field-trigger--dark',
        placeholder: 'select-field-value--placeholder-dark',
        selected: 'select-field-value--selected-dark',
        menu: 'select-field-menu--dark',
        option: 'select-field-option--dark',
        selectedOption: 'select-field-option--selected-dark',
        chevron: '/icons/chevron-down-dark.svg',
        label: 'text-neutral-50',
      },
    ],
  ])('applies the theme classes (dark: %s)', (isDarkMode, cls) => {
    const { container, rerender, onChange } = renderField({ isDarkMode })

    expect(trigger()).toHaveClass(cls.trigger)
    expect(trigger().querySelector('span')).toHaveClass(cls.placeholder)
    expect(container.querySelector('img')).toHaveAttribute('src', cls.chevron)
    expect(screen.getByText('Enquiry type')).toHaveClass(cls.label)

    rerender(
      <SelectField
        isDarkMode={isDarkMode}
        id="enquiry"
        label="Enquiry type"
        value="OpenCerts"
        onChange={onChange}
      />
    )
    expect(trigger().querySelector('span')).toHaveClass(cls.selected)

    fireEvent.click(trigger())
    expect(listbox()).toHaveClass(cls.menu)
    expect(option('OpenCerts')).toHaveClass(cls.selectedOption)
    expect(option('TradeTrust')).toHaveClass(cls.option)
    expect(trigger().querySelectorAll('span')[1]).toHaveClass('rotate-180')
  })
})
