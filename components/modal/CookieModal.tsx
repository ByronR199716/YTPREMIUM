import { useValue } from '@legendapp/state/react'
import { ui$ } from '@/states/ui'
import { BaseCenterModal } from './BaseCenterModal'
import { NouText } from '../NouText'
import { TextInput, View } from 'react-native'
import { useEffect, useState } from 'react'
import { useTwColor } from '@/lib/theme'
import { NouButton } from '../button/NouButton'
import { t } from 'i18next'
import { showToast } from '@/lib/toast'
import { isWeb } from '@/lib/utils'
import { getDocumentAsync } from 'expo-document-picker'
import { mainClient } from '@/lib/main-client'

const parseCookies = (text: string) => {
  const lines = text.split('\n')
  const cookies: string[] = []
  for (let line of lines) {
    line = line.trim()
    if (!line || line.startsWith('#')) continue
    if (line.includes('\t')) {
      const parts = line.split('\t')
      if (parts.length >= 7) {
        cookies.push(`${parts[5]}=${parts[6]}`)
      }
    } else {
      const parts = line.split(';')
      for (const part of parts) {
        const p = part.trim()
        if (p.includes('=')) {
          cookies.push(p)
        }
      }
    }
  }
  return cookies.filter(Boolean).join('; ')
}

export const CookieModal = () => {
  const cookieModalOpen = useValue(ui$.cookieModalOpen)
  const [text, setText] = useState('')
  const tw = useTwColor()
  const onClose = () => ui$.cookieModalOpen.set(false)

  useEffect(() => {
    setText('')
  }, [cookieModalOpen])

  const onPickFile = async () => {
    try {
      const res = await getDocumentAsync({
        type: ['text/plain', 'text/tab-separated-values'],
        copyToCacheDirectory: true,
      })
      if (!res.canceled && res.assets?.[0]) {
        const asset = res.assets[0]
        const response = await fetch(asset.uri)
        const content = await response.text()
        setText(content)
      }
    } catch (e) {
      console.error(e)
    }
  }

  const onSubmit = async () => {
    const cookie = parseCookies(text.trim())
    if (!cookie) {
      showToast('Invalid cookie')
      return
    }

    const webview = ui$.webview.get()
    if (!webview) {
      showToast('WebView not ready')
      return
    }

    if (isWeb) {
      await mainClient.setCookie(cookie)
      webview.executeJavaScript('location.reload()')
    } else {
      const script =
        cookie
          .split(';')
          .map((x) => `document.cookie="${x.trim()};max-age=31536000;path=/;domain=.youtube.com";`)
          .join('') + 'location.reload();'

      webview.executeJavaScript(script)
    }
    onClose()
    showToast('Cookie injected')
  }
  if (!cookieModalOpen) {
    return null
  }

  return (
    <BaseCenterModal onClose={onClose}>
      <View className="p-6">
        <NouText className="text-xl font-semibold mb-3">{t('settings.injectCookieTitle')}</NouText>
        <NouText className="mb-5 text-sm leading-5 text-zinc-600 dark:text-zinc-400">{t('settings.injectCookieHint')}</NouText>
        <TextInput
          className="min-h-28 max-h-48 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-4 py-3 text-sm text-zinc-900 dark:text-white"
          value={text}
          onChangeText={setText}
          placeholder={'key1=val1; key2=val2\nor\ncookies.txt'}
          placeholderTextColor={tw('zinc-500')}
          textAlignVertical="top"
          autoCapitalize="none"
          autoCorrect={false}
          multiline
          autoFocus
        />
        <View className="flex-row items-center justify-between mt-6">
          <NouButton variant="soft" size="1" onPress={onPickFile}>
            {t('buttons.import')}
          </NouButton>
          <View className="flex-row items-center gap-2">
            <NouButton variant="outline" size="1" onPress={onClose}>
              {t('buttons.cancel')}
            </NouButton>
            <NouButton size="1" onPress={onSubmit}>
              {t('buttons.save')}
            </NouButton>
          </View>
        </View>
      </View>
    </BaseCenterModal>
  )
}
