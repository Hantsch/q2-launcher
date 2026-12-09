import { MoreVertical } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { IconButton } from '../../../components/ui/Button'
import { Menu, type MenuItem } from '../../../components/ui/Menu'
import type { EntryMoveTarget } from '../lib/entry-order'

/**
 * The row's single action menu: ordering (move up/down/to), "Make bindable" for an inert row, and
 * for a custom action row its edit, rename and remove. Every row shows the same one kebab button;
 * Remove is the last item and the only danger one. Built on `components/ui/Menu.tsx` with an
 * `IconButton` as the anchor.
 */
export function ControlsRowMenu({
  entryName,
  actionId,
  moveTarget,
  onMoveUp,
  onMoveDown,
  onMoveTo,
  onMakeBindable,
  onEdit,
  onRename,
  onRemove,
}: {
  entryName: string
  actionId: string
  moveTarget: EntryMoveTarget | undefined
  onMoveUp: () => void
  onMoveDown: () => void
  onMoveTo: () => void
  onMakeBindable?: () => void
  onEdit?: () => void
  onRename?: () => void
  onRemove?: () => void
}) {
  const { t } = useTranslation()
  const label = t('config.controls.actions.menuFor', { name: entryName })

  const items: MenuItem[] = [
    {
      id: 'up',
      label: t('config.controls.actions.moveUp'),
      disabled: !moveTarget?.up,
      onSelect: onMoveUp,
    },
    {
      id: 'down',
      label: t('config.controls.actions.moveDown'),
      disabled: !moveTarget?.down,
      onSelect: onMoveDown,
    },
    {
      id: 'to',
      label: t('config.controls.actions.moveTo'),
      onSelect: onMoveTo,
    },
    ...(onMakeBindable
      ? [
          {
            id: 'make-bindable',
            label: t('config.controls.actions.makeBindable'),
            onSelect: onMakeBindable,
          },
        ]
      : []),
    ...(onEdit
      ? [
          {
            id: 'edit',
            testId: `action-edit-${actionId}`,
            label: t('config.controls.actions.edit'),
            onSelect: onEdit,
          },
        ]
      : []),
    ...(onRename
      ? [{ id: 'rename', label: t('common.action.renameEllipsis'), onSelect: onRename }]
      : []),
    ...(onRemove
      ? [
          {
            id: 'remove',
            label: t('common.action.removeEllipsis'),
            danger: true,
            onSelect: onRemove,
          },
        ]
      : []),
  ]

  return (
    <Menu items={items} label={label}>
      {({ open, toggle }) => (
        <IconButton label={label} size="sm" aria-expanded={open} onClick={toggle}>
          <MoreVertical className="size-3.5" />
        </IconButton>
      )}
    </Menu>
  )
}
