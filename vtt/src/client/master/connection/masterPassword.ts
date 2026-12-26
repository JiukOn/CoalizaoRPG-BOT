const KEY = 'vtp_masterPassword'

export const readMasterPassword = () => sessionStorage.getItem(KEY)
export const keepMasterPassword = (password: string) => sessionStorage.setItem(KEY, password)

export function masterHeaders(): Record<string, string> {
  const password = readMasterPassword()
  return password ? { 'X-Master-Password': encodeURIComponent(password) } : {}
}
