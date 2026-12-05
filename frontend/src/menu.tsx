/** The user menu (R-SHELL-9): the signed-in person's initials, the theme, and signing out. */

import { Check, LogOut, Monitor, Moon, Sun } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { currentPerson, signOut, useSession } from './auth'
import { initials } from './people'
import { setTheme, useThemeChoice, type ThemeChoice } from './theme'
import { Tip } from './ui'

const THEMES: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

export function UserMenu() {
  useSession() // redraw when the person's session changes
  const person = currentPerson()
  const choice = useThemeChoice()
  if (!person) return null
  const label = `Account menu, ${person.name}`
  return (
    <DropdownMenu.Root modal={false}>
      <Tip label={label}>
        {/* The name comes from the hidden text, not aria-label, so it holds the text shown. */}
        <DropdownMenu.Trigger className="user-button">
          <span aria-hidden="true">{initials(person.name)}</span>
          <span className="sr-only">{label}</span>
        </DropdownMenu.Trigger>
      </Tip>
      {/* Not in a portal: kept inside the top bar's banner landmark, like the search results. */}
      <DropdownMenu.Content className="user-menu" align="end" sideOffset={8}>
        <div className="user-who">
          <span className="user-name">{person.name}</span>
          {person.name !== person.email && <span className="user-email">{person.email}</span>}
        </div>
        <DropdownMenu.Separator className="user-separator" />
        <DropdownMenu.Label className="user-label">Theme</DropdownMenu.Label>
        <DropdownMenu.RadioGroup
          value={choice}
          onValueChange={(value) => setTheme(value as ThemeChoice)}
        >
          {THEMES.map(({ value, label: name, icon: Icon }) => (
            <DropdownMenu.RadioItem key={value} value={value} className="user-item">
              <Icon aria-hidden="true" className="user-item-icon" />
              {name}
              <DropdownMenu.ItemIndicator className="user-check">
                <Check aria-hidden="true" />
              </DropdownMenu.ItemIndicator>
            </DropdownMenu.RadioItem>
          ))}
        </DropdownMenu.RadioGroup>
        <DropdownMenu.Separator className="user-separator" />
        <DropdownMenu.Item className="user-item" onSelect={() => void signOut()}>
          <LogOut aria-hidden="true" className="user-item-icon" />
          Sign out
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  )
}
