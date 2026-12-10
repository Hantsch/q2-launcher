import { useCallback, useEffect, useState } from 'react'
import { EXPORT_OPTIONS_DEFAULTS, type ExportOptions } from '@shared/replays/export-options'
import { exportOptionsRead, exportOptionsWrite } from '../client'

/** The remembered export options: defaults until main answers, saved on demand. (story 308) */
export function useExportOptions(): {
  options: ExportOptions
  loaded: boolean
  save: (options: ExportOptions) => Promise<void>
} {
  const [options, setOptions] = useState<ExportOptions>(EXPORT_OPTIONS_DEFAULTS)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let current = true
    void exportOptionsRead().then((result) => {
      if (!current) return
      if (result.ok) setOptions(result.value)
      setLoaded(true)
    })
    return () => {
      current = false
    }
  }, [])

  const save = useCallback(async (next: ExportOptions): Promise<void> => {
    const result = await exportOptionsWrite(next)
    if (result.ok) setOptions(result.value)
  }, [])

  return { options, loaded, save }
}
