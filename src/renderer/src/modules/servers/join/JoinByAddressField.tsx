import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { parseTypedServerAddress, serverAddressRejectionKey } from '@shared/servers/address'
import { Button } from '../../../components/ui/Button'
import { Field, Input } from '../../../components/ui/controls'

/**
 * A typed `host[:port]` and a Join button for the servers header. The parent owns the join itself
 * (`onJoin` receives the normalized address); this control only decides whether joining is allowed
 * and why not. A missing installation is stated before an address problem because typing cannot fix
 * it. The text stays after joining so a retry needs no retyping.
 */
export function JoinByAddressField({
  onJoin,
  hasInstallation,
}: {
  onJoin: (normalized: string) => void
  hasInstallation: boolean
}) {
  const { t } = useTranslation()
  const [text, setText] = useState('')

  const parsed = parseTypedServerAddress(text)
  const empty = text.trim().length === 0
  const canJoin = hasInstallation && parsed.ok

  const join = (): void => {
    if (canJoin) onJoin(parsed.normalized)
  }

  return (
    <Field
      className="w-64 max-w-full"
      label={t('servers.joinAddress.label')}
      hideLabel
      hint={hasInstallation ? undefined : t('servers.join.noInstallation')}
      error={
        hasInstallation && !empty && !parsed.ok
          ? t(serverAddressRejectionKey(parsed.reason))
          : undefined
      }
      messageTestId="servers-join-address-reason"
    >
      <div className="flex items-center gap-2">
        <Input
          size="sm"
          className="min-w-0 flex-1"
          value={text}
          placeholder={t('servers.joinAddress.placeholder')}
          data-testid="servers-join-address-input"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') join()
          }}
        />
        <Button
          variant="neutral"
          size="sm"
          disabled={!canJoin}
          onClick={join}
          data-testid="servers-join-address-submit"
        >
          {t('common.action.join')}
        </Button>
      </div>
    </Field>
  )
}
