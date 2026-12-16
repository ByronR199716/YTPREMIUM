import { describe, expect, test } from 'bun:test'
import { isGoogleDomain, parseHelperOutput, toElectronCookie } from './login-cookies'

const base = { value: 'v', path: '/', secure: true, httpOnly: true, sameSite: 'None' }

describe('cookies de la ventanita de inicio de sesión', () => {
  test('cookie de dominio', () => {
    expect(toElectronCookie({ ...base, name: 'SAPISID', domain: '.youtube.com', expires: 2000000000 })).toEqual({
      url: 'https://youtube.com/',
      name: 'SAPISID',
      value: 'v',
      domain: '.youtube.com',
      path: '/',
      secure: true,
      httpOnly: true,
      sameSite: 'no_restriction',
      expirationDate: 2000000000,
    })
  })

  test('__Host- queda sin dominio', () => {
    const cookie = toElectronCookie({ ...base, name: '__Host-GAPS', domain: 'accounts.google.com' })
    expect('domain' in cookie).toBe(false)
  })

  test('sin Secure no puede ser no_restriction', () => {
    expect(toElectronCookie({ ...base, secure: false, name: 'SID', domain: '.google.com' }).sameSite).toBe(
      'unspecified',
    )
  })

  test('dominios de Google', () => {
    for (const d of ['.youtube.com', 'accounts.google.com', '.google.com.ec']) expect(isGoogleDomain(d)).toBe(true)
    for (const d of ['evilyoutube.com', 'google.example.org', 'ejemplo.com']) expect(isGoogleDomain(d)).toBe(false)
  })

  test('respuestas', () => {
    expect(parseHelperOutput('{"status":"cancelled"}\n').status).toBe('cancelled')
    expect(parseHelperOutput('basura SAPISID=secreto')).toEqual({
      status: 'error',
      message: 'respuesta no válida de la ventanita',
    })
  })
})
