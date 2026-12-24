import { Modal, Platform, Pressable, Text, View } from 'react-native'
import { useState } from 'react'
import { createMMKV } from 'react-native-mmkv'
import { cleanStartResetOldData } from '@/lib/clean-start'

/**
 * YTPremium: aviso que sale una sola vez en el celular.
 * v4 (versión nueva sobre NouTube 0.7.11, 2026-11-30): solo a quien venía de una
 * versión anterior, en el mismo arranque en que lib/clean-start.ts borró los
 * ajustes y la sesión de Google. Los avisos v1–v3 pedían "Borrar datos" a mano;
 * ahora la app lo hace sola.
 */
const NOTICE_KEY = 'notice_clean_start_v4'
const ACCENT = '#7C4DFF'

let storage: ReturnType<typeof createMMKV> | null = null
const store = () => (storage ??= createMMKV({ id: 'ytpremium-access' }))

function alreadySeen() {
  try {
    return store().getString(NOTICE_KEY) === '1'
  } catch {
    return true
  }
}

export const PostUpdateNotice = () => {
  const [visible, setVisible] = useState(() => Platform.OS === 'android' && cleanStartResetOldData() && !alreadySeen())
  if (!visible) return null

  const close = () => {
    try {
      store().set(NOTICE_KEY, '1')
    } catch {}
    setVisible(false)
  }

  return (
    <Modal transparent animationType="fade" visible onRequestClose={close}>
      <View className="flex-1 items-center justify-center bg-black/60 p-6">
        <View className="w-full rounded-3xl bg-zinc-900 p-6" style={{ maxWidth: 420 }}>
          <Text className="mb-3 text-xl font-bold text-white">YTPremium se renovó</Text>
          <Text className="text-base leading-6 text-zinc-300">
            Esta versión es nueva por dentro. Para que funcione bien, se reiniciaron los ajustes y se cerró la
            sesión de tu cuenta de Google.
          </Text>
          <Text className="mt-3 text-base leading-6 text-zinc-300">
            Tu código de acceso y tus videos descargados se conservan.
          </Text>
          <Text className="mt-3 text-base font-bold leading-6 text-white">
            Si usabas tu cuenta de YouTube, vuelve a iniciar sesión.
          </Text>
          <View className="mt-6 flex-row justify-end">
            <Pressable
              onPress={close}
              className="h-11 justify-center rounded-xl px-5 active:opacity-80"
              style={{ backgroundColor: ACCENT }}
            >
              <Text className="font-bold text-white">Entendido</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  )
}
