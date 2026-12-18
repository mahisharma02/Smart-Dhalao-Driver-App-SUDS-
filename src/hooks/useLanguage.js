import { useState, useCallback } from 'react'
import { getSavedLanguage, saveLanguage, t } from '../utils/i18n'

export const useLanguage = () => {
  const [lang, setLangState] = useState(() => getSavedLanguage())

  const setLang = useCallback((newLang) => {
    saveLanguage(newLang)
    setLangState(newLang)
  }, [])

  const translate = useCallback((key, fallback) => t(lang, key, fallback), [lang])

  return { lang, setLang, t: translate }
}
